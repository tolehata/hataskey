<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
鐘の通知の一覧（設計 4.3・7.15。モック ui/notifications.js の openBellSheet と、index.html の .nl-* の写し）。
鐘（と浮かぶ通知の「ほか N 件」・左メニューの「通知」）から、右上の島の胴を板にして開く（VChrome の openSheet。閉じるは鐘そのものが ×）。
本物の通知の画面に合わせ、7 つのタブ（カプセルのナビ）・すべて既読・フィルタ（横から滑り込む 2 枚目）・日付の見出しを持つ。
- 一覧は useNotifyFeed の list(tab)（本物の画面と同じ API。読むだけでは既読にしない）。題と本文は浮かぶ札と同じ notifyText、顔は VNotifyFace。
- 開いている間は、届いている通知を本物の側で既読にする（本物の通知の一覧と同じ。鐘の数が 0 に戻る。モックの openBell）。
  行の未読の点は、開いたときのサーバーの本当の既読（既読にする前に useNotifyFeed の readState で読む）と、開いている間に届いたもの。
  Hatask・Hatady・HataFeed は 1 件ごとの既読（isRead）のとおり。標準は 1 件ごとの既読を返す口がないので、未読の数だけ新しい順に
  （すべて・標準のタブで、フィルタが標準の通知を隠していないときだけ。unreadIds）。読めなければ開く前の未読には付けない。
  点は行を押すか「すべて既読」で消えるまで、開き直しても残る（モックの unreadIds）。
- フィルタは本物の hataNotificationView を分け合う（setHataNotificationView）。節は本物と同じ（標準・Hatady・Hatask・HataFeed）、
  種類はモックの NOTIFY_TYPES。標準の種類は includeTypes、ほかの 3 つは節（includeBrands）の入り切り。「すべて」「なし」は本物の選択と同じ。
- タブ・フィルタは開き直しても覚えている（この画面を開いている間。フィルタは本物と同じく端末に保存）。
- 開いている間に届いた通知は一覧に映す（読み直す。浮かべないのは VNotifyIsland）。続けて届いたときは、読み直しと既読を 800ms のあと寄せで 1 度にまとめる。
  ブラウザのタブが裏の間は既読にせず、表に戻ったときに既読にする（見ていない通知を既読にしない）。
- 読み込み中（並びが空のとき）は本物の MkLoading、読めなかったときは一言と「もう一度」のボタンを出す（並びがあるときの読み直しの失敗は、今の並びのまま）。
- 行を押すと、その行の点を消し、板を閉じて pick で通知を渡す（行き先は virtual.vue の onNotifyPick。浮かぶ札と同じ）。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
タブと種類の名前は id から言語ファイル（_hata._uiV.notify.tabNames・typeNames）を引く。日付の見出しは本物の i18n.ts.today・notify.yesterday と Intl（data/notify-labels.ts）。
-->

<template>
<Teleport v-if="toolsEl && chrome?.shownKey.value === KEY" :to="toolsEl">
	<button type="button" :class="c('glass-btn', 'icon-btn', 'small')" :aria-label="T.readAll" :title="T.readAll" @click="onReadAll">
		<i class="ti ti-checks" aria-hidden="true"></i>
	</button>
	<button
		ref="filterBtnEl"
		type="button"
		:class="c('glass-btn', 'icon-btn', 'small', 'ns-filter')"
		:aria-label="T.filter"
		:title="T.filter"
		:aria-pressed="filtered"
		:aria-expanded="filtering"
		@click="showFilter(!filtering)"
	>
		<i class="ti ti-filter" aria-hidden="true"></i>
	</button>
