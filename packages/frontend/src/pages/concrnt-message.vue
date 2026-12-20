<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: コンカレの投稿の詳細のページ（設計書 6.5。前の ConcrntNoteDialog の置き換え）。Hataskey のノートの詳細（pages/note.vue・MkNoteDetailed）の配置に合わせる。
上に返信先を 2 件までさかのぼり、それより上は「さらに読む」。本文のカードの下に日時と配った TL のチップ、その下に返信・リルート・リアクションのタブ。
道すじの :uri は人が書き換えられるので、形を確かめてから読む。同意が無い間・つないでいない間は何も読まず、つなぐ案内を出す。
本文を先に出し、返信先・チップの名前・タブの中身はあとから読む（読めなくても本文は止めない）。
-->

<template>
<PageWithHeader>
	<div class="_spacer" :style="{ '--MI_SPACER-w': '800px' }">
		<div :class="$style.root">
			<div v-if="!consented || (state.initialized && state.status !== 'connected')" :class="$style.empty">
				<i class="concrnt-icon" :class="$style.emptyIcon" aria-hidden="true"></i>
				<p :class="$style.emptyTitle">{{ state.connection ? timelineCopy.checkConnection : timelineCopy.link }}</p>
				<p :class="$style.emptyText">{{ state.error || timelineCopy.linkLead }}</p>
				<MkButton link to="/settings/link/hata?focusSetting=ccProfile" primary rounded>{{ timelineCopy.openSettings }}</MkButton>
			</div>
			<div v-else-if="invalid" :class="$style.empty" role="alert">
				<p :class="$style.emptyText">{{ copy.invalidUri }}</p>
			</div>
			<MkLoading v-else-if="!state.initialized || (loading && !message)"/>
			<div v-else-if="failed" :class="$style.empty" role="alert">
				<p :class="$style.emptyText">{{ copy.failed }}</p>
				<MkButton rounded data-retry @click="load()">{{ copy.retry }}</MkButton>
			</div>
			<template v-else-if="message">
				<!-- 返信先（古い順に上から）。それより上は「さらに読む」。 -->
				<div v-if="message.kind === 'reply' && message.targetUri" :class="$style.ancestors" data-ancestors>
					<button v-if="nextAncestorUri && !ancestorsLoading && !ancestorFailed" class="_button" :class="$style.readMore" data-read-more @click="readMore">
						<i class="ti ti-chevron-up" aria-hidden="true"></i><span>{{ copy.readMore }}</span>
					</button>
					<MkLoading v-if="ancestorsLoading" :inline="true"/>
					<p v-if="ancestorFailed" :class="$style.ancestorFailed" role="status">
						<span>{{ copy.ancestorFailed }}</span>
						<button class="_button" :class="$style.textButton" @click="climb(ancestorStep())">{{ copy.retry }}</button>
					</p>
					<div v-for="ancestor in ancestors" :key="ancestor.uri" :class="$style.ancestor">
						<ConcrntNote :message="ancestor" :visualMode="visualMode" @update="replaceAncestor"/>
					</div>
				</div>

				<div class="_panel" :class="$style.main">
					<div data-main>
						<ConcrntNote :message="message" :visualMode="visualMode" @update="message = $event"/>
					</div>
					<div :class="$style.info">
						<time :datetime="message.createdAt">{{ fullDate }}</time>
						<span v-if="message.visibility === 'restricted'" :class="$style.visibility"><i class="ti ti-lock" aria-hidden="true"></i>{{ copy.restricted }}</span>
						<span v-else :class="$style.visibility"><i class="ti ti-world" aria-hidden="true"></i>{{ copy.public }}</span>
					</div>
					<div v-if="chips.length" :class="$style.posted">
						<span :class="$style.postedLabel">{{ copy.distributed }}</span>
						<span v-for="chip in chips" :key="chip.uri" :class="$style.chip" :data-chip="chip.kind" :title="chip.uri"><i :class="CONCRNT_DISTRIBUTION_ICONS[chip.kind]" aria-hidden="true"></i>{{ chip.name ?? kindLabels[chip.kind] }}</span>
					</div>

					<div :class="$style.tabs" role="tablist" :aria-label="copy.reactionsTabs">
						<button
							v-for="t in tabs" :key="t.key" class="_button" role="tab" :data-tab="t.key"
							:class="[$style.tab, { [$style.tabActive]: tab === t.key }]" :aria-selected="tab === t.key" @click="tab = t.key"
						>
							<i :class="t.icon" aria-hidden="true"></i><span>{{ t.label }}</span> <span :class="$style.tabCount">{{ formatCount(t.count) }}</span>
						</button>
					</div>
					<div role="tabpanel" :class="$style.panel">
						<MkInfo v-if="currentFeed.unavailable" role="status">{{ timelineCopyX.unavailable({ unavailable: currentFeed.unavailable }) }}</MkInfo>
						<MkLoading v-if="currentFeed.loading && !currentFeed.items.length"/>
						<div v-else-if="currentFeed.failed && !currentFeed.items.length" :class="$style.tabState" role="alert">
							<p>{{ copy.tabFailed }}</p>
							<MkButton rounded @click="loadFeed(tab)">{{ copy.retry }}</MkButton>
						</div>
						<p v-else-if="!currentFeed.items.length" :class="$style.tabState">{{ emptyText }}</p>
						<ul v-else-if="tab === 'reaction'" :class="$style.reactionRows" data-tab-items>
							<li v-for="entry in feeds.reaction.items" :key="entry.uri">
								<button class="_button" :class="$style.reactionRow" data-reaction-row @click="openUser(entry)">
									<img v-if="concrntEmojiUrl(entry.imageUrl)" :class="$style.reactionEmoji" :src="concrntEmojiUrl(entry.imageUrl)" :alt="entry.shortcode" :title="entry.shortcode ? `:${entry.shortcode}:` : undefined" loading="lazy" referrerpolicy="no-referrer"/>
									<img v-if="concrntAvatarUrl(entry.avatarUrl)" :class="$style.reactionAvatar" :src="concrntAvatarUrl(entry.avatarUrl)" alt="" loading="lazy" referrerpolicy="no-referrer"/>
									<span v-else :class="[$style.reactionAvatar, $style.avatarFallback]" aria-hidden="true"><i class="ti ti-user"></i></span>
									<span :class="$style.reactionName">{{ concrntDisplayName(entry.name) }}</span>
									<MkTime :class="$style.reactionTime" :time="entry.createdAt"/>
								</button>
							</li>
						</ul>
						<div v-else :class="$style.notes" data-tab-items>
							<ConcrntNote v-for="item in messageFeed.items" :key="item.uri" :class="$style.note" :message="item" :visualMode="visualMode" @update="replaceItem"/>
						</div>
						<button
							v-if="currentFeed.next && currentFeed.items.length" class="_button" :class="$style.more" data-tab-more
							:disabled="currentFeed.loading" @click="loadFeed(tab, true)"
						>
							<MkLoading v-if="currentFeed.loading" :inline="true"/><span v-else>{{ copy.more }}</span>
						</button>
					</div>
				</div>
			</template>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onMounted, provide, reactive, ref, watch } from 'vue';
