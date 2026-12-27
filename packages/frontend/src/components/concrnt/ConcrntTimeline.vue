<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL（コンカレントのタイムライン）。外部TL(MkExternalTimeline)と同じ Hataskey UI のカード契約で並べる。
投稿・返信・引用はポップアップの投稿フォーム、リアクションは絵文字ピッカーで行い、TLには直置きしない。
通知は旗鯖の通知トーストと通知ページ（コンカレントのタブ）へ外部として流す。
新着は socket で聞き（realtime.ts）、上にいるときは差し込み、読み進めている間は Hataskey の TL と同じ新着の帯に溜める。
-->

<template>
<div ref="rootEl" :class="$style.root" :data-embedded="embedded" :data-concrnt-lists-in-navbar="listsInNavbar || undefined" :data-concrnt-column-list="columnList || undefined">
	<MkLoading v-if="!state.initialized"/>
	<div v-else-if="state.status !== 'connected'" :class="$style.empty">
		<i class="concrnt-icon" :class="$style.emptyIcon" aria-hidden="true"></i>
		<p :class="$style.emptyTitle">{{ state.connection ? timelineCopy.checkConnection : timelineCopy.link }}</p>
		<p :class="$style.emptyText">{{ state.error || timelineCopy.linkLead }}</p>
		<MkButton link to="/settings/link/hata?focusSetting=ccProfile" primary rounded>{{ timelineCopy.openSettings }}</MkButton>
	</div>
	<template v-else>
		<!-- Hataskey UI ではナビバーの 2 段目（ConcrntCtlRow）がリスト選び・送信履歴・投稿を受け持つ。 -->
		<div v-if="!listsInNavbar && !columnList" :class="$style.toolbar">
			<ConcrntListPicker :class="$style.listPicker" :modelValue="lists.uri" :lists="lists.items" :loading="lists.loading" :error="lists.error" :disabled="lists.pending || !active" @update:modelValue="selectList" @refresh="refreshConcrntLists"/>
			<button v-tooltip="timelineCopy.history" class="_button" :class="$style.toolButton" :aria-label="timelineCopy.history" @click="openConcrntHistory()">
				<i class="ti ti-history"></i><span v-if="pendingOperations" :class="$style.toolBadge">{{ pendingOperations }}</span>
			</button>
			<button v-tooltip="timelineCopy.post" class="_button" :class="[$style.toolButton, $style.compose]" :aria-label="timelineCopy.post" @click="focusComposer()"><i class="ti ti-pencil"></i></button>
		</div>
		<!-- 旗鯖fork: 探すから開いたコミュニティの TL では、頭にコミュニティの頭（設計書 6.10） -->
		<ConcrntCommunityHead v-if="communityUri" :uri="communityUri" :hit="communityHit" @search="(filter, label) => emit('communitySearch', filter, label)" @editLists="emit('editLists')"/>
		<!-- 旗鯖fork: 読めないとき（つながらないなど）は同じ帯に、再読み込みの絵のボタンを添える（同じ意味の帯を並べない） -->
		<MkInfo v-if="error" :class="$style.info" warn role="alert">
			<span :class="$style.errorRow"><span>{{ error }}</span><button type="button" class="_button" :class="$style.errorRefresh" data-concrnt-timeline-refresh :aria-label="timelineCopy.refresh" :title="timelineCopy.refresh" :disabled="loading" @click="load(false)"><i class="ti ti-refresh" aria-hidden="true"></i></button></span>
		</MkInfo>
		<MkInfo v-if="unavailable" :class="$style.info" role="status">{{ timelineCopyX.unavailable({ unavailable }) }}</MkInfo>
		<div v-if="showsNewPosts && !newNotesInNavbar" :class="$style.newPosts" :data-under="listsInNavbar ? 'navbar' : columnList ? 'head' : 'toolbar'">
			<button class="_buttonPrimary" :class="$style.newPostsButton" @click="releaseQueue()"><i class="ti ti-arrow-up" aria-hidden="true"></i><span>{{ newPostsText }}</span></button>
		</div>
		<MkLoading v-if="loading && !messages.length"/>
		<div v-else-if="!messages.length && !error" :class="$style.empty"><p :class="$style.emptyText">{{ timelineCopy.empty }}</p></div>
		<div
			v-else :class="$style.notes"
			:data-concrnt-timeline-ui="hataskeyUi ? 'hataskey' : undefined"
			:data-concrnt-timeline-mode="hataskeyUi ? visualMode : undefined"
			:data-concrnt-timeline-glass="hataskeyUi && glassBg ? 'on' : undefined"
			:data-concrnt-timeline-spacing="hataskeyUi ? spacing : undefined"
		>
			<ConcrntNote v-for="message in messages" :key="message.uri" :class="[$style.note, { [$style.skipRender]: skipRender }]" :message="message" :visualMode="visualMode" :glassBg="hataskeyUi && glassBg" @update="replace"/>
		</div>
		<!-- 初めのページを読めた分から出している間の、続きの印 -->
		<MkLoading v-if="filling && messages.length"/>
		<button v-if="next && messages.length" ref="moreEl" v-appear="prefer.s.enableInfiniteScroll ? loadMore : null" class="_button" :class="$style.more" :disabled="loading" @click="loadMore">
			<MkLoading v-if="loading" :inline="true"/><span v-else>{{ timelineCopy.more }}</span>
		</button>
	</template>
