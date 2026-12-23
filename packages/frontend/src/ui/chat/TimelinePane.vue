<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section ref="host" data-chat-surface :data-top="item.formTop" :class="$style.pane" :data-motion="motion">
	<div ref="scroller" :class="[$style.scroll, '_scrollContainer']" tabindex="0" :aria-label="label(item, 'timelines')" @scroll.passive="scroll">
		<div ref="body" :class="$style.body">
			<MkHatadyTimeline v-if="item.id === 'hatady'" :class="$style.hatady" variant="uis" :active="active" :live="session.live.value" :onReadPage="hatadyRead"/>
			<button v-if="more && !error" type="button" class="_button" :class="$style.older" :disabled="loading" @click="focusTimeline(); load('older')">
				<ChevronUp :size="15"/> {{ copy.earlier }}
			</button>
			<div v-if="error" role="alert" :class="[$style.empty, $style.retry]">
				{{ copy.loadFailed }}
				<button type="button" class="_button" @click="focusTimeline(); retry()">{{ i18n.ts.retry }}</button>
			</div>
			<div v-if="!error && !notes.length && !loading && item.id !== 'hatady'" :class="$style.empty">{{ i18n.ts.nothing }}</div>
			<TransitionGroup :css="motion" :enterActiveClass="loading ? $style.loaded : $style.arrive" :leaveActiveClass="$style.leave">
				<template v-for="entry in rows" :key="entry.key">
					<Hk3Note
						v-if="entry.type === 'note'" :key="entry.key + ':' + revision + ':' + (entry.note.updatedAt ?? '')"
						:note="entry.note" :hideSensitive="!(item.withSensitive ?? store.s.tl.filter.withSensitive)" size="sm" :chat="noteActions" :inLocal="item.id === 'local'" :inSocial="item.id === 'social'"
					/>
					<ActivityLine v-else-if="entry.type === 'activity'" v-show="entry.row !== offscreen" :row="entry.row" :animate="motion" :offline="session.offline.value"/>
					<TimelineNotice v-else :toast="entry.notice.toast"/>
				</template>
			</TransitionGroup>
		</div>
	</div>
	<div v-if="offscreen" :class="$style.progress">
		<ActivityLine :row="offscreen" :animate="motion" :offline="session.offline.value"/>
	</div>
	<div v-if="!bottom && item.id !== 'hatady'" :class="$style.jump">
		<button type="button" class="_button" :aria-label="unread ? copy.newNotes + ' ' + unread + ' · ' + copy.toEnd : copy.toEnd" @click="focusTimeline(); jumpToEnd()">
			<MkTimelineNewNotesContent v-if="unread" :avatars="newAvatars" :count="unread" :motion="motion" icon="ti ti-arrow-down" compact/>
			<ArrowDown v-else :size="16"/>
		</button>
	</div>
	<div v-if="item.id !== 'hatady' && (!isThread || origin)" ref="dock" :class="$style.dock" :data-top="item.formTop">
		<button v-if="origin?.visibility === 'specified'" type="button" class="_button" :class="$style.older" @click="directReply">
			<Reply :size="16"/> {{ i18n.ts.reply }}
		</button>
		<Hk3Composer v-else ref="composer" :threadReply="origin ?? undefined" :threadChannel="channel" :draftId="'uiC:' + item.id" :compact="compact"/>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, provide, useTemplateRef, watch } from 'vue';
import { ArrowDown, ChevronUp, Reply } from '@lucide/vue';
import type { entities } from 'cherrypick-js';
import { createNoteActivity } from './note-activity.js';
import { advance, useChatWelcome } from './activity.js';
import type { Activity } from './activity.js';
import type { ChatItem } from './layout-model.js';
import { label, motion } from './workspace.js';
import { useFloatingComposer } from './use-floating-composer.js';
import MkTimelineNewNotesContent from '@/components/MkTimelineNewNotesContent.vue';
import { visibleNotes } from './timeline-source.js';
import { useChatTimeline } from './use-chat-timeline.js';
import ActivityLine from './ActivityLine.vue';
import TimelineNotice from './TimelineNotice.vue';
import Hk3Note from '@/components/hataskey3/Hk3Note.vue';
import Hk3Composer from '@/components/hataskey3/Hk3Composer.vue';
import { hk3PostContextKey } from '@/components/hataskey3/hk3-post-context.js';
import MkHatadyTimeline from '@/components/MkHatadyTimeline.vue';
import { i18n } from '@/i18n.js';
import { store } from '@/store.js';
import * as os from '@/os.js';