import type { ConcrntMessage, ConcrntReactionEntry } from '@/utility/concrnt/types.js';
import type { ConcrntDistributionKind } from '@/utility/concrnt/detail.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import ConcrntNote from '@/components/concrnt/ConcrntNote.vue';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { versatileLang } from '@/utility/intl-const.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntState as state, initializeConcrnt, runConcrntAction } from '@/utility/concrnt/runtime.js';
import { fetchConcrntMessage, storeConcrntMessage } from '@/utility/concrnt/message-cache.js';
import { concrntListState, concrntMessageUriOf, concrntPostListKey, openConcrntMessage, openConcrntUser } from '@/utility/concrnt/composer.js';
import {
	CONCRNT_ANCESTOR_FIRST, CONCRNT_ANCESTOR_LIMIT, CONCRNT_ANCESTOR_STEP, CONCRNT_DETAIL_PAGE, CONCRNT_DISTRIBUTION_ICONS, CONCRNT_DISTRIBUTION_LIMIT, concrntDistributionChips,
} from '@/utility/concrnt/detail.js';
import { concrntDisplayName } from '@/utility/concrnt/content.js';
import { concrntAvatarUrl, concrntEmojiUrl } from '@/utility/concrnt/media.js';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._messagePage;
const timelineCopy = i18n.ts._hata._concrnt._timeline;
const timelineCopyX = i18n.tsx._hata._concrnt._timeline;

type Tab = 'reply' | 'reroute' | 'reaction';
interface Feed<T> { items: T[]; next: string | null; loading: boolean; loaded: boolean; failed: boolean; unavailable: number }

const props = defineProps<{
	/** ルーターが符号を戻した URI（cckv:// か ccfs://）。形は concrntMessageUriOf で確かめる。 */
	uri: string;
}>();