</div>
</template>

<script lang="ts">
import type { ConcrntRealtimeState as RealtimeState } from '@/utility/concrnt/realtime.js';

/** 同時に出ている CTL（ナビバーの CTL とデッキの列など）ごとの受け方。concrntState.realtime はこれをまとめたもの。 */
const realtimeStates = new Map<symbol, RealtimeState>();
</script>

<script lang="ts" setup>
import { computed, nextTick, provide, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getScrollContainer, scrollToTop } from '@@/js/scroll.js';
import { useDocumentVisibility } from '@@/js/use-document-visibility.js';
import type { ConcrntMessage } from '@/utility/concrnt/types.js';
import type { ConcrntService } from '@/utility/concrnt/service.js';
import type { ConcrntRealtimeState, ConcrntTimelineStream } from '@/utility/concrnt/realtime.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import ConcrntNote from '@/components/concrnt/ConcrntNote.vue';
import ConcrntListPicker from '@/components/concrnt/ConcrntListPicker.vue';
import ConcrntCommunityHead from '@/components/concrnt/ConcrntCommunityHead.vue';
import type { ConcrntCommunityHit, ConcrntSearchFilter } from '@/utility/concrnt/explore.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { concrntAvatarUrl } from '@/utility/concrnt/media.js';
import { isConcrntOffline } from '@/utility/concrnt/service.js';
import { concrntQueueBadgeCount } from '@/utility/concrnt/crosspost-queue.js';
import { concrntState as state, initializeConcrnt, runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntListState as lists, concrntPostCommunityKey, concrntPostListKey, concrntPostedRevision, openConcrntHistory, openConcrntPostForm, refreshConcrntLists, selectConcrntList } from '@/utility/concrnt/composer.js';
import { storeConcrntMessage } from '@/utility/concrnt/message-cache.js';
import { concrntPageReadKey } from '@/utility/concrnt/page-read.js';
import { CONCRNT_POLL_INTERVAL_MS, createConcrntTimelineStream } from '@/utility/concrnt/realtime.js';
import { useHataskeyTimelineNewNotes } from '@/utility/hataskey-timeline-new-notes.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';
const timelineCopy = i18n.ts._hata._concrnt._timeline;
const timelineCopyX = i18n.tsx._hata._concrnt._timeline;

const props = withDefaults(defineProps<{
	active?: boolean;
	embedded?: boolean;
	/** Use the Hataskey UI card contract shared with the external timeline. */
	hataskeyUi?: boolean;
	glassBg?: boolean;
	/** The Hataskey UI shows waiting posts in its navbar when this matches the shown tab (see hataskey-timeline-new-notes). */
	newNotesNavbarKey?: string;
	/** The shell's navbar (2nd row) switches lists, so the list picker and toolbar are not shown here. */
	listsInNavbar?: boolean;
	/**
	 * 旗鯖fork: デッキの CTL の列が自分で持つリスト（列ごとの選び）。URI で、空文字はホーム。
	 * 渡したときは、ナビバーと共有の選び（concrntListState.uri）を読まず・書かず、この列だけをそのリストに向ける。
	 * リスト選びと道具の列は列の頭（ConcrntDeckColumn）が受け持つので出さない。
	 */
	listUri?: string;
	/**
	 * 旗鯖fork: 探すから開いたコミュニティ（設計書 6.10）。渡したときは、リストではなくそのコミュニティの TL だけを読み、
	 * 頭にコミュニティの頭を置き、投稿・返信・引用の送り先の既定をそのコミュニティにする。
	 */
	communityUri?: string;
	/** 探すのカードの中身（30 日の投稿数など）。コミュニティの頭に渡す。 */
	communityHit?: ConcrntCommunityHit;
}>(), { active: true, embedded: false, hataskeyUi: false, glassBg: false, listsInNavbar: false, listUri: undefined, communityUri: undefined, communityHit: undefined });

