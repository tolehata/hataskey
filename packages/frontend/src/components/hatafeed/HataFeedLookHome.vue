<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの PC のホーム。正本はキャンバス HataFeedPC（isHome）。
左＝対応が必要（1段に2枚・入りきらないときは「あと◯件」で伸びる）→ やれること＋軌跡｜イシュー、右＝アクティビティ。
左の列は縦にスクロールし、各セクションは押しつぶさない。数値・余白・動きはキャンバスの値をそのまま写している。
デッキの窓（キャンバス HataFeedDeck）は全体を1つにスクロールし、左 286px＝やれること → 軌跡 → アクティビティ、右＝対応が必要 → イシュー。
さらに狭い窓では右の列を上にして1列に積む。
-->
<template>
<div class="hatafeed-look-scope" :class="arrangement === 'wide' ? $style.home : [$style.deck, 'hfl-scroll']" :data-arrangement="arrangement">
	<template v-if="arrangement === 'wide'">
		<div class="hfl-scroll" :class="$style.left">
			<HataFeedHomeTodo :labelId="ids.todo" :items="todo" :per="2" @run="runTodo"/>
			<div :class="$style.middle">
				<div :class="$style.stack">
					<HataFeedHomeCan :labelId="ids.can" :items="canDo" :compact="false"/>
					<HataFeedHomeTrail :labelId="ids.trail" :groups="trail" :compact="false"/>
				</div>
				<HataFeedHomeIssues :labelId="ids.issues" :issues="issues" :total="openTotal" :loading="loading" @all="emit('navigate', 'issues')" @open="emit('issue', $event)"/>
			</div>
		</div>
		<HataFeedHomeActivity :labelId="ids.activity" :items="activity" :unread="unread" :loading="loading" @readAll="readAll" @all="emit('notifications')" @open="openActivity"/>
	</template>
	<div v-else :class="$style.columns">
		<div :class="$style.column">
			<HataFeedHomeCan :labelId="ids.can" :items="canDo" compact/>
			<HataFeedHomeTrail :labelId="ids.trail" :groups="trail" compact/>
			<!-- 1列（さらに狭い窓）は今までどおりアクティビティを最後に -->
			<HataFeedHomeActivity v-if="arrangement === 'single'" :labelId="ids.activity" :items="activity.slice(0, ACTIVITY_COMPACT)" :unread="unread" :loading="loading" @readAll="readAll" @all="emit('notifications')" @open="openActivity"/>
		</div>
		<div :class="[$style.column, $style.columnMain]">
			<HataFeedHomeTodo :labelId="ids.todo" :items="todo" :per="1" @run="runTodo"/>
			<HataFeedHomeIssues :labelId="ids.issues" :issues="issues" :total="openTotal" :loading="loading" @all="emit('navigate', 'issues')" @open="emit('issue', $event)"/>
			<!-- 旗鯖fork(2026-11-26 利用者の裁定): 2列（デッキの窓・折りたたみスマホを広げた幅）ではアクティビティを右の広い列へ。左が長く右の下が大きく空いていた -->
			<HataFeedHomeActivity v-if="arrangement === 'compact'" :labelId="ids.activity" :items="activity.slice(0, ACTIVITY_COMPACT)" :unread="unread" :loading="loading" @readAll="readAll" @all="emit('notifications')" @open="openActivity"/>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, useId, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest, HataFeedNotif } from '@/utility/hatafeed.js';
import type { HataFeedActivityItem, HataFeedEmojiHint } from '@/utility/hatafeed-activity.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedHomeData, HataFeedTodo, HataFeedTrailGroup } from '@/utility/hatafeed-home-data.js';
import type { HataFeedTab } from '@/utility/hatafeed-ui.js';
import type { HataFeedHomeArrangement } from '@/utility/hatafeed-arrangement.js';
import HataFeedHomeActivity from '@/components/hatafeed/HataFeedHomeActivity.vue';
import HataFeedHomeCan from '@/components/hatafeed/HataFeedHomeCan.vue';
import HataFeedHomeIssues from '@/components/hatafeed/HataFeedHomeIssues.vue';
import HataFeedHomeTodo from '@/components/hatafeed/HataFeedHomeTodo.vue';
import HataFeedHomeTrail from '@/components/hatafeed/HataFeedHomeTrail.vue';
import { hataFeedActivity, hataFeedTodoIssues } from '@/utility/hatafeed-activity.js';
import { buildHataFeedTodo, emojiTrail, issueTrail, loadHataFeedHome } from '@/utility/hatafeed-home-data.js';
import { hataFeedUnreadCount, markHataFeedNotificationsRead } from '@/utility/hatafeed.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const lookHomeCopy = i18n.ts._hata._hatafeed._lookHome;