const router = useRouter();
const consented = computed(() => hasConcrntConsent());
const message = ref<ConcrntMessage | null>(null);
const loading = ref(false);
const failed = ref(false);
const invalid = ref(false);
const ancestors = ref<ConcrntMessage[]>([]);
const nextAncestorUri = ref<string | undefined>();
const ancestorsLoading = ref(false);
const ancestorFailed = ref(false);
const timelineInfo = reactive<Record<string, { name?: string; schema?: string } | undefined>>({});
const tab = ref<Tab>('reply');
const emptyFeed = <T>(): Feed<T> => ({ items: [], next: null, loading: false, loaded: false, failed: false, unavailable: 0 });
const feeds = reactive({ reply: emptyFeed<ConcrntMessage>(), reroute: emptyFeed<ConcrntMessage>(), reaction: emptyFeed<ConcrntReactionEntry>() });
let request = 0;

// 中のカードに、ここが詳細のページだと知らせる（「投稿のページ」を出さない・いまの投稿へは進まない）。
// ページの中のカードからの返信・引用は、ホームだけを既定にする（共有の選びはここに見えていない。裁定 29）。
provide(concrntPostListKey, computed(() => ''));
provide(CONCRNT_DETAIL_PAGE, {
	isCurrent: uri => uri === props.uri || uri === message.value?.uri || (message.value?.key !== undefined && uri === message.value.key),
});

const visualMode = computed(() => (prefer.r['simpleUi.deckMode']?.value ?? false) ? 'hataskey-deck' as const : 'hataskey-normal' as const);
const numberFormatter = new Intl.NumberFormat(versatileLang);
const formatCount = (value: number): string => numberFormatter.format(value);
const dateFormatter = new Intl.DateTimeFormat(versatileLang, { dateStyle: 'medium', timeStyle: 'medium' });
const fullDate = computed(() => {
	const date = message.value ? new Date(message.value.createdAt) : null;
	return date && Number.isFinite(date.getTime()) ? dateFormatter.format(date) : '';
});

const kindLabels: Record<ConcrntDistributionKind, string> = {
	home: copy.home, list: copy.list, community: copy.community, activitypub: copy.activityPub, bluesky: copy.bluesky, timeline: copy.timeline,
};
const chips = computed(() => concrntDistributionChips(message.value?.distributes ?? [], timelineInfo, concrntListState.items));

/** 関連の鍵（associate）は投稿の cckv の鍵。読めた URI と違うことがあるので、鍵があればそれを使う。 */
const associationUri = computed(() => message.value ? message.value.key ?? message.value.uri : '');
const tabs = computed(() => {
	const counts = message.value?.associationCounts ?? {};
	return [
		{ key: 'reply' as const, label: copy.replies, icon: 'ti ti-arrow-back-up', count: counts['https://schema.concrnt.world/a/reply.json'] ?? 0 },
		{ key: 'reroute' as const, label: copy.reroutes, icon: 'ti ti-repeat', count: counts['https://schema.concrnt.world/a/reroute.json'] ?? 0 },
		{ key: 'reaction' as const, label: copy.reactions, icon: 'ti ti-icons', count: (message.value?.reactions ?? []).reduce((sum, reaction) => sum + reaction.count, 0) },
	];
});
const currentFeed = computed<Feed<unknown>>(() => feeds[tab.value]);
const messageFeed = computed(() => tab.value === 'reroute' ? feeds.reroute : feeds.reply);
const emptyText = computed(() => tab.value === 'reaction' ? copy.noReactions : tab.value === 'reroute' ? copy.noReroutes : copy.noReplies);

function reset(): void {
	message.value = null;
	failed.value = false;
	invalid.value = false;
	ancestors.value = [];
	nextAncestorUri.value = undefined;
	ancestorsLoading.value = false;
	ancestorFailed.value = false;
	for (const key of Object.keys(timelineInfo)) delete timelineInfo[key];
	tab.value = 'reply';
	feeds.reply = emptyFeed();
	feeds.reroute = emptyFeed();
	feeds.reaction = emptyFeed();
}