const emit = defineEmits<{
	/** コミュニティの頭の「このコミュニティで検索」。 */
	communitySearch: [filter: ConcrntSearchFilter, label: string];
	/** コミュニティの頭の「リストに足す」の板の「リストを編集」。 */
	editLists: [];
}>();

const columnList = computed(() => props.listUri !== undefined);
// 旗鯖fork: 列が自分のリストを持つときだけ、中のカードの返信・引用の送り先にそのリストを渡す（列の外は共有の選び）。
if (props.listUri !== undefined) provide(concrntPostListKey, computed(() => props.listUri));
// 旗鯖fork: コミュニティの TL のときは、中のカードの返信・引用の送り先にそのコミュニティを渡す（無いときは undefined で、上の決まりのまま）。
provide(concrntPostCommunityKey, computed(() => props.communityUri));
/** いま読むリスト（列の選び、無ければ共有の選び）。 */
const wantedList = computed(() => props.listUri !== undefined ? props.listUri : lists.uri);

const visualMode = computed(() => !props.hataskeyUi ? 'legacy' as const : (prefer.r['simpleUi.deckMode']?.value ?? false) ? 'hataskey-deck' as const : 'hataskey-normal' as const);
const spacing = computed(() => {
	const value = prefer.r['simpleUi.noteSpacing']?.value ?? 'moderate';
	return visualMode.value === 'hataskey-normal' && value === 'compact' ? 'moderate' : value;
});
// 旗鯖fork: 画面の外のカードの描画を省く。Hataskey UI のカードは、背景ぼかしの上でも省いて見た目が変わらない（影の分は CSS の overflow-clip-margin で残す）
const skipRender = computed(() => prefer.s.skipNoteRender && props.hataskeyUi);
const messages = ref<ConcrntMessage[]>([]);
const next = ref<string | null>(null);
const unavailable = ref(0);
const loading = ref(false);
const error = ref('');
const pendingOperations = concrntQueueBadgeCount;
let request = 0;
let alive = true;

function report(failure: unknown): void { error.value = isConcrntOffline(failure) ? timelineCopy.offline : failure instanceof Error ? failure.message : timelineCopy.failed; }

/** 初めのページを、読めた分から出している途中か */
const filling = ref(false);
let pageRead: Promise<void> | null = null;
provide(concrntPageReadKey, async () => { while (pageRead) await pageRead; });

const moreEl = ref<HTMLElement | null>(null);
/** 続きを読んでいる間に、一覧の終わりまで来たか */
let reachedEndWhileLoading = false;

/** 出ている一覧の下に足す（もう出ている投稿は、その場で新しい中身にする）。 */
function append(items: ConcrntMessage[]): void {
	for (const item of items) storeConcrntMessage(item);
	messages.value = [...new Map([...messages.value, ...items].map(message => [message.uri, message])).values()];
}