</Teleport>
<Teleport v-if="bodyEl && chrome?.shownKey.value === KEY" :to="bodyEl">
	<div :class="[c('nl'), filtering ? c('filtering') : []]">
		<div :class="c('nl-track')">
			<div :class="c('nl-pane', 'nl-main')" :inert="filtering">
				<div :class="c('nl-tabs')">
					<VCapsuleNav :items="tabItems" :active="tab" :label="T.tabs" @pick="onTab"/>
				</div>
				<div ref="listEl" :class="c('nl-list')">
					<div v-if="loadState === 'loading' && items.length === 0" :class="c('nl-loading')"><MkLoading/></div>
					<div v-else-if="loadState === 'error' && items.length === 0" :class="c('nl-error')">
						<p>{{ T.loadFailed }}</p>
						<button type="button" :class="c('glass-btn')" @click="onRetry">{{ T.retry }}</button>
					</div>
					<p v-else-if="loadState === 'ready' && items.length === 0" :class="c('nl-empty')">{{ emptyText }}</p>
					<template v-for="(g, gi) in groups" :key="gi">
						<h3 :class="c('nl-day')">{{ g.label }}</h3>
						<button v-for="row in g.rows" :key="row.n.id" type="button" :class="[c('nl-row'), row.unread ? c('unread') : []]" @click="onRow(row.n)">
							<VNotifyFace :notification="row.n"/>
							<div :class="c('nf-text')">
								<div :class="c('nl-top')">
									<span :class="c('nf-title')">{{ row.text.title }}</span>
									<time :class="c('nl-time')">{{ row.time }}</time>
								</div>
								<div v-if="row.text.body" :class="c('nf-body')">{{ row.text.body }}</div>
							</div>
							<span v-if="row.unread" :class="c('nl-dot')" :aria-label="T.unread"></span>
						</button>
					</template>
				</div>
			</div>
			<div :class="c('nl-pane', 'nl-filter')" :inert="!filtering">
				<!-- 2 枚目は開くまで描かない（モックの renderFilter） -->
				<template v-if="filterDrawn">
					<div :class="c('nl-fhead')">
						<button ref="backEl" type="button" :class="c('glass-btn', 'icon-btn', 'small')" :aria-label="T.back" :title="T.back" @click="showFilter(false)">
							<i class="ti ti-arrow-left" aria-hidden="true"></i>
						</button>
						<h3>{{ T.filterTitle }}</h3>
					</div>
					<div :class="c('nl-quick')">
						<button type="button" :class="c('glass-btn')" @click="filterAll">{{ T.all }}</button>
						<button type="button" :class="c('glass-btn')" @click="filterNone">{{ T.none }}</button>
					</div>
					<div :class="c('nl-groups')">
						<section v-for="g in typeGroups" :key="g.id" :class="c('nl-group')">
							<h4>{{ g.name }}</h4>
							<label v-for="t in g.types" :key="t.id" :class="c('nl-switch')">
								<span>{{ notifyTypeName(t.id) }}</span>
								<input :class="c('mn-switch')" type="checkbox" role="switch" :data-key="t.id" :checked="typeOn(t)" @change="setType(t, ($event.target as HTMLInputElement).checked)"/>
							</label>
						</section>
					</div>
				</template>
			</div>
		</div>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { hatadyNotificationSubtypes, notificationTypes } from 'cherrypick-js';