export type HataFeedLookHomePreview = Pick<HataFeedHomeData, 'notifications' | 'issues' | 'openTotal' | 'trail' | 'unassigned'>;

/** アクティビティに出す通知の数。PC は列の中でスクロールする。デッキの窓は全体を1つにスクロールするので、キャンバスと同じ8件まで。 */
const ACTIVITY_MAX = 20;
const ACTIVITY_COMPACT = 8;

const props = withDefaults(defineProps<{
	projectId: string | null;
	isStaff: boolean;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */
	canManage?: boolean;
	/** 見えているとき（KeepAlive・別のアプリの表示中は読み直さない） */
	active: boolean;
	ownEmojiRequests: HataFeedEmojiRequest[];
	emojiRequests: HataFeedEmojiRequest[];
	emojiChangeRequests: HataFeedEmojiChangeRequest[];
	arrangement?: HataFeedHomeArrangement;
	/** 旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本。渡すと API を読まず、これを出す（既読にするのも見本の中だけ） */
	preview?: HataFeedLookHomePreview | null;
}>(), { canManage: false, arrangement: 'wide', preview: null });

const emit = defineEmits<{
	issue: [id: string];
	navigate: [tab: HataFeedTab];
	create: [kind: 'issue' | 'emoji'];
	ownEmoji: [requestId: string | null];
	portal: [];
	review: [];
	unassigned: [];
	notifications: [];
	unread: [count: number];
}>();

const uid = useId();
const ids = { todo: `${uid}-todo`, can: `${uid}-can`, trail: `${uid}-trail`, issues: `${uid}-issues`, activity: `${uid}-activity` };

const loading = ref(true);
const notifications = ref<HataFeedNotif[]>([]);
const issues = ref<HataFeedHomeIssue[]>([]);
const openTotal = ref(0);
const trail = ref<HataFeedTrailGroup[]>([emojiTrail([]), issueTrail({ total: 0 })]);
const unassigned = ref<{ count: number; numbers: number[] } | null>(null);
let generation = 0;

const emojiHints = computed<ReadonlyMap<string, HataFeedEmojiHint>>(() => new Map([...props.ownEmojiRequests, ...props.emojiRequests].map(request => [request.id, { name: request.currentEmoji?.name ?? request.name, reason: request.resolvedComment ?? null }])));
const activity = computed(() => hataFeedActivity(notifications.value, emojiHints.value).slice(0, ACTIVITY_MAX));
const unread = computed(() => notifications.value.filter(item => !item.isRead).length);

const todo = computed<HataFeedTodo[]>(() => buildHataFeedTodo({
	questions: hataFeedTodoIssues(notifications.value, 'commentQuestion'),
	replies: hataFeedTodoIssues(notifications.value, 'newComment'),
	heldEmoji: props.ownEmojiRequests.filter(request => request.status === 'held'),
	isStaff: props.isStaff,
	pendingEmoji: props.isStaff ? props.emojiRequests : [],
	pendingChanges: props.isStaff ? props.emojiChangeRequests : [],
	unassigned: unassigned.value,
}));

const canDo = computed<{ label: string; en: string; icon: HataFeedIconName; run: () => void }[]>(() => [
	{ label: lookHomeCopy.createIssue, en: 'NEW ISSUE', icon: 'issuePlus', run: () => emit('create', 'issue') },
	{ label: lookHomeCopy.viewIssues, en: 'ISSUES', icon: 'issue', run: () => emit('navigate', 'issues') },
	// 旗鯖fork(2026-11-25): カスタム絵文字の管理の権限がある人は、申請でなく追加
	props.canManage ? { label: lookHomeCopy.addEmoji, en: 'ADD EMOJI', icon: 'emoji', run: () => emit('create', 'emoji') } : { label: lookHomeCopy.requestEmoji, en: 'EMOJI REQUEST', icon: 'emoji', run: () => emit('create', 'emoji') },
	props.canManage ? { label: lookHomeCopy.customEmojiPortal, en: 'CUSTOM EMOJI', icon: 'emojiCheck', run: () => emit('portal') } : { label: lookHomeCopy.seeEmojiRequested, en: 'MY EMOJI', icon: 'emojiCheck', run: () => emit('ownEmoji', null) },
	{ label: lookHomeCopy.checkRoadmap, en: 'ROADMAP', icon: 'map', run: () => emit('navigate', 'roadmap') },
	{ label: lookHomeCopy.tryBetaFeatures, en: 'BETA', icon: 'flask', run: () => emit('navigate', 'beta') },
]);