/** catchUp は、溜めきれなかった新着を読むための読み直し。読む間に下へ読み進めていたら、一覧を入れ替えない。 */
async function load(more: boolean, catchUp = false): Promise<void> {
	if (!props.active) return;
	const id = ++request;
	loading.value = true;
	error.value = '';
	reachedEndWhileLoading = false;
	// 途中まで出した初めのページは、続きの位置が分からないまま残さず、初めから出し直す。
	if (filling.value) messages.value = [];
	// 読めた分から出すのは、下に足すだけのとき（初めのページと続き）。中身のある一覧の読み直しは、並びが動かないよう全部読めてから入れ替える。
	const progressive = more || !messages.value.length;
	filling.value = progressive && !more;
	let pageArrived = false;
	let finishRead: (() => void) | null = null;
	const reported = new Set<string>();
	const onItems = (items: ConcrntMessage[]) => {
		if (!alive || request !== id) return;
		for (const item of items) reported.add(item.uri);
		append(items);
	};
	try {
		// コミュニティの TL はリストを読まないので、リストが読めなくても止めない（頭の ＋ の印に使うだけ）。
		if (!more && !await refreshConcrntLists() && !props.communityUri) {
			if (alive && request === id && lists.error) error.value = lists.error;
			return;
		}
		if (!alive || request !== id) return;
		// 選んだリストが消えているとき：ナビバーの 2 段目ではホームのタブを選んだものとして、ホームを出す（保存した選びは書き換えない）。
		// リスト選びのある画面（デッキ・UI S）では、選び直してもらう。
		// 列が自分で持つ選びも、消えたリストはホームとして読む（頭のタブもホームを選んだ形で出す）。
		const wanted = wantedList.value;
		const missing = !!wanted && !lists.items.some(list => list.uri === wanted);
		if (missing && !props.listsInNavbar && !columnList.value && !props.communityUri) { error.value = timelineCopy.listNotFound; return; }
		const listUri = missing ? undefined : wanted || undefined;
		const community = props.communityUri;
		const cursor = more ? next.value ?? undefined : undefined;
		let client: ConcrntService | undefined;
		const options = progressive ? { onItems } : {};
		// 読み終えているリストを渡して、同じリストの読み直しを省く。
		const list = lists.items.find(item => item.uri === listUri);
		if (progressive) {
			const read = new Promise<void>(resolve => { finishRead = resolve; });
			pageRead = read;
			void read.then(() => { if (pageRead === read) pageRead = null; });
		}
		const page = await runConcrntAction(current => { client = current; return community ? current.getCommunityTimeline(community, cursor, options) : current.getTimeline(state.settings.profile, listUri, cursor, { ...options, list }); });
		if (!alive || request !== id) return;
		pageArrived = true;
		if (catchUp && !atTop()) return;
		if (progressive) append(page.items.filter(item => !reported.has(item.uri)));
		else {
			for (const item of page.items) storeConcrntMessage(item);
			messages.value = page.items;
		}
		next.value = page.next;
		unavailable.value = page.unavailable;
		if (!more && client) {
			// 読み直した先頭に、溜めていた新着も入っている。
			queued.value = [];
			skipped.value.clear();
			listen(client, page.timelines);
		}
	} catch (failure) {
		if (alive && request === id) report(failure);
	} finally {
		(finishRead as (() => void) | null)?.();
		if (alive && request === id) {
			loading.value = false;
			filling.value = false;
			if (!more) reloadFailed = !pageArrived;
			if (more && reachedEndWhileLoading) void nextTick(continueAtEnd);
		}
	}
}

function loadMore(): void {
	if (loading.value) { reachedEndWhileLoading = true; return; }
	if (next.value) void load(true);
}

/** 続きを読めた分から足すので、読み終える前に終わりまで来ることがある。まだ終わりが見えていれば、その分を続けて読む。 */
function continueAtEnd(): void {
	const rect = moreEl.value?.getBoundingClientRect();
	if (alive && rect && rect.top < window.innerHeight && rect.bottom >= 0) loadMore();
}

function replace(message: ConcrntMessage): void {
	// 同じ URI の新しい中身に差し替える（外して入れ直すと、開いた CW や取った AP の本文が閉じる）。
	messages.value = messages.value.map(item => item.uri === message.uri ? message : item);
	if (queued.value.some(item => item.uri === message.uri)) queued.value = queued.value.map(item => item.uri === message.uri ? message : item);
}

async function selectList(uri: string): Promise<void> {
	// 列が自分で持つ選びは、頭（ConcrntDeckColumn）が保存して listUri で渡す。共有の選びは動かさない。
	if (columnList.value) return;
	try {
		if (!await selectConcrntList(uri) || !alive) return;
		request++;
		retarget();
		messages.value = []; next.value = null; unavailable.value = 0;
		await load(false);
	} catch (failure) { if (alive) report(failure); }
}

let retargetedInTick = false;
// 旗鯖fork: コミュニティを開いた・閉じた・替えたら、この TL を向け直して読み直す（前の TL の新着は捨てる）。
watch(() => props.communityUri, (uri, before) => {
	if (uri === before) return;
	request++;
	retarget();
	messages.value = []; next.value = null; unavailable.value = 0;
	retargetedInTick = true;
	void nextTick(() => { retargetedInTick = false; });
	void load(false);
});
// 列の選びが変わったら、この列だけを向け直して読み直す（前のリストの新着は捨てる）。
watch(() => props.listUri, (uri, before) => {
	if (uri === undefined || before === undefined || uri === before) return;
	request++;
	retarget();
	messages.value = []; next.value = null; unavailable.value = 0;
	// 同じ時に active も変わっても、読むのは 1 度だけ（下の active の見張りは、この回は読まない）。
	retargetedInTick = true;
	void nextTick(() => { retargetedInTick = false; });
	void load(false);
});