/** 同意とつながりと URI の形を確かめてから読む。同意が無い間は、つなぐ処理も読みも始めない。 */
async function load(): Promise<void> {
	if (!hasConcrntConsent()) return;
	const id = ++request;
	const uri = concrntMessageUriOf(props.uri);
	if (!uri) {
		reset();
		invalid.value = true;
		return;
	}
	await initializeConcrnt();
	if (id !== request || !hasConcrntConsent() || state.status !== 'connected') return;
	reset();
	loading.value = true;
	try {
		const found = await runConcrntAction(client => client.getMessage(uri));
		if (id !== request) return;
		storeConcrntMessage(found);
		message.value = found;
	} catch {
		if (id === request) failed.value = true;
		return;
	} finally {
		if (id === request) loading.value = false;
	}
	// ここからは飾り。読めなくても本文は止めない。
	nextAncestorUri.value = replyTargetOf(message.value);
	void climb(CONCRNT_ANCESTOR_FIRST);
	void loadTimelineNames();
	void loadFeed('reply');
}

function replyTargetOf(value: ConcrntMessage | null): string | undefined {
	return value?.kind === 'reply' ? value.targetUri : undefined;
}

/** つぎに「さらに読む」で読む数（ページの中の上限まで）。 */
function ancestorStep(): number {
	return ancestors.value.length === 0 ? CONCRNT_ANCESTOR_FIRST : Math.min(CONCRNT_ANCESTOR_STEP, CONCRNT_ANCESTOR_LIMIT - ancestors.value.length);
}

/** 返信先を count 件さかのぼり、古い順に上へ足す。輪になった返信はそこで止める。 */
async function climb(count: number): Promise<void> {
	if (ancestorsLoading.value || count <= 0) return;
	const id = request;
	ancestorsLoading.value = true;
	ancestorFailed.value = false;
	const seen = new Set([message.value?.uri, message.value?.key, ...ancestors.value.flatMap(item => [item.uri, item.key])].filter(Boolean));
	let cursor = nextAncestorUri.value;
	const found: ConcrntMessage[] = [];
	try {
		while (cursor && found.length < count && !seen.has(cursor)) {
			const parent = await fetchConcrntMessage(cursor);
			if (id !== request) return;
			seen.add(cursor);
			seen.add(parent.uri);
			found.push(parent);
			cursor = replyTargetOf(parent);
		}
		if (cursor && seen.has(cursor)) cursor = undefined;
	} catch {
		if (id === request) ancestorFailed.value = true;
	} finally {
		if (id === request) {
			ancestors.value = [...found.reverse(), ...ancestors.value];
			nextAncestorUri.value = cursor;
			ancestorsLoading.value = false;
		}
	}
}

/** 「さらに読む」。ページの中の上限に来たら、それより上の投稿のページを開く。 */
function readMore(): void {
	const next = nextAncestorUri.value;
	if (!next) return;
	if (ancestors.value.length >= CONCRNT_ANCESTOR_LIMIT) { void openConcrntMessage(next, router); return; }
	void climb(ancestorStep());
}

/** チップの名前（TL の文書の名前と schema）。上限の数だけ読み、読めない TL は種類の名前のままにする。 */
async function loadTimelineNames(): Promise<void> {
	const id = request;
	const uris = [...new Set(message.value?.distributes ?? [])].slice(0, CONCRNT_DISTRIBUTION_LIMIT);
	await Promise.allSettled(uris.map(async uri => {
		const info = await runConcrntAction(client => client.getTimelineInfo(uri));
		if (id === request) timelineInfo[uri] = { name: info.name, schema: info.schema };
	}));
}

async function loadFeed(kind: Tab, more = false): Promise<void> {
	const feed = feeds[kind];
	if (feed.loading || !message.value || (more && !feed.next)) return;
	const id = request;
	const uri = associationUri.value;
	const cursor = more ? feed.next ?? undefined : undefined;
	feed.loading = true;
	feed.failed = false;
	try {
		if (kind === 'reaction') {
			const page = await runConcrntAction(client => client.getAssociations(uri, 'reaction', cursor));
			if (id !== request) return;
			const known = new Set(more ? feeds.reaction.items.map(item => item.uri) : []);
			feeds.reaction.items = more ? [...feeds.reaction.items, ...page.items.filter(item => !known.has(item.uri))] : page.items;
			feeds.reaction.next = page.next;
		} else {
			const page = await runConcrntAction(client => client.getAssociations(uri, kind, cursor));
			if (id !== request) return;
			const target = feeds[kind];
			const known = new Set(more ? target.items.map(item => item.uri) : []);
			target.items = more ? [...target.items, ...page.items.filter(item => !known.has(item.uri))] : page.items;
			target.next = page.next;
			target.unavailable = (more ? target.unavailable : 0) + page.unavailable;
		}
		feed.loaded = true;
	} catch {
		if (id === request) feed.failed = true;
	} finally {
		if (id === request) feed.loading = false;
	}
}