async function reload(): Promise<void> {
	if (props.preview) {
		generation++;
		notifications.value = props.preview.notifications;
		issues.value = props.preview.issues;
		openTotal.value = props.preview.openTotal;
		trail.value = props.preview.trail;
		unassigned.value = props.preview.unassigned;
		loading.value = false;
		emit('unread', props.preview.notifications.filter(item => !item.isRead).length);
		return;
	}
	if (!$i) return;
	const request = ++generation;
	const data = await loadHataFeedHome({ projectId: props.projectId, userId: $i.id, isStaff: props.isStaff });
	if (request !== generation) return;
	notifications.value = data.notifications;
	issues.value = data.issues;
	openTotal.value = data.openTotal;
	trail.value = data.trail;
	unassigned.value = data.unassigned;
	loading.value = false;
	emit('unread', data.unreadCount);
}

async function readAll(): Promise<void> {
	if (props.preview) {
		notifications.value = notifications.value.map(item => ({ ...item, isRead: true }));
		emit('unread', 0);
		return;
	}
	await markHataFeedNotificationsRead();
	if (hataFeedUnreadCount.value !== 0) return;
	notifications.value = notifications.value.map(item => ({ ...item, isRead: true }));
	emit('unread', 0);
}

function runTodo(item: HataFeedTodo): void {
	switch (item.go.kind) {
		case 'issue': emit('issue', item.go.issueId); break;
		case 'ownEmoji': emit('ownEmoji', item.go.requestId); break;
		case 'review': emit('review'); break;
		case 'unassigned': emit('unassigned'); break;
	}
}

function openActivity(item: HataFeedActivityItem): void {
	if (item.issueId) { emit('issue', item.issueId); return; }
	if (item.type === 'newIssue') { emit('navigate', 'issues'); return; }
	// 絵文字の通知：自分の申請なら自分の申請の画面、モデレーターに届いた他の人の分なら審査
	const own = item.emojiRequestId != null && props.ownEmojiRequests.some(request => request.id === item.emojiRequestId);
	if (props.isStaff && !own) emit('review');
	else emit('ownEmoji', own ? item.emojiRequestId ?? null : null);
}

watch(() => [props.projectId, props.isStaff] as const, () => { loading.value = true; void reload(); });
watch(() => props.active, active => { if (active) void reload(); });
onMounted(() => { void reload(); });
onActivated(() => { if (props.active) void reload(); });

defineExpose({ reload });
</script>

<style module>
.home {
	flex: 1;
	min-width: 0;
	min-height: 0;
	display: grid;
	grid-template-columns: minmax(0, 1fr) 340px;
	grid-template-rows: minmax(0, 1fr);
	gap: 14px;
	color: var(--hl-text);
}

.left {
	min-height: 0;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

/* 旗鯖fork(2026-11-25 利用者の指示): 高い窓では伸びて、下の端をアクティビティにそろえる（低い窓では中身の高さのまま、左の列がスクロール） */
.middle {
	flex: 1 0 auto;
	display: grid;
	grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr);
	gap: 14px;
}

.stack {
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.stack > section { flex: 1 0 auto; }

.stack > section:first-child { flex-grow: 2; }

/* デッキの窓（キャンバス HataFeedDeck の isHome） */
.deck {
	flex: 1;
	min-width: 0;
	min-height: 0;
	padding: 2px 0 14px;
	color: var(--hl-text);
}

.columns {
	display: grid;
	grid-template-columns: 286px minmax(0, 1fr);
	align-items: start;
	gap: 12px;
}

.column {
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.deck[data-arrangement='single'] > .columns { grid-template-columns: minmax(0, 1fr); }

.deck[data-arrangement='single'] > .columns > .columnMain { order: -1; }
</style>