// 旗鯖fork: 読んでいるリストが消えたら（リストの窓やほかの端末で消して、一覧を読み直した）、ホームとして読み直す（設計書 6.11）。
// 動かすのは「前に読み終えた一覧にあった URI が、読み直したら無い」の変わり目だけ（URI ごとに 1 度）。読んでいる間（ready が false）は前のまま。
// 消えたままの一覧を読み直すたびに中身を捨てない（デッキでほかの列が読むたびに TL がちらついて先頭に戻るので）。
// 保存した選びは書き換えない。URI が変わったときと同じく向け直して前の中身と新着を捨てる。読んでいる最中なら、その読み込みも捨てて読み直す。
// 動いていない列は、動き出したときに読み直す（下の active の見張りが、中身が空なら読む）。
let listSeen: string | null = null;
watch(() => [lists.ready ? lists.items.map(list => list.uri) : null, wantedList.value, props.communityUri] as const, ([uris, wanted, community]) => {
	if (!uris) return;
	if (!wanted || community) { listSeen = null; return; }
	if (uris.includes(wanted)) { listSeen = wanted; return; }
	if (listSeen !== wanted) return;
	listSeen = null;
	request++;
	loading.value = false;
	filling.value = false;
	retarget();
	messages.value = []; next.value = null; unavailable.value = 0;
	if (!props.active) return;
	retargetedInTick = true;
	void nextTick(() => { retargetedInTick = false; });
	void load(false);
}, { immediate: true });

function clear(): void {
	request++;
	loading.value = false;
	filling.value = false;
	stopListening();
	reloadFailed = false;
	messages.value = []; queued.value = []; skipped.value.clear(); next.value = null; unavailable.value = 0; error.value = '';
}

// ===== リアルタイムの新着 =====
const rootEl = ref<HTMLElement | null>(null);
const queued = ref<ConcrntMessage[]>([]);
/** 読み進めている間に、中身まで読んで溜めておく新着の件数。超えた分は URI だけを skipped に控え、上に戻ったときに読む。 */
const MAX_QUEUED = 100;
/** 控えた分がこれより多ければ、1 件ずつ読まずに先頭のページを読み直す（1 ページの件数と同じ）。 */
const MAX_SKIPPED_READ = 40;
const skipped = ref(new Set<string>());
/** 先頭の読み直しに失敗したか。失敗したあとは、スクロールでは読み直さず、ボタンを押したときだけやり直す（不調のサーバーに要求を続けない） */
let reloadFailed = false;
const waitingCount = computed(() => queued.value.length + skipped.value.size);
const visibility = useDocumentVisibility();
/** タブが隠れている間・CTL を出していない間は聞かない。 */
// 旗鯖fork: Hataskey の TL の「リアルタイム」を切っている間は、socket をつながず、MkStreamingNotesTimeline と同じ間隔で新着を取りに行く（点は出さない）。
//   隠れている・CTL を出していない間は、どちらでも取りに行かない。
const realtimeOn = computed(() => store.r.realtimeMode.value);
const listening = computed(() => props.active && visibility.value !== 'hidden');

/** MkStreamingNotesTimeline の POLLING_INTERVAL と同じ式。 */
function pollingMs(): number {
	const min = 10000;
	switch (prefer.s.pollingInterval) {
		case 1: return min * 1.5 * 1.5;
		case 2: return min * 1.5;
		default: return min;
	}
}

const numberFormatter = new Intl.NumberFormat(versatileLang);
const newPostsBehavior = computed(() => prefer.r.newNoteReceivedNotificationBehavior.value);
const showsNewPosts = computed(() => props.active && waitingCount.value > 0 && ['default', 'count'].includes(newPostsBehavior.value));
const newPostsText = computed(() => timelineCopyX.newPosts({ n: numberFormatter.format(waitingCount.value) }));
const newNotesInNavbar = useHataskeyTimelineNewNotes(() => props.newNotesNavbarKey, () => !showsNewPosts.value ? null : {
	text: newPostsText.value,
	icon: 'ti ti-arrow-up',
	count: waitingCount.value,
	avatars: queued.value.slice(0, 3).flatMap(message => { const url = concrntAvatarUrl(message.authorAvatarUrl); return url ? [{ id: message.uri, url }] : []; }),
	show: releaseQueue,
});
const RESOLVE_CONCURRENCY = 4;
let stream: ConcrntTimelineStream | null = null;
let streamSource: { client: ConcrntService; timelines: string[] } | null = null;
/** stopListening のたびに進め、遅れて届いた新着・差し替えを捨てる。 */
let realtimeGeneration = 0;
const resolving = new Set<string>();
const deletedWhileResolving = new Set<string>();
const refreshing = new Map<string, boolean>();
const realtimeOwner = Symbol('ctl');