const props = defineProps<{ item: ChatItem; compact: boolean; saveReply?: (item: ChatItem) => void }>();
const emit = defineEmits<{
	conversation: [note: entities.Note, reply: boolean];
	message: [user: entities.UserLite];
}>();
const copy = i18n.ts._hata._uiC;
const scope = props.item.id;
const host = useTemplateRef('host');
const dock = useTemplateRef('dock');
const scroller = useTemplateRef('scroller');
const body = useTemplateRef('body');
const composer = useTemplateRef('composer');
const { rows, notes, newAvatars, active, bottom, loading, more, error, scroll, end, jumpToEnd, post, load, retry, session, revision } = useChatTimeline(() => props.item, scroller, body);
const { log } = session;
useChatWelcome(log, () => active.value && !loading.value ? scope : undefined);
const unread = computed(() => session.unread.get(scope)?.size ?? 0);
useFloatingComposer(host, dock, () => active.value && bottom.value && !loading.value && scope !== 'hatady', end);
const offscreen = computed(() => !bottom.value && scope !== 'hatady'
	? log.entries.findLast(row => row.scope === scope && row.state === 'running') : undefined);
const isThread = scope.startsWith('note:');
const channel = computed(() => scope.startsWith('channel:') ? { id: scope.slice(8), name: label(props.item, 'timelines') } : undefined);
const origin = computed(() => isThread ? notes.value.find(n => 'note:' + n.id === scope) : null);
let sending: Activity | undefined;
let release: (() => void) | undefined;

// 再取得や移動でボタンが消えても、キーボードで続けて読み進められるようにする。
function focusTimeline() {
	scroller.value?.focus({ preventScroll: true });
}

function hatadyRead(older: boolean, automatic: boolean) {
	if (automatic && !session.progress.value) return;
	const row = log.begin(scope, 'read', older ? copy.loadingOld : copy.loadingNotes, automatic);
	return (done: boolean | null) => {
		if (done == null) log.remove(row);
		else log.complete(row, done ? copy.readNotes : copy.loadFailed, done ? 'done' : 'failed');
	};
}

const actions = createNoteActivity(log, scope, () => {
	const last = rows.value.at(-1);
	return last?.type === 'activity' ? last.row : undefined;
});
const noteActions = {
	inThread: isThread,
	get threadParent() { return origin.value; },
	filterReplies: (items: entities.Note[]) => visibleNotes(props.item, items),
	conversation: (note: entities.Note, reply: boolean) => emit('conversation', note, reply),
	message: (user: entities.UserLite) => emit('message', user),
	reaction: actions.reaction,
};

provide(hk3PostContextKey, {
	begin: () => ({ complete: post, cancel: () => {} }),
	attachment: actions.attachment,
	activity(stage, note, submitted) {
		if (stage === 'sent' && note?.replyId && scope === 'note:' + note.replyId) props.saveReply?.(props.item);
		if (stage === 'waiting') sending = actions.beginPost(true, submitted);
		else if (stage === 'writing') {
			if (sending) advance(sending, 'write', copy.writing);
			else sending = actions.beginPost(false, submitted);
		} else if (sending) {
			if (stage === 'cancelled') log.complete(sending, copy.cancelled, 'cancelled');
			else if (stage === 'failed') log.complete(sending, copy.writeFailed, 'failed');
			else if (stage === 'edited') {
				log.complete(sending, i18n.ts.noteEdited);
				void load('refresh');
			} else {
				log.complete(sending, copy.sent);
				if (note) post(note);
			}
			sending = undefined;
		}
		if (active.value) void nextTick(end);
	},
});

function directReply() {
	const reply = origin.value;
	if (reply?.visibility !== 'specified') return;
	const { saveReply, item } = props;
	void os.postDirect({ reply, channel: reply.channel }, () => saveReply?.(item));
}

function adoptReply() {
	const note = session.pendingReply.value;
	if (!note || !active.value || origin.value?.id !== note.id) return;
	if (origin.value.visibility === 'specified') directReply();
	else if (composer.value) composer.value.focus();
	else return;
	session.pendingReply.value = null;
}

watch([origin, composer], adoptReply, { flush: 'post' });
watch(session.pendingReply, adoptReply, { flush: 'post' });
onActivated(adoptReply);
onMounted(() => {
	release = os.registerPostFormInterceptor(request => {
		if (isThread || !active.value || !composer.value || (request.initialNote && composer.value.hasContent)) return false;
		return composer.value.adopt(request);
	});
	adoptReply();
});
onBeforeUnmount(() => release?.());

defineExpose({ refresh: () => load('refresh'), end, focusTimeline, focus: () => composer.value?.focus() });
</script>