/** 同じ投稿の差し替え（リアクションのあとなど）。同じ URI だけを入れ替える。 */
function replaceItem(item: ConcrntMessage): void {
	for (const feed of [feeds.reply, feeds.reroute]) {
		const index = feed.items.findIndex(entry => entry.uri === item.uri);
		if (index >= 0) feed.items.splice(index, 1, item);
	}
}

function replaceAncestor(item: ConcrntMessage): void {
	const index = ancestors.value.findIndex(entry => entry.uri === item.uri);
	if (index >= 0) ancestors.value.splice(index, 1, item);
}

function openUser(entry: ConcrntReactionEntry): void {
	void openConcrntUser(entry.ccid, entry.profile, router);
}

watch(tab, value => {
	if (message.value && !feeds[value].loaded && !feeds[value].loading) void loadFeed(value);
});
watch(() => props.uri, () => { void load(); });
watch(() => [state.status, state.busy] as const, ([status, busy]) => {
	if (status === 'connected' && !busy && !message.value && !loading.value && !invalid.value && !failed.value) void load();
});
onMounted(() => { void load(); });

definePage(() => ({
	title: copy.heading,
	icon: 'concrnt-icon',
	...(fullDate.value ? { subtitle: fullDate.value } : {}),
}));
</script>

<style lang="scss" module>
.root {
	word-break: auto-phrase;
	line-break: strict;
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 48px 20px;
	text-align: center;
	text-wrap: balance;
}

.emptyIcon {
	width: 36px;
	height: 36px;
	opacity: .7;
}

.emptyTitle {
	margin: 0;
	font-weight: bold;
}

.emptyText {
	margin: 0;
	opacity: .75;
	text-wrap: pretty;
}

.ancestors {
	display: grid;
	gap: 8px;
	margin-bottom: 12px;
}

.readMore {
	display: inline-flex;
	align-items: center;
	justify-self: center;
	gap: 6px;
	padding: 6px 14px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 999px;
	font-size: .9em;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}

.ancestorFailed {
	display: flex;
	justify-content: center;
	align-items: center;
	gap: 8px;
	margin: 0;
	font-size: .9em;
	opacity: .8;
}

.textButton {
	color: var(--MI_THEME-accent);

	&:hover { text-decoration: underline; }
}

.ancestor {
	position: relative;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
	overflow: clip;
}

.main {
	overflow: clip;
	container-type: inline-size;
}

.info {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 12px;
	padding: 4px 18px 8px;
	font-size: .9em;
	opacity: .75;
}

.visibility {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.posted {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	padding: 0 18px 12px;
	font-size: .9em;
}

.postedLabel {
	margin-right: 2px;
	opacity: .75;
}

.chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	max-width: 100%;
	padding: 2px 10px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 999px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* MkNoteDetailed のタブと同じ形。 */
.tabs {
	display: flex;
	border-top: solid 0.5px var(--MI_THEME-divider);
	border-bottom: solid 0.5px var(--MI_THEME-divider);
}

.tab {
	flex: 1;
	display: inline-flex;
	justify-content: center;
	align-items: center;
	gap: 4px;
	padding: 12px 8px;
	border-top: solid 2px transparent;
	border-bottom: solid 2px transparent;
}

.tabActive {
	border-bottom: solid 2px var(--MI_THEME-accent);
}

.tabCount {
	margin-left: 2px;
	opacity: .6;
}

.panel {
	min-height: 80px;
}

.tabState {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	margin: 0;
	padding: 28px 16px;
	text-align: center;
	opacity: .75;

	> p { margin: 0; }
}

.notes {
	display: grid;
}

.note:not(:first-child) {
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.reactionRows {
	margin: 0;
	padding: 8px;
	list-style: none;
}

.reactionRow {
	display: flex;
	align-items: center;
	gap: 10px;
	width: 100%;
	padding: 8px 10px;
	border-radius: 10px;
	text-align: start;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}

.reactionEmoji {
	width: 26px;
	height: 26px;
	object-fit: contain;
}

.reactionAvatar {
	width: 32px;
	height: 32px;
	border-radius: 50%;
	object-fit: cover;
}

.avatarFallback {
	display: inline-flex;
	justify-content: center;
	align-items: center;
	background: var(--MI_THEME-buttonBg);
}

.reactionName {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-weight: bold;
}

.reactionTime {
	font-size: .85em;
	opacity: .7;
}

.more {
	display: block;
	width: 100%;
	padding: 14px;
	color: var(--MI_THEME-accent);

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}
</style>