/** Hataskey の TL（MkStreamingNotesTimeline の isTop）と同じ「上にいる」の決まり。 */
function atTop(): boolean {
	if (!listening.value) return false;
	const el = rootEl.value;
	const container = el ? getScrollContainer(el) : null;
	if (!el || !container) return true;
	return container.scrollTop <= el.offsetTop - container.offsetTop;
}

function listen(client: ConcrntService, timelines: string[]): void {
	if (streamSource && streamSource.client !== client) stopListening();
	streamSource = { client, timelines };
	stream?.setTimelines(timelines);
	syncStream();
}

function syncStream(): void {
	if (!streamSource) return;
	if (!listening.value) {
		stream?.pause();
		publishRealtime(null);
		return;
	}
	if (stream) { stream.setSocket(realtimeOn.value, realtimeOn.value ? CONCRNT_POLL_INTERVAL_MS : pollingMs()); stream.resume(); return; }
	const created = createConcrntTimelineStream({
		socket: realtimeOn.value,
		pollIntervalMs: realtimeOn.value ? undefined : pollingMs(),
		service: streamSource.client,
		timelines: streamSource.timelines,
		onNew: uris => { void receive(uris); },
		onDeleted: remove,
		onUpdated: uri => { void refresh(uri); },
		onState: value => { if (stream === created) publishRealtime(value === 'idle' || !listening.value || !realtimeOn.value ? null : value); },
	});
	stream = created;
}

/** リストを替えたら、読み終わるまで前のリストを聞かず、前のリストの読みかけの新着も捨てる。新しいリストは load のあとで聞く。 */
function retarget(): void {
	realtimeGeneration++;
	resolving.clear();
	deletedWhileResolving.clear();
	refreshing.clear();
	reloadFailed = false;
	queued.value = [];
	skipped.value.clear();
	stream?.setTimelines([]);
	if (streamSource) streamSource = { ...streamSource, timelines: [] };
}

function stopListening(): void {
	realtimeGeneration++;
	stream?.dispose();
	stream = null;
	streamSource = null;
	resolving.clear();
	deletedWhileResolving.clear();
	refreshing.clear();
	publishRealtime(null);
}

function publishRealtime(value: ConcrntRealtimeState | null): void {
	if (value) realtimeStates.set(realtimeOwner, value); else realtimeStates.delete(realtimeOwner);
	const states = [...realtimeStates.values()];
	// 1 段目の CTL の印に出す点は、どれか 1 つでもつなぎ直している・取りに行っているなら出す。
	state.realtime = states.includes('reconnecting') ? 'reconnecting' : states.includes('polling') ? 'polling' : states.includes('live') ? 'live' : 'idle';
}

async function receive(uris: string[]): Promise<void> {
	const generation = realtimeGeneration;
	const known = new Set([...messages.value, ...queued.value].map(message => message.uri));
	const wanted = [...new Set(uris)].filter(uri => !known.has(uri) && !resolving.has(uri) && !skipped.value.has(uri));
	if (!wanted.length) return;
	if (queued.value.length >= MAX_QUEUED && !atTop()) {
		for (const uri of wanted) skipped.value.add(uri);
		return;
	}
	for (const uri of wanted) resolving.add(uri);
	const results: PromiseSettledResult<ConcrntMessage>[] = [];
	for (let index = 0; index < wanted.length; index += RESOLVE_CONCURRENCY) {
		results.push(...await Promise.allSettled(wanted.slice(index, index + RESOLVE_CONCURRENCY).map(uri => runConcrntAction(client => client.getMessage(uri)))));
		if (!alive || generation !== realtimeGeneration) return;
	}
	for (const uri of wanted) resolving.delete(uri);
	const shown = new Set([...messages.value, ...queued.value].map(message => message.uri));
	const fresh = results
		.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
		// 新着の href は TL の項目の鍵で、別の項目が同じ投稿（本当の uri）になることがあるので、同じ回の中でも重ねない。
		.filter(message => !shown.has(message.uri) && !deletedWhileResolving.has(message.uri) && shown.add(message.uri))
		.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
	for (const uri of wanted) deletedWhileResolving.delete(uri);
	if (!fresh.length) return;
	for (const message of fresh) storeConcrntMessage(message);
	if (atTop()) messages.value = [...fresh, ...messages.value];
	else queued.value = [...fresh, ...queued.value];
}

function remove(uri: string): void {
	if (resolving.has(uri)) deletedWhileResolving.add(uri);
	skipped.value.delete(uri);
	messages.value = messages.value.filter(message => message.uri !== uri);
	queued.value = queued.value.filter(message => message.uri !== uri);
}