<style lang="scss" module>
.pane {
	container: chat-pane / inline-size;
	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;
	position: relative;
	--chat-top: 0px;
	--chat-bottom: var(--chat-dock, 0px);
	&[data-top=true] { --chat-top: var(--chat-dock, 0px); --chat-bottom: 0px; }
}
.scroll { flex: 1; margin-bottom: var(--chat-keyboard, 0px); scroll-padding-block: var(--chat-top) var(--chat-bottom); min-height: 0; overflow: hidden auto; overscroll-behavior: contain; overflow-anchor: none; scrollbar-width: thin; }
.body { box-sizing: border-box; margin-inline: auto; padding: calc(8px + var(--chat-top)) 24px calc(18px + var(--chat-bottom)); width: 100%; max-width: 792px; }
// 端のアイコンに付けたデコレーションなどがはみ出しても、タイムラインを左右に動かせる幅として数えない。
@container chat-pane (max-width: 880px) { .body { overflow-x: clip; } }
.hatady { order: 1; }
.body:has(.hatady) { display: flex; flex-direction: column; }
.empty, .older { display: flex; gap: 8px; align-items: center; justify-content: center; margin: 12px auto; padding: 8px 12px; color: var(--hl-sub); }
.retry {
	position: sticky;
	top: calc(var(--chat-top) + 4px);
	z-index: 1;
	width: fit-content;
	max-width: 100%;
	box-sizing: border-box;
	padding-block: 2px;
	background: var(--hl-panel);
	border: 1px solid var(--hl-line2);
	border-radius: 18px;
	font-size: 13px;
	> button { min-height: 36px; color: var(--hl-accent); padding-inline: 4px; font-weight: 600; }
}
.older { font-size: 13px; border-radius: 12px; &:hover { background: var(--hl-panel2); } }
.progress {
	position: absolute;
	z-index: 3;
	bottom: calc(var(--chat-keyboard, 0px) + var(--chat-bottom) + 6px);
	inset-inline: 0;
	background: var(--hl-bg);
	box-sizing: border-box;
	width: min(100%, 792px);
	margin-inline: auto;
	padding-inline: clamp(12px, 3vw, 24px) 78px;
}
.jump {
	position: absolute;
	inset-inline: 0;
	bottom: calc(var(--chat-keyboard, 0px) + var(--chat-bottom));
	z-index: 4;
	display: flex;
	justify-content: center;
	height: 0;
	> button {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		transform: translateY(-45px);
		background: var(--hl-panel);
		border: 1px solid var(--hl-line2);
		border-radius: 24px;
		box-shadow: 0 2px 8px #0002;
		padding-inline: 10px;
		&:has([data-new-notes-part=count]) { background: var(--hl-accent-fill); color: var(--hl-on-accent); }
	}
}
.dock {
	position: absolute;
	inset-inline: 0;
	bottom: var(--chat-keyboard, 0px);
	z-index: 2;
	width: min(700px, calc(100% - 56px));
	max-height: var(--chat-dock-limit, 94%);
	overflow: auto;
	overscroll-behavior: contain;
	scrollbar-width: thin;
	box-sizing: border-box;
	margin-inline: auto;
	padding: 12px 8px max(18px, env(safe-area-inset-bottom));
}
.dock[data-top=true] { top: 0; bottom: auto; padding-block: 6px 12px; }
@media (max-width: 640px) {
	.body { padding-inline: 16px; }
	.dock { width: calc(100% - 8px); padding-bottom: max(10px, env(safe-area-inset-bottom)); }
}
// 下置きのフォームは左右の影の余白を除いて最大 648px。
.dock:not([data-top=true]) {
	width: min(664px, 84% + 16px);
	padding-top: 8px;
	@media (max-width: 800px) { padding-bottom: max(12px, env(safe-area-inset-bottom)); }
	@media (max-height: 540px) { padding-block: 5px max(7px, env(safe-area-inset-bottom)); }
	@container chat-pane (max-width: 480px) { width: calc(100% - 28px); }
	@container chat-pane (max-width: 350px) { width: calc(100% - 20px); }
}
@media (prefers-reduced-motion: no-preference) {
	.pane[data-motion=true] .body { animation: pageIn .21s ease-out; }
	// 一括取得では各ノートを動かさず、新着と操作行の登場を分ける。
	.arrive[data-chat-note] { animation: arrive .38s cubic-bezier(.2,.78,.2,1) both; }
	.arrive:not([data-chat-note]), .loaded:not([data-chat-note]) { animation: appear .22s ease-out; }
	.leave:not([data-chat-note]) { animation: leave .28s ease both; pointer-events: none; overflow: hidden; }
}
@keyframes pageIn { from { opacity: .4; transform: translateY(2px); } }
@keyframes appear { from { opacity: 0; } }
@keyframes arrive { from { opacity: 0; transform: translateY(7px); } }
@keyframes leave { from { max-height: 60px; } to { opacity: 0; max-height: 0; padding-block: 0; margin: 0; } }
</style>