import { NOTIFY_TABS, NOTIFY_TYPES, groupByDay } from '../logic/notify-filter.js';
import { notifyText } from '../data/notify-text.js';
import { notifyDayLabels, notifyTabName, notifyTime, notifyTypeName } from '../data/notify-labels.js';
import { unreadIds } from '../data/notify-feed.js';
import { V_CHROME } from '../inject.js';
import VCapsuleNav from './VCapsuleNav.vue';
import VNotifyFace from './VNotifyFace.vue';
import type * as Misskey from 'cherrypick-js';
import type { VNotifyFeed, VNotifyReadState } from '../data/notify-feed.js';
import type { VNotifyText } from '../data/notify-text.js';
import type { HataNotificationCategory, HataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { i18n } from '@/i18n.js';
import { hataNotificationView, setHataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { HATASK_NOTIFICATION_TYPES, NOTIFICATION_FILTER_CATEGORIES } from '@/utility/notification-filter.js';

type Notification = Misskey.entities.Notification;
type NotifyType = typeof NOTIFY_TYPES[number];
type Row = { n: Notification; text: VNotifyText; time: string; unread: boolean };

const props = defineProps<{
	/** virtual.vue で 1 つだけ作った useNotifyFeed（浮かぶ札と分け合う） */
	feed: VNotifyFeed;
}>();

const emit = defineEmits<{
	/** 行を押した（板は閉じてある。行き先は virtual.vue が target から決める） */
	pick: [n: Notification];
}>();

const KEY = 'bell';
/** 通知の一覧の幅（狭い画面では左上の ≡ の右まで） */
const BELL_W = 420;
/** 開いている間に届いた分の読み直しと既読を、まとめて行うまでの間（届くたびに数え直す） */
const ARRIVAL_SETTLE_MS = 800;
/** フィルタの節（本物の「出す通知の種類を選ぶ」の節） */
const TYPE_GROUPS = NOTIFICATION_FILTER_CATEGORIES;

const T = computed(() => i18n.ts._hata._uiV.notify);
const chrome = inject(V_CHROME, null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const toolsEl = computed(() => chrome?.sheetTools.value ?? null);
const bodyEl = computed(() => chrome?.sheetBody.value ?? null);
const listEl = useTemplateRef<HTMLElement>('listEl');
const filterBtnEl = useTemplateRef<HTMLButtonElement>('filterBtnEl');
const backEl = useTemplateRef<HTMLButtonElement>('backEl');


// ── タブと一覧（開き直しても覚えている） ──
/** 選んでいるタブ */
const tab = ref('all');
/** タブの名前は id から言語ファイルを引く（NOTIFY_TABS の label は日本語の直書き） */
const tabItems = computed(() => NOTIFY_TABS.map(t => ({ ...t, label: notifyTabName(t.id) })));
/** 今のタブの通知（新しい順） */
const items = shallowRef<Notification[]>([]);
/** 今のタブの読み込み（読む前・読んでいる間は空の文を出さない。読めなければ一言ともう一度のボタン） */
const loadState = ref<'loading' | 'ready' | 'error'>('loading');
/** 行の未読の点を付ける通知の id */
const dots = shallowRef<ReadonlySet<string>>(new Set());
/** 開いたときに読んだサーバーの既読（読み終えるまで・読めなかった・すべて既読のあとは null）。一覧を読むたびに当てる */
let readState: VNotifyReadState | null = null;
/** サーバーの既読を読んでいる間（既読にするのは読み終えてから。先に既読にすると、ぜんぶ既読で返る） */
let readPending: Promise<void> | null = null;
/** 最後に読み始めた回（遅れて届いた古い一覧で、新しい一覧を戻さない） */
let loadSeq = 0;
let disposed = false;

const groups = computed(() => {
	const unread = dots.value;
	const dated = items.value.map(n => ({ n, at: Date.parse(n.createdAt) }));
	return groupByDay(dated, Date.now(), notifyDayLabels()).map(g => ({
		label: g.label,
		rows: (g.items as typeof dated).map(({ n, at }): Row => ({ n, text: notifyText(n), time: notifyTime(at), unread: unread.has(n.id) })),
	}));
});

const emptyText = computed(() => {
	if (tab.value === 'all') return T.value.empty;
	const label = notifyTabName(tab.value);
	return i18n.tsx._hata._uiV.notify.emptyTab({ label });
});

function addDots(ids: string[]) {
	if (ids.length === 0 || ids.every(id => dots.value.has(id))) return;
	dots.value = new Set([...dots.value, ...ids]);
}

/** 開いたときに未読だった行に点を付ける（サーバーの既読を、今のタブの一覧に当てる） */
function seedDots() {
	if (readState) addDots(unreadIds(items.value, readState, tab.value));
}

/** 今のタブを読み直す。toTop なら頭から（タブを選んだ・フィルタから戻った・開いた）、そうでなければ送りの位置のまま */
async function load(toTop: boolean) {
	const seq = ++loadSeq;
	const t = tab.value;
	const keep = listEl.value?.scrollTop ?? 0;
	if (toTop && listEl.value) listEl.value.scrollTop = 0;
	loadState.value = 'loading';
	let list: Notification[];
	try {
		list = await props.feed.list(t);
	} catch {
		// 読めなければ今の並びのまま（並びが空なら、一言ともう一度のボタンを出す）
		if (!disposed && seq === loadSeq) loadState.value = 'error';
		return;
	}
	if (disposed || seq !== loadSeq) return;
	items.value = list;
	loadState.value = 'ready';
	seedDots();
	await nextTick();
	if (listEl.value) listEl.value.scrollTop = toTop ? 0 : keep;
}

function onTab(id: string) {
	tab.value = id;
	items.value = [];
	void load(true);
}

/** 読めなかった一覧を読み直す（もう一度のボタン） */
function onRetry() {
	void load(true);
}

// ── 既読（開いている間は届いている通知を既読にする。本物の通知の一覧と同じ） ──
/** 既読にしたいと頼まれた回数（送っている間に新しく届いたら、送り終えてからもう一度送る） */
let markWanted = 0;
let marking = false;

async function markShown() {
	markWanted++;
	if (marking) return;
	marking = true;
	try {
		if (readPending) await readPending;
		let sent = 0;
		while (sent < markWanted && !disposed) {
			sent = markWanted;
			await props.feed.markAllRead();
		}
	} catch {
		// 失敗したら既読にしない（次に開いたとき・次に届いたときに取り直す）
	} finally {
		marking = false;
	}
}

/** タブが裏の間に、既読にするのを待たせている（表に戻ったら既読にする） */
let markOnVisible = false;

/** 届いている通知を既読にする。タブが裏の間は、表に戻るまで待つ（見ていない通知を既読にしない） */
function markShownWhenVisible() {
	if (window.document.visibilityState !== 'visible') {
		markOnVisible = true;
		return;
	}
	markOnVisible = false;
	void markShown();
}

function onVisibilityChange() {
	if (window.document.visibilityState !== 'visible' || !markOnVisible) return;
	markOnVisible = false;
	if (shown.value) void markShown();
}

/** すべて既読：点を消し、本物の側も既読にする（モックの stack.markAllRead） */
function onReadAll() {
	dots.value = new Set();
	readState = null;
	props.feed.markAllRead().catch(() => {});
}

/** 行を押した：その行の点を消し、板を閉じて行き先へ */
function onRow(n: Notification) {
	if (dots.value.has(n.id)) {
		const next = new Set(dots.value);
		next.delete(n.id);
		dots.value = next;
	}
	chrome?.closeSheet(false);
	emit('pick', n);
}

// ── フィルタ（横から滑り込む 2 枚目。本物の hataNotificationView を分け合う） ──
const filtering = ref(false);
/** 2 枚目を一度描いたか（開き直すと描き直す。モックの renderFilter） */
const filterDrawn = ref(false);

const typeGroups = computed(() => TYPE_GROUPS.map(id => ({ id, name: T.value.groups[id], types: NOTIFY_TYPES.filter(t => t.group === id) })));

/** 何かを隠しているか（フィルタのボタンを押された形にする。モックの excluded.size > 0） */
const filtered = computed(() => {
	const v = hataNotificationView.value;
	const brands = v.includeBrands;
	const types = v.includeTypes;
	const subtypes = v.includeHatadySubtypes;
	return (brands != null && NOTIFICATION_FILTER_CATEGORIES.some(b => !brands.includes(b)))
		|| (types != null && notificationTypes.some(t => t !== 'hatady' && !types.includes(t)))
		|| (subtypes != null && hatadyNotificationSubtypes.some(s => !subtypes.includes(s)))
		|| !v.includeHataskApp || v.excludeBots;
});

/** 節の名前を本物の分け方の型に（NOTIFY_TYPES の group は本物の節） */
const groupOf = (t: NotifyType) => t.group as HataNotificationCategory;

/** その種類が出ているか。標準の種類は節と種類の両方、ほかの 3 つは節の入り切り */
function typeOn(t: NotifyType): boolean {
	const v = hataNotificationView.value;
	const brandOn = v.includeBrands?.includes(groupOf(t)) ?? true;
	if (groupOf(t) !== 'standard') return brandOn;
	return brandOn && (v.includeTypes?.includes(t.id) ?? true);
}

/**
 * 種類を入り切りする（本物の通知の画面の typeSwitch・categorySwitch と同じ書き方）。
 * モックの 1 つの入り切りで出せるように、入れるときは節も入れ、節（Hatady・Hatask・HataFeed）はその中身もぜんぶ入れる
 */
function setType(t: NotifyType, on: boolean) {
	const v = hataNotificationView.value;
	const group = groupOf(t);
	const patch: Partial<HataNotificationView> = {};
	const brands = v.includeBrands;
	if (on && brands != null && !brands.includes(group)) patch.includeBrands = NOTIFICATION_FILTER_CATEGORIES.filter(b => b === group || brands.includes(b));
	if (group === 'standard') {
		const selected = new Set<string>(v.includeTypes ?? notificationTypes);
		if (on) selected.add(t.id);
		else selected.delete(t.id);
		patch.includeTypes = [...selected];
	} else if (!on) {
		patch.includeBrands = NOTIFICATION_FILTER_CATEGORIES.filter(b => b !== group && (brands?.includes(b) ?? true));
	} else if (group === 'hatady') {
		patch.includeHatadySubtypes = null;
	} else {
		if (group === 'hatask') patch.includeHataskApp = true;
		const add: readonly string[] = group === 'hatask' ? HATASK_NOTIFICATION_TYPES : ['hataFeed'];
		if (v.includeTypes != null) patch.includeTypes = [...new Set([...v.includeTypes, ...add])];
	}
	setHataNotificationView(patch);
}

/** すべて：本物の「すべて選択」と同じ */
function filterAll() {
	setHataNotificationView({ includeBrands: null, includeTypes: null, includeHatadySubtypes: null, includeHataskApp: true, excludeBots: false });
}

/** なし：本物の「選択を解除」と同じ */
function filterNone() {
	setHataNotificationView({ includeBrands: [], includeTypes: [], includeHatadySubtypes: [], includeHataskApp: false });
}

/** フィルタ（2 枚目）を横から滑り込ませる・戻す。戻ったら一覧を読み直す */
function showFilter(on: boolean) {
	filtering.value = on;
	if (on) {
		filterDrawn.value = true;
		void nextTick(() => backEl.value?.focus({ preventScroll: true }));
	} else {
		void load(true);
		void nextTick(() => filterBtnEl.value?.focus({ preventScroll: true }));
	}
}

// ── 開け閉め ──
/** 開いている（か、前の板が縮み終わるのを待っている） */
const isOpen = computed(() => {
	const opener = chrome?.sheetOpener.value ?? null;
	return opener != null && opener === chrome?.bellButton.value;
});
/** 板が開いている（待っている間は入らない） */
const shown = computed(() => chrome?.sheetKey.value === KEY);

function open() {
	const opener = chrome?.bellButton.value;
	if (!chrome || !opener || isOpen.value) return;
	filtering.value = false;
	filterDrawn.value = false;
	markOnVisible = false;
	// 未読があれば、サーバーの既読（点の元）を読んでから既読にする
	readState = null;
	readPending = null;
	if (props.feed.unread.value > 0) {
		const pending: Promise<void> = props.feed.readState().then(state => {
			if (disposed || readPending !== pending) return;
			readState = state;
			// 届いた分の読み直しを待っている間は、読み直した並びに当てる（古い並びに当てると、届いた行の代わりに古い行へ点が付く）
			if (arrivalTimer == null) seedDots();
		}, () => {
			// 読めなければ、開く前の未読には点を付けない
		});
		readPending = pending;
		void markShown();
	}
	chrome.openSheet({
		key: KEY, label: T.value.label, opener, width: BELL_W, fill: true, bare: true,
		// Esc：フィルタを出していれば、先にそこから戻る
		onEscape: () => {
			if (!filtering.value) return false;
			showFilter(false);
			return true;
		},
	});
	void load(true);
}

/** focusBack: 鐘・Esc で閉じたら、鐘にフォーカスを戻す */
function close(focusBack = true) {
	if (isOpen.value) chrome?.closeSheet(focusBack);
}

function toggle() {
	if (isOpen.value) close();
	else open();
}

/** 届いた分の読み直しと既読を待っている時計 */
let arrivalTimer: number | null = null;

/** 届いた分をまとめて一覧に映し、既読にする（閉じていれば何もしない。次に開いたときに読む） */
function flushArrivals() {
	arrivalTimer = null;
	if (disposed || !shown.value) return;
	void load(false);
	markShownWhenVisible();
}

// 開いている間に届いた通知：点を付け、一覧に映し、既読にする（モックの push の refreshBell・openBell）。
// 一覧に映すのと既読は、続けて届いている間は待ち、落ち着いたら 1 度にまとめる（点は届いたその場で付ける）。
// 閉じている間に届いた分は、次に開いたときのサーバーの既読で付ける（ほかの画面で読んだものに付けない）
watch(() => props.feed, (feed, _old, onCleanup) => {
	onCleanup(feed.incoming.on('notification', ({ notification }) => {
		if (!isOpen.value) return;
		addDots([notification.id]);
		if (!shown.value) return;
		if (arrivalTimer != null) window.clearTimeout(arrivalTimer);
		arrivalTimer = window.setTimeout(flushArrivals, ARRIVAL_SETTLE_MS);
	}));
}, { immediate: true });

window.document.addEventListener('visibilitychange', onVisibilityChange);

onBeforeUnmount(() => {
	disposed = true;
	if (arrivalTimer != null) window.clearTimeout(arrivalTimer);
	arrivalTimer = null;
	window.document.removeEventListener('visibilitychange', onVisibilityChange);
});

defineExpose({ open, close, toggle, isOpen });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 頭のボタン（すべて既読・フィルタ）と、フィルタの戻る・すべて・なし（モック index.html 83〜85・99〜102 行。共有の mixin） */
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* 通知の一覧（鐘から島の胴に開く。モック index.html 287〜318 行）。タブはタイムラインと同じカプセルのナビ（VCapsuleNav）、フィルタは横から滑り込む 2 枚目 */
.nl { position: relative; min-height: 0; overflow: hidden; }
.nl-track { position: absolute; inset: 0; display: grid; grid-template-columns: 100% 100%; transition: transform .38s cubic-bezier(.2,.8,.2,1); }
.nl.filtering .nl-track { transform: translateX(-100%); }
.nl-pane { min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.nl-main { grid-template-rows: auto minmax(0, 1fr); }
.nl-tabs { padding: 2px 6px 8px; display: flex; justify-content: center; }
.nl-list { min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; padding: 0 4px 10px; mask-image: linear-gradient(#000 calc(100% - 14px), transparent); }
.nl-list::-webkit-scrollbar { display: none; }
.nl-day { margin: 0; padding: 12px 10px 4px; font-size: 11.5px; font-weight: 600; color: var(--ink-dim); }
.nl-day:first-child { padding-top: 2px; }
.nl-row { position: relative; width: 100%; display: flex; gap: 11px; align-items: flex-start; padding: 9px 26px 9px 8px; border: 0; border-radius: 16px; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.nl-row:hover { background: rgba(255,255,255,.07); }
.nl-row:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
/* 日本語の文を語の途中で折り返さないため（本物の通知の文はモックより長い）。Chrome 119 以降は文節で折り返す */
.nl-row .nf-title { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 13px; line-height: 1.35; word-break: auto-phrase; }
.nl-row .nf-body { margin-top: 2px; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; line-height: 1.4; word-break: auto-phrase; }
.nl-top { display: flex; align-items: baseline; gap: 8px; }
.nl-top .nf-title { flex: 1; min-width: 0; }
.nl-time { flex: none; font-size: 11px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.nl-dot { position: absolute; right: 10px; top: 50%; width: 8px; height: 8px; margin-top: -4px; border-radius: 50%; background: #ffb36b; }
.nl-empty { margin: 28px 16px; text-align: center; font-size: 13px; color: var(--ink-dim); }
/* 読み込み中と、読めなかったとき（一言ともう一度のボタン。空の文と同じ字の大きさ・色） */
.nl-loading { padding: 20px 0; }
.nl-error { margin: 28px 16px; display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; font-size: 13px; color: var(--ink-dim); }
.nl-error p { margin: 0; }
.nl-error .glass-btn { min-width: 96px; font-size: 12.5px; }
.nl-filter { grid-template-rows: auto auto minmax(0, 1fr); padding: 0 4px; }
.nl-fhead { display: flex; align-items: center; gap: 6px; padding: 4px 6px 6px; }
.nl-fhead h3 { margin: 0; font-size: 13.5px; font-weight: 600; }
.nl-quick { display: flex; gap: 8px; justify-content: center; padding: 2px 0 10px; }
.nl-quick .glass-btn { min-width: 84px; font-size: 12.5px; }
.nl-groups { min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; display: grid; gap: 14px; align-content: start; padding: 0 6px 12px; }
.nl-groups::-webkit-scrollbar { display: none; }
.nl-group { display: grid; gap: 6px; }
.nl-group h4 { margin: 0; padding: 0 4px; font-size: 11.5px; font-weight: 600; color: var(--ink-dim); }
.nl-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 46px; padding: 6px 14px; border: 1px solid rgba(255,255,255,.1); border-radius: 18px; font-size: 13px; cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .nl-track { transition: none; } .nl-pane { transition: opacity .2s; } }

/* 行の字（モック 344〜346 行。顔は VNotifyFace） */
.nf-text { min-width: 0; flex: 1; }
.nf-title { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nf-body { font-size: 12px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* 人が書いた文は、今の字のまま（モック 48 行の .nf-text の分） */
.nf-text { font-family: var(--font-content); }

/* フィルタの入り切り（モック 992〜996 行） */
.mn-switch { appearance: none; -webkit-appearance: none; width: 40px; height: 24px; margin: 0; border-radius: 999px; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.2); position: relative; cursor: pointer; transition: background .25s, border-color .25s; flex: none; }
.mn-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #f4efe8; box-shadow: 0 1px 3px rgba(0,0,0,.4); transition: transform .25s cubic-bezier(.2,.8,.2,1); }
.mn-switch:checked { background: rgba(255,170,90,.55); border-color: rgba(255,200,140,.7); }
.mn-switch:checked::after { transform: translateX(16px); }
.mn-switch:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
</style>