/** 付いた・外れたリアクションなどを、出している投稿にだけ読み直して映す。読む間に重なった知らせは 1 回にまとめる。 */
async function refresh(uri: string): Promise<void> {
	if (![...messages.value, ...queued.value].some(message => message.uri === uri)) return;
	if (refreshing.has(uri)) { refreshing.set(uri, true); return; }
	const generation = realtimeGeneration;
	try {
		do {
			refreshing.set(uri, false);
			const message = await runConcrntAction(client => client.getMessage(uri));
			if (!alive || generation !== realtimeGeneration) return;
			storeConcrntMessage(message);
			replace(message);
		} while (refreshing.get(uri));
	} catch {
		// 次の知らせでまた読み直す。
	} finally {
		if (generation === realtimeGeneration) refreshing.delete(uri);
	}
}

/** scroll は、帯のボタンで出すとき。false は、上に戻ったときの自動の分。 */
function releaseQueue(scroll = true): void {
	if (!waitingCount.value) return;
	const released = queued.value;
	const known = new Set(released.map(message => message.uri));
	messages.value = [...released, ...messages.value.filter(message => !known.has(message.uri))];
	queued.value = [];
	if (scroll && rootEl.value) scrollToTop(rootEl.value);
	if (skipped.value.size > MAX_SKIPPED_READ) {
		if (!loading.value && (scroll || !reloadFailed)) void load(false, true);
	} else if (skipped.value.size) {
		const uris = [...skipped.value];
		skipped.value.clear();
		void receive(uris);
	}
}

let scrollContainer: HTMLElement | null = null;

function onScrollContainerScroll(): void {
	if (waitingCount.value && atTop()) releaseQueue(false);
}

watch(rootEl, el => {
	if (!el || scrollContainer) return;
	scrollContainer = getScrollContainer(el);
	scrollContainer?.addEventListener('scroll', onScrollContainerScroll, { passive: true });
}, { immediate: true });
watch(listening, syncStream);
watch(realtimeOn, on => {
	if (!stream) { syncStream(); return; }
	stream.setSocket(on, on ? CONCRNT_POLL_INTERVAL_MS : pollingMs());
	// 切ったら点は消す（取りに行くだけなので、つながらない印は出さない）。入れたら socket の状態の知らせを待つ。
	if (!on) publishRealtime(null);
});

watch(() => state.revision, clear);
watch(() => [state.status, state.busy] as const, ([status, connecting]) => { if (status === 'connected' && !connecting) void load(false); });
watch(() => props.active, active => {
	if (!active) {
		request++;
		loading.value = false;
		// 途中まで出した初めのページは捨て、戻ったときに読み直す（続きの位置がまだ分からないので）。
		if (filling.value) { filling.value = false; messages.value = []; }
	} else if (state.status === 'connected' && !messages.value.length && !retargetedInTick) void load(false);
});
watch(concrntPostedRevision, () => { if (props.active && state.status === 'connected') void load(false); });
onMounted(async () => {
	await initializeConcrnt();
	if (alive && state.status === 'connected' && !loading.value) await load(false);
});
onBeforeUnmount(() => {
	alive = false;
	request++;
	stopListening();
	scrollContainer?.removeEventListener('scroll', onScrollContainerScroll);
});

/** Shells call this from their compose button while CTL is shown. */
// 旗鯖fork: 列が自分のリストを持つときは、そのリストを投稿の既定の送り先にする（共有の選びではなく）。
// 旗鯖fork: コミュニティの TL のときは、そのコミュニティを送り先の既定にする（ナビバーの隠れた選びには送らない）。
async function focusComposer(): Promise<void> { await openConcrntPostForm(props.communityUri ? { community: props.communityUri } : props.listUri !== undefined ? { list: props.listUri } : {}); }

defineExpose({ reloadTimeline: () => load(false), refreshFromPull: () => load(false), focusComposer, selectList });
</script>

<style lang="scss" module>
.root {
	container-type: inline-size;
	min-width: 0;
	max-width: 780px;
	margin-inline: auto;
	color: var(--MI_THEME-fg);

	&[data-embedded='true'] { max-width: none; }
}

.toolbar {
	position: sticky;
	top: var(--MI-stickyTop, 0px);
	z-index: 10;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 8px 10px;
}

.listPicker {
	flex: 1;
	min-width: 0;
}

.toolButton {
	position: relative;
	display: grid;
	flex: none;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 86%, transparent);
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--MI_THEME-divider) 70%, transparent);
	backdrop-filter: blur(12px);

	&:hover:not(:disabled) { background: var(--MI_THEME-buttonHoverBg); }
	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.compose {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	box-shadow: none;

	&:hover:not(:disabled) { background: var(--MI_THEME-accentLighten, var(--MI_THEME-accent)); }
}

.toolBadge {
	position: absolute;
	top: -2px;
	right: -2px;
	min-width: 16px;
	height: 16px;
	padding: 0 4px;
	box-sizing: border-box;
	border-radius: 999px;
	background: var(--MI_THEME-warn);
	color: #fff;
	font-size: 10px;
	line-height: 16px;
}

.info {
	margin: 0 10px 10px;
}

.errorRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.errorRefresh {
	display: grid;
	flex: none;
	place-items: center;
	width: 32px;
	height: 32px;
	margin-left: auto;
	border-radius: 50%;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&:disabled { opacity: .5; }
}

/* MkExternalTimeline の新着の帯と同じ形。ツールバーの下に重ね、並びは押し下げない。 */
.newPosts {
	position: sticky;
	top: calc(var(--MI-stickyTop, 0px) + 56px);

	/* ナビバーの 2 段目がリストを受け持つときは、ツールバーが無いので 2 段目（2 段のナビバー）の下から出す。 */
	&[data-under='navbar'] { top: calc(var(--MI-stickyTop, 0px) + 102px + env(safe-area-inset-top, 0px)); }

	/* デッキの列の頭（タブの 1 段）の下から出す。 */
	&[data-under='head'] { top: calc(var(--MI-stickyTop, 0px) + 52px); }
	z-index: 11;
	display: flex;
	justify-content: center;
	height: 0;
	overflow: visible;
}

.newPostsButton {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: fit-content;
	margin-top: 8px;
	padding: 8px 16px;
	border-radius: 32px;
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	padding: 40px 20px;
	text-align: center;
}

.emptyIcon {
	font-size: 40px;
	opacity: .6;
}

.emptyTitle {
	margin: 0;
	font-weight: bold;
}

.emptyText {
	margin: 0 0 8px;
	font-size: .9em;
	opacity: .7;
}

.notes {
	container-type: inline-size;
	display: flex;
	flex-direction: column;
	gap: var(--MI-margin, 12px);
	padding: 0 0 8px;

	> .note {
		border-radius: var(--MI-radius);
		background: var(--MI_THEME-panel);
	}
}

/* 吹き出しの影を残せる（overflow-clip-margin が使える）ブラウザーでだけ省く */
@supports (overflow-clip-margin: 20px) {
	.notes > .skipRender {
		content-visibility: auto;
		overflow-clip-margin: 20px;
		/* 一度描いたカードは、その高さを覚えて使う（読み戻すときに位置がずれない） */
		contain-intrinsic-size: auto 0 auto 150px;
	}
}

/* Hataskey UI の外部TL契約と同じ間隔・境界（MkExternalTimeline 参照）。 */
.notes[data-concrnt-timeline-ui='hataskey'] {
	gap: 0;
	background: transparent;

	> .note {
		box-sizing: border-box;
		min-width: 0;
		max-width: 100%;
		border: none;
		border-radius: 0;
		background: transparent;
	}
}

.notes[data-concrnt-timeline-mode='hataskey-normal'] {
	&[data-concrnt-timeline-glass='on'][data-concrnt-timeline-spacing='moderate'] > .note {
		padding-top: 6px;
		padding-bottom: 4px;
	}

	&[data-concrnt-timeline-spacing='wide'] > .note {
		padding-top: 14px;
		padding-bottom: 10px;
	}
}

.notes[data-concrnt-timeline-mode='hataskey-deck'] {
	/* カードの間は地のまま。帯状の下敷き（panel 背景と区切り線）は敷かない。 */
	> .note {
		margin: 0;
		padding-top: 4px;
		padding-bottom: 4px;
	}

	&[data-concrnt-timeline-spacing='compact'] > .note {
		padding-top: 2px;
		padding-bottom: 2px;
	}

	&[data-concrnt-timeline-spacing='wide'] > .note {
		padding-top: 10px;
		padding-bottom: 8px;
	}
}

:global(html.hataGlassUi) .notes[data-concrnt-timeline-mode='hataskey-normal'][data-concrnt-timeline-spacing='moderate'] > .note {
	padding-top: 6px;
	padding-bottom: 4px;
}

.more {
	display: block;
	width: 100%;
	box-sizing: border-box;
	padding: 16px;
	color: var(--MI_THEME-accent);
}
</style>
