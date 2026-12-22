<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
タイムラインのページ（設計 6.5.3。モック ui/timeline-fake.js と index.html 538〜596 行の写し）。
上のナビは Hataskey UI のカプセル（HyCapsule）と同じ形：選んでいないタブは絵だけ、選んだタブは絵と名前。縦長では表示中の名前だけに幅を取り、横長では一番長い名前に揃える。
選んだタブの下地が滑って移る。入りきらないときはカプセルの中を横に送る。左上は自分のアイコン（押すと自分のプロフィール）。
タブの並び・名前・絵は本物の pages/timeline.vue と同じ（data/timeline-tabs.ts）。リスト・アンテナ・チャンネルは、押すとタブの下にガラスの一覧が開く。
投稿の一覧は本物の MkStreamingNotesTimeline（トレンドは MkTrendingTimeline）を、暗いガラスの外枠（VDarkGlass）の中に 0.8 倍（縦長は 1.6 倍）で描く。
一覧のいちばん上で下へ引くとリロード（スマホは指、PC は中ボタン。logic/pull-refresh.js。本物の中の引っ張ってリロードは止める）。
選んだ基本のタイムラインとトレンドは輪の項目の tl に書く（ringEntry → VPageHost → virtual.vue）。リスト・アンテナ・チャンネルは
輪の tl に書けないので、この端末に階とページの uid ごとに覚え、開くときはそちらを先に使う。
輪が止まっていない間（active でない）は、新しい投稿を描き足さず（updatesPaused。つながりは保ち、届いた投稿は止まったときに並べる）、音も鳴らさない。
-->

<template>
<div :class="c('tl')">
	<div ref="headEl" :class="[...c('tl-head'), ...(me ? c('has-me') : [])]">
		<button
			v-if="me"
			type="button"
			:class="c('tl-me')"
			:title="i18n.ts._hata._uiV.timeline.myProfile"
			:aria-label="i18n.ts._hata._uiV.timeline.myProfile"
			@click="openMyProfile"
		>
			<canvas v-face="{ person: me, image: meImage, size: 96 }"></canvas>
		</button>
		<div ref="capEl" :class="c('tl-cap')" role="group" :aria-label="i18n.ts.timeline" @scroll.passive="markMore">
			<span ref="indEl" :class="c('tl-cap-ind')" aria-hidden="true"></span>
			<button
				v-for="t in tabs"
				:key="t.key ?? `[${t.chooser}]`"
				type="button"
				:class="c('tl-cap-tab')"
				:data-tab="t.key"
				:data-chooser="t.chooser"
				:title="t.label"
				:aria-label="t.label"
				:aria-haspopup="t.chooser ? 'menu' : undefined"
				:aria-expanded="t.chooser ? menu?.chooser === t.chooser : undefined"
				:data-active="String(isOn(t))"
				:aria-pressed="isOn(t)"
				@click="onTabClick(t, $event)"
			>
				<i :class="t.icon" aria-hidden="true"></i>
				<span v-if="isOn(t)" :class="c('tl-cap-label')">{{ litLabel(t) }}</span>
			</button>
			<div ref="measureEl" :class="c('tl-cap-measure')" aria-hidden="true">
				<span v-for="(label, i) in measureLabels" :key="i">{{ label }}</span>
			</div>
		</div>
		<!-- 引っ張ってリロードの案内（カプセルの上に重ねる。カプセルは横に送れるので、中には入れない）。中身と形は引くたびに書く -->
		<div ref="pullEl" :class="c('tl-pull')" role="status" aria-live="polite">
			<i ref="pullIconEl" class="ti ti-arrow-down" aria-hidden="true"></i>
			<span ref="pullTextEl"></span>
		</div>
		<!-- タイムラインの表示（絞り込み 3 つ）。頭の右の端の絵のボタン。押すと本物の小窓（os.popupMenu）をこのボタンに付けて開く（アカウントのメニューと同じなので、× には変えない） -->
		<button type="button" :class="c('glass-btn', 'icon-btn', 'tl-opts')" aria-haspopup="menu" :title="i18n.ts._hata._uiV.timeline.options" :aria-label="i18n.ts._hata._uiV.timeline.options" @click="openOptions">
			<i class="ti ti-adjustments" aria-hidden="true"></i>
		</button>
		<div v-if="menu" ref="menuEl" :class="c('tl-menu')" role="menu" data-swipe-ignore :aria-label="menu.label">
			<button
				v-for="it in menuItems"
				:key="it.key"
				type="button"
				:class="c('tl-menu-item')"
				role="menuitemradio"
				:aria-checked="it.key === tab"
				@click="pickItem(it)"
			>
				<span :class="c('tl-menu-label')">{{ it.label }}</span>
				<i class="ti ti-check" aria-hidden="true"></i>
			</button>
			<!-- 区切りは行があるときだけ（本物の選ぶ一覧と同じ） -->
			<div v-if="menuItems.length > 0" :class="c('tl-menu-sep')" role="separator"></div>
			<button type="button" :class="c('tl-menu-item')" role="menuitem" @click="createNew">
				<i class="ti ti-plus" aria-hidden="true"></i>
				<span :class="c('tl-menu-label')">{{ i18n.ts._hata._uiV.timeline.createNew }}</span>
			</button>
		</div>
	</div>
	<div
		ref="listEl"
		:class="c('tl-list')"
		role="feed"
		@mousedown="onListMouseDown"
		@touchstart.passive="onListTouchStart"
		@click.capture="onListClickCapture"
	>
		<div :class="c('tl-snap')">
			<VDarkGlass page="timeline" :portrait="portrait" flow :class="c('tl-snap-scale')">
				<MkStreamingNotesTimeline
					v-if="notesSource"
					ref="notesEl"
					:key="streamKey"
					:src="notesSource.src"
					:list="notesSource.list"
					:antenna="notesSource.antenna"
					:channel="notesSource.channel"
					:withRenotes="filter.withRenotes"
					:withReplies="filter.withReplies"
					:withSensitive="filter.withSensitive"
					:onlyFiles="filter.onlyFiles"
					:onlyCats="filter.onlyCats"
					:sound="active"
					:updatesPaused="!active || pulling"
				/>
				<MkTrendingTimeline v-else ref="trendingEl"/>
			</VDarkGlass>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { V_ACTIONS } from '../inject.js';
import { PullGesture, pullPrompt, pullVisual } from '../logic/pull-refresh.js';
import { vStorage } from '../data/prefs.js';
import { toPerson } from '../data/presence.js';
import { loadAvatarImage } from '../data/avatar.js';
import {
	CHOOSER_CREATE_PATHS,
	chooserOf,
	fetchChooserItems,
	isRingTimeline,
	loadTimelineChoice,
	openingTab,
	saveTimelineChoice,
	timelineFilter,
	timelineSource,
	timelineTabs,
} from '../data/timeline-tabs.js';
import VDarkGlass from './VDarkGlass.vue';
import { vFace } from './face.js';
import type { TimelineChoice, TimelineChooser, TimelineTab } from '../data/timeline-tabs.js';
import type { VFloor, VRingEntry } from '../world-types.js';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import MkTrendingTimeline from '@/components/MkTrendingTimeline.vue';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { store } from '@/store.js';
import { deepMerge } from '@/utility/merge.js';
import { i18n } from '@/i18n.js';
import { createNavbarPullRefresh, navbarPullRefreshKey } from '@/utility/navbar-pull-refresh.js';

const props = defineProps<{
	/** 輪の項目の uid */
	uid: string;
	/** 輪の階（選んだリストなどは階とページごとに覚える） */
	floor: VFloor;
	/** 輪の項目の tl（基本の 6 つかトレンド） */
	tl?: string;
	portrait: boolean;
	/** 輪がこの板で止まっている */
	active: boolean;
}>();
const emit = defineEmits<{
	/** 輪の項目を書き換える（基本のタイムラインかトレンドを選んだ） */
	ringEntry: [patch: Partial<VRingEntry>];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const actions = inject(V_ACTIONS, null);

const headEl = useTemplateRef<HTMLElement>('headEl');
const capEl = useTemplateRef<HTMLElement>('capEl');
const indEl = useTemplateRef<HTMLElement>('indEl');
const measureEl = useTemplateRef<HTMLElement>('measureEl');
const pullEl = useTemplateRef<HTMLElement>('pullEl');
const pullIconEl = useTemplateRef<HTMLElement>('pullIconEl');
const pullTextEl = useTemplateRef<HTMLElement>('pullTextEl');
const menuEl = useTemplateRef<HTMLElement>('menuEl');
const listEl = useTemplateRef<HTMLElement>('listEl');
const notesEl = useTemplateRef<InstanceType<typeof MkStreamingNotesTimeline>>('notesEl');
const trendingEl = useTemplateRef<InstanceType<typeof MkTrendingTimeline>>('trendingEl');

// 中の本物のタイムラインの引っ張ってリロード（MkPullToRefresh）は止める。引くのはこのページの一覧（.tl-list）だけ
const innerPull = createNavbarPullRefresh(computed(() => false), computed(() => false));
provide(navbarPullRefreshKey, innerPull);

const calmMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── タブ ──
const tabs = computed(() => timelineTabs());

/** 開くときのタブ（覚えたリストなど → 輪の tl）と、リストなどの名前 */
function opening() {
	const choice = loadTimelineChoice(vStorage, props.floor, props.uid);
	return { key: openingTab(choice, props.tl, tabs.value), label: choice?.label ?? '' };
}

const first = opening();
/** 選んでいるタブ（基本・トレンド・list:id・antenna:id・channel:id） */
const tab = ref(first.key);
/** 選んだリスト・アンテナ・チャンネルの名前（灯った選ぶ一覧のタブの名前になる） */
const choiceLabel = ref(first.label);

/** 灯っている選ぶ一覧のタブ */
const litChooser = computed(() => chooserOf(tab.value, tabs.value));
const isOn = (t: TimelineTab) => (t.key != null ? t.key === tab.value : t.chooser === litChooser.value);
const litLabel = (t: TimelineTab) => (t.key != null ? t.label : choiceLabel.value || t.label);

/** 本物のタイムラインに渡す値（トレンドは null） */
const notesSource = computed(() => {
	const s = timelineSource(tab.value);
	return s.kind === 'notes' ? s : null;
});
const filter = computed(() => timelineFilter(tab.value));
// 本物の pages/timeline.vue と同じく、種類や絞り込みが変わったら作り直す
const streamKey = computed(() => {
	const f = filter.value;
	return `${tab.value}:${f.withRenotes}:${f.withReplies}:${f.onlyFiles}:${f.onlyCats}:${f.withSensitive}`;
});

/** タブを選ぶ（押したとき）。基本とトレンドは輪の tl に書き、リストなどは端末に覚える */
function choose(key: string, label: string) {
	if (key === tab.value) return;
	resetPull();
	tab.value = key;
	if (isRingTimeline(key)) {
		saveTimelineChoice(vStorage, props.floor, props.uid, null);
		choiceLabel.value = '';
		emit('ringEntry', { tl: key });
	} else {
		saveTimelineChoice(vStorage, props.floor, props.uid, { key, label });
		choiceLabel.value = label;
	}
}

function onTabClick(t: TimelineTab, ev: MouseEvent) {
	if (t.key != null) {
		closeMenu(false);
		choose(t.key, t.label);
	} else {
		void toggleMenu(t.chooser, ev.currentTarget as HTMLElement, t.label);
	}
}

// 輪の tl・階が外から変わった（同じページの部品が別の階の輪でも使われる）
watch(() => [props.floor, props.tl] as const, () => {
	const o = opening();
	choiceLabel.value = o.label;
	if (o.key === tab.value) return;
	closeMenu(false);
	resetPull();
	tab.value = o.key;
});

// ── 選ぶ一覧（リスト・アンテナ・チャンネル）。タブの下にガラスの一覧を出す ──
/** 読めた一覧の中身（本物の一覧。名前の欄の幅にも入れる） */
const chooserItems = shallowRef<Partial<Record<TimelineChooser, TimelineChoice[]>>>({});
/** 開いている一覧 */
const menu = shallowRef<{ chooser: TimelineChooser; label: string } | null>(null);
const menuItems = computed(() => (menu.value ? chooserItems.value[menu.value.chooser] ?? [] : []));
let menuTab: HTMLElement | null = null;
/** 開く途中に閉じた・開き直したときに、前の開き方をやめる印 */
let menuSeq = 0;

async function loadItems(chooser: TimelineChooser): Promise<TimelineChoice[]> {
	try {
		const items = await fetchChooserItems(chooser);
		chooserItems.value = { ...chooserItems.value, [chooser]: items };
		return items;
	} catch {
		return chooserItems.value[chooser] ?? [];
	}
}

function closeMenu(focusTab = true) {
	menuSeq++;
	if (!menu.value) return;
	menu.value = null;
	window.document.removeEventListener('pointerdown', onOutside, true);
	window.document.removeEventListener('keydown', onMenuKey, true);
	const b = menuTab;
	menuTab = null;
	if (focusTab) b?.focus({ preventScroll: true });
}

function onOutside(ev: PointerEvent) {
	const t = ev.target as Node | null;
	if (t && (menuEl.value?.contains(t) || menuTab?.contains(t))) return;
	closeMenu(false);
}

function onMenuKey(ev: KeyboardEvent) {
	if (ev.key === 'Escape') {
		// 窓の Esc（esc.ts）には渡さない
		ev.stopPropagation();
		ev.preventDefault();
		closeMenu();
		return;
	}
	if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
	const items = [...(menuEl.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
	if (items.length === 0) return;
	const at = items.indexOf(window.document.activeElement as HTMLElement);
	items[(at + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
	ev.preventDefault();
}

async function toggleMenu(chooser: TimelineChooser, b: HTMLElement, label: string) {
	if (menu.value?.chooser === chooser) {
		closeMenu();
		return;
	}
	closeMenu(false);
	const seq = ++menuSeq;
	// 読めていればすぐ開き、裏で読み直す（本物も押すたびに cache.ts から読む）
	if (chooserItems.value[chooser]) void loadItems(chooser);
	else await loadItems(chooser);
	if (seq !== menuSeq || !props.active) return;
	menu.value = { chooser, label };
	menuTab = b;
	await nextTick();
	const head = headEl.value;
	const cap = capEl.value;
	const m = menuEl.value;
	if (seq !== menuSeq || !head || !cap || !m) return;
	// 置き場所：タブの真下。ページは 3D に傾いているので、getBoundingClientRect ではなく offset* で測る
	const left = cap.offsetLeft + b.offsetLeft - cap.scrollLeft + b.offsetWidth / 2 - m.offsetWidth / 2;
	m.style.left = `${Math.max(0, Math.min(head.clientWidth - m.offsetWidth, left))}px`;
	m.style.top = `${cap.offsetTop + cap.offsetHeight + 6}px`;
	window.document.addEventListener('pointerdown', onOutside, true);
	window.document.addEventListener('keydown', onMenuKey, true);
	(m.querySelector<HTMLElement>('[aria-checked="true"]') ?? m.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus({ preventScroll: true });
}

function pickItem(it: TimelineChoice) {
	closeMenu();
	choose(it.key, it.label);
}

/** 「新しく作る」：本物の画面（/my/lists・/my/antennas・/channels） */
function createNew() {
	const chooser = menu.value?.chooser;
	closeMenu();
	if (chooser) actions?.openRoute(CHOOSER_CREATE_PATHS[chooser]);
}

// ── 左上の自分のアイコン（モックの avatar(96)。描くのは face.ts の v-face） ──
const me = $i ? toPerson($i, false) : null;
const meImage = shallowRef<HTMLImageElement | null>(null);
let disposed = false;

/** 絞り込みを本物の端末の設定（store の tl.filter）へ書く（UI S の saveTlFilter と同じ。タイムラインは filter の変化で読み直す） */
function saveFilter(key: 'withRenotes' | 'withSensitive' | 'onlyFiles', value: boolean) {
	void store.set('tl', deepMerge({ filter: { [key]: value } }, store.s.tl));
}

const filterSwitch = (key: 'withRenotes' | 'withSensitive' | 'onlyFiles') => computed<boolean>({
	get: () => store.r.tl.value.filter[key],
	set: v => saveFilter(key, v),
});
const withRenotes = filterSwitch('withRenotes');
const withSensitive = filterSwitch('withSensitive');
const onlyFiles = filterSwitch('onlyFiles');

/** タイムラインの表示：UI S の openTlOptions のうち、絞り込みの 3 つだけ（固定の投稿フォームは UI V にない。サイドメニューの並びは別の話） */
function openOptions(ev: MouseEvent) {
	void os.popupMenu([
		{ type: 'switch', icon: 'ti ti-repeat', text: i18n.ts.showRenotes, ref: withRenotes },
		{ type: 'switch', icon: 'ti ti-eye-exclamation', text: i18n.ts.withSensitive, ref: withSensitive },
		{ type: 'switch', icon: 'ti ti-photo', text: i18n.ts.fileAttachedOnly, ref: onlyFiles },
	], ev.currentTarget ?? ev.target);
}

function openMyProfile() {
	if ($i) actions?.openRoute(`/@${$i.username}`);
}

// ── カプセルの名前の欄・下地・端のぼかし（VCapsuleNav と同じ） ──
/** 横長のときだけ全候補を採寸する。縦長では表示中の名前の自然な幅を使う。 */
const measureLabels = computed(() => props.portrait ? [] : [...new Set([
	...tabs.value.map(t => t.label),
	...Object.values(chooserItems.value).flatMap(items => items.map(it => it.label)),
	...(choiceLabel.value ? [choiceLabel.value] : []),
])]);

const overflows = () => {
	const cap = capEl.value;
	return !!cap && cap.scrollWidth > cap.clientWidth + 1;
};

function markMore() {
	const cap = capEl.value;
	if (!cap) return;
	const more = (overflows() && cap.scrollLeft > 1 ? 'l' : '') + (overflows() && cap.scrollLeft < cap.scrollWidth - cap.clientWidth - 1 ? 'r' : '');
	if (more) cap.dataset.more = more;
	else delete cap.dataset.more;
}

let animateTimer = 0;

function placeIndicator() {
	const cap = capEl.value;
	const ind = indEl.value;
	if (!cap || !ind) return;
	const b = cap.querySelector<HTMLElement>('[data-active="true"]');
	if (!b || !b.offsetWidth) return;
	ind.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
	ind.style.width = `${b.offsetWidth}px`;
	ind.style.height = `${b.offsetHeight}px`;
	// 最初に置くときは滑らせない（置いたあとから動かす。隠れた画面でも進むように rAF ではなく setTimeout）
	if (!ind.dataset.animate && !animateTimer) animateTimer = window.setTimeout(() => { ind.dataset.animate = 'true'; animateTimer = 0; }, 0);
	// 選んだタブが帯の外にあれば、帯の中だけを送って見せる（scrollIntoView は外の枠まで動かすので使わない）
	if (!overflows()) return;
	// 狭い帯では左右の余白を残り幅の半分までにして、両隣のタブを押せるようにする。
	const pad = Math.min(b.offsetWidth * 0.6, Math.max(0, (cap.clientWidth - b.offsetWidth) / 2));
	const l = b.offsetLeft - pad;
	const r = b.offsetLeft + b.offsetWidth + pad;
	const to = l < cap.scrollLeft ? l : r > cap.scrollLeft + cap.clientWidth ? r - cap.clientWidth : null;
	if (to == null) return;
	const calm = !ind.dataset.animate || calmMotion();
	cap.scrollTo({ left: Math.max(0, to), behavior: calm ? 'auto' : 'smooth' });
}

/** 名前の欄の幅を一番長い名前に揃え、下地と端のぼかしを置き直す */
function refit() {
	const cap = capEl.value;
	const measure = measureEl.value;
	if (!cap || !measure) return;
	const w = Math.ceil(Math.max(0, ...[...measure.children].map(s => (s as HTMLElement).offsetWidth)));
	if (w > 0) cap.style.setProperty('--tl-label-w', `${w}px`);
	else cap.style.removeProperty('--tl-label-w');
	// タブの帯が板に入りきらないときは、帯の上の横なぞりを帯の送りに使う（ページ送りにしない）
	cap.toggleAttribute('data-swipe-ignore', overflows());
	placeIndicator();
	markMore();
}

// マウスのホイール（縦）でも、帯を横に送る
function onWheel(ev: WheelEvent) {
	const cap = capEl.value;
	if (!cap || !overflows() || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
	ev.preventDefault();
	cap.scrollLeft += ev.deltaY;
}

watch([tab, tabs, measureLabels, choiceLabel], () => { void nextTick(refit); });

// ── 引っ張ってリロード（本物の Hataskey UI のタイムラインと同じ。logic/pull-refresh.js） ──
// 一覧のいちばん上で下へ引く：スマホは指、PC は中ボタンで引く。高さは画面の px で決め、板の縮み（--gp-k）で割る
const pull = new PullGesture({ motion: !calmMotion() });
/** 引きの今（pull-refresh.js の PullGesture の state） */
type PullState = { phase: 'idle' | 'pulling' | 'ready' | 'returning' | 'refreshing'; height: number; distance: number };
/** 引いている間（新しい投稿を描き足さない） */
const pulling = ref(false);
/** 引きはじめに測ったカプセル */
let pullBase: { h: number; k: number } | null = null;
let pullFrame = 0;
let pullLast = 0;
let pullPhase: string | null = null;
let suppressClickUntil = 0;

const pullTextOf = (phase: string) => (phase === 'refreshing'
	? i18n.ts._hata._uiV.timeline.refreshing
	: phase === 'ready' ? i18n.ts._hata._uiV.timeline.releaseToRefresh : i18n.ts._hata._uiV.timeline.pullToRefresh);

function paintPull() {
	const { phase, height } = pull.state as PullState;
	pulling.value = phase !== 'idle';
	const head = headEl.value;
	const cap = capEl.value;
	const box = pullEl.value;
	const list = listEl.value;
	if (!head || !cap || !box || !list) return;
	if (phase === 'idle') {
		if (!pullBase) return;
		pullBase = null;
		pullPhase = null;
		delete head.dataset.pull;
		cap.style.height = '';
		list.style.overscrollBehaviorY = '';
		if (pullTextEl.value) pullTextEl.value.textContent = '';
		return;
	}
	if (!pullBase) {
		const k = parseFloat(getComputedStyle(cap).getPropertyValue('--gp-k')) || 1;
		pullBase = { h: cap.offsetHeight, k };
		// 案内はカプセルと同じ所に重ねる
		box.style.left = `${cap.offsetLeft}px`;
		box.style.top = `${cap.offsetTop}px`;
		box.style.width = `${cap.offsetWidth}px`;
		head.style.setProperty('--tl-pull-r', `${pullBase.h / 2}px`);
	}
	head.dataset.pull = phase;
	const v = pullVisual(height);
	const h = `${pullBase.h + height / pullBase.k}px`;
	cap.style.height = h;
	box.style.height = h;
	head.style.setProperty('--tl-pull-nav', v.navOpacity.toFixed(3));
	head.style.setProperty('--tl-pull-prompt', v.promptOpacity.toFixed(3));
	head.style.setProperty('--tl-pull-shift', `${(v.shift / pullBase.k).toFixed(2)}px`);
	head.style.setProperty('--tl-pull-turn', `${v.turn.toFixed(1)}deg`);
	if (phase !== pullPhase) {
		pullPhase = phase;
		if (pullTextEl.value) pullTextEl.value.textContent = pullTextOf(phase);
		if (pullIconEl.value) pullIconEl.value.className = `ti ti-${pullPrompt(phase).icon}`;
	}
}

/** 離したあとの戻りを、終わるまで毎コマ進める */
function runPull() {
	if (pullFrame) return;
	pullLast = performance.now();
	const step = (now: number) => {
		pull.tick(now - pullLast);
		pullLast = now;
		paintPull();
		pullFrame = pull.active && !pull.holding ? window.requestAnimationFrame(step) : 0;
	};
	pullFrame = window.requestAnimationFrame(step);
}

function resetPull() {
	detachPull();
	window.cancelAnimationFrame(pullFrame);
	pullFrame = 0;
	pull.reset();
	paintPull();
}

function detachPull() {
	window.removeEventListener('mousemove', onPullMouseMove);
	window.removeEventListener('mouseup', onPullRelease);
	window.removeEventListener('touchmove', onPullTouchMove);
	window.removeEventListener('touchend', onPullRelease);
	window.removeEventListener('touchcancel', onPullCancel);
}

/** 本物のタイムラインを読み直す */
function refresh(): Promise<unknown> {
	if (notesSource.value) return Promise.resolve(notesEl.value?.reloadTimeline());
	return Promise.resolve(trendingEl.value?.reload());
}

function startPull(ev: Event, x: number, y: number) {
	// 止まっていない板・選ぶ一覧が開いているとき・ボタンやリンクや入力欄の上からは始めない
	if (!props.active || menu.value) return false;
	const at = ev.composedPath().at(0) ?? ev.target;
	if (at instanceof Element && at.closest('button, a, input, textarea, select, [contenteditable="true"]')) return false;
	return pull.begin({ x, y, scrollTop: listEl.value?.scrollTop ?? 0 });
}

function movePull(ev: Event, x: number, y: number) {
	const owned = pull.move({ x, y, scrollTop: listEl.value?.scrollTop ?? 0 });
	if (owned) {
		if (ev.cancelable) ev.preventDefault();
		if (listEl.value) listEl.value.style.overscrollBehaviorY = 'none';
	}
	if (!pull.holding) {
		detachPull();
		runPull();
	}
	paintPull();
}

function finishPull(cancelled: boolean) {
	if (!pull.holding) return;
	const wasPulling = pull.active;
	const doRefresh = pull.release({ cancelled });
	detachPull();
	// 引いて離した直後の click（投稿を開く）は捨てる
	if (wasPulling) suppressClickUntil = performance.now() + 350;
	if (doRefresh) {
		// 読み直しの失敗は本物のタイムラインが知らせる。ここでは案内を戻すだけ
		refresh().catch(() => {}).finally(() => {
			pull.fetched();
			paintPull();
		});
	}
	paintPull();
	runPull();
}

function onPullMouseMove(ev: MouseEvent) { movePull(ev, ev.screenX, ev.screenY); }

function onPullTouchMove(ev: TouchEvent) {
	if (ev.touches.length !== 1) {
		onPullCancel();
		return;
	}
	movePull(ev, ev.touches[0].screenX, ev.touches[0].screenY);
}

function onPullRelease() { finishPull(false); }

function onPullCancel() { finishPull(true); }

function onListMouseDown(ev: MouseEvent) {
	if (ev.button !== 1 || !startPull(ev, ev.screenX, ev.screenY)) return;
	// 中ボタンの自動スクロールを出さない
	ev.preventDefault();
	window.addEventListener('mousemove', onPullMouseMove);
	window.addEventListener('mouseup', onPullRelease);
}

function onListTouchStart(ev: TouchEvent) {
	if (ev.touches.length !== 1) {
		onPullCancel();
		return;
	}
	if (!startPull(ev, ev.touches[0].screenX, ev.touches[0].screenY)) return;
	window.addEventListener('touchmove', onPullTouchMove, { passive: false });
	window.addEventListener('touchend', onPullRelease);
	window.addEventListener('touchcancel', onPullCancel);
}

function onListClickCapture(ev: MouseEvent) {
	if (performance.now() < suppressClickUntil) {
		ev.preventDefault();
		ev.stopPropagation();
	}
}

function onWindowResize() {
	if (pull.active || pull.holding) resetPull();
}

function onWindowKey(ev: KeyboardEvent) {
	// 引いている途中の Esc は引きをやめるだけ（窓の Esc（esc.ts）には渡さない）
	if (ev.key === 'Escape' && !ev.isComposing && pull.holding && pull.active) {
		ev.preventDefault();
		resetPull();
	}
}

// ── 止まっている間だけ動かす ──
let prefetched = false;
watch(() => props.active, on => {
	if (on) {
		// 選ぶ一覧の中身を先に読む（名前の欄の幅に入れ、押したらすぐ開く）
		if (prefetched) return;
		prefetched = true;
		for (const t of tabs.value) if (t.chooser) void loadItems(t.chooser);
		return;
	}
	closeMenu(false);
	resetPull();
}, { immediate: true });

let observer: ResizeObserver | null = null;
onMounted(() => {
	capEl.value?.addEventListener('wheel', onWheel, { passive: false });
	if (typeof ResizeObserver !== 'undefined' && capEl.value && measureEl.value) {
		observer = new ResizeObserver(() => refit());
		observer.observe(capEl.value);
		observer.observe(measureEl.value);
	}
	window.addEventListener('blur', onPullCancel);
	window.addEventListener('resize', onWindowResize);
	window.addEventListener('keydown', onWindowKey, true);
	refit();
	if (me) {
		loadAvatarImage(me).then(image => {
			if (!disposed && image) meImage.value = image;
		}).catch(() => {});
	}
});
onBeforeUnmount(() => {
	disposed = true;
	closeMenu(false);
	resetPull();
	capEl.value?.removeEventListener('wheel', onWheel);
	observer?.disconnect();
	window.clearTimeout(animateTimer);
	window.removeEventListener('blur', onPullCancel);
	window.removeEventListener('resize', onWindowResize);
	window.removeEventListener('keydown', onWindowKey, true);
	innerPull.dispose();
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;
@use './v-tl-cap' as cap;

/* タイムライン（モック index.html 538〜596 行）。カプセル（.tl-cap…）は通知の一覧のタブと共有（chrome/_v-tl-cap.scss） */
.tl { display: flex; flex-direction: column; min-height: 0; height: 100%; gap: 18px; }
/* 上のナビ：Hataskey UI のカプセル（HyCapsule）と同じ形。大きさは HyCapsule の px を 14px に対する比にして、
   ページの文字の大きさに合わせる。ページは 3D の中で縮んで見えるので、板の 1px の見え方（--gp-k）から下限を決め、
   タブが画面の上で 44px を下回らないようにする */
.tl-head { position: relative; z-index: 2; flex: none; display: flex; justify-content: center; padding: .1em 0 .55em; }
@include cap.nav;
/* 両隣にアイコンと間隔（各 40 + 4）を確保する。特に狭いときも選択中のタブに半分は使える。 */
.tl-cap:has(> button:nth-of-type(3)) .tl-cap-tab[data-active="true"] { max-inline-size: max(50%, calc(100% - 88em / 14)); }
.tl-cap-label { min-inline-size: 0; max-inline-size: 6em; overflow: hidden; text-overflow: ellipsis; }
/* 採寸用の名前が並んだ分だけ、最後のタブの先までスクロールできてしまうのを防ぐ。 */
.tl-cap-measure { max-inline-size: 100%; }
/* 左上の自分のアイコン（押すと自分のプロフィール）。カプセルと同じ高さ・同じガラスの丸。カプセルは、場所があれば板の真ん中に置き、
   狭いときはアイコンの右に寄って横に送る */
.tl-head.has-me { display: grid; grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: start; column-gap: .5em; }
.tl-head.has-me .tl-cap { grid-column: 2; }
.tl-me { justify-self: start; flex: none; box-sizing: border-box; width: calc(46em / 14 + 2px); height: calc(46em / 14 + 2px); padding: calc(4em / 14); font-size: max(.6em, calc(11px / var(--gp-k, 1))); border: 1px solid rgba(255,255,255,.18); border-radius: 50%; background: rgba(255,255,255,.07); cursor: pointer; transition: background .2s ease, border-color .2s ease; }
.tl-me canvas { display: block; width: 100%; height: 100%; border-radius: 50%; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }
/* 頭の右の端：タイムラインの表示（絞り込み）。自分のアイコンと同じ高さの丸いガラスのボタン。自分のアイコンがないときも、同じ 3 列の頭にする */
.tl-head:not(.has-me) { display: grid; grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: start; column-gap: .5em; }
.tl-head:not(.has-me) .tl-cap { grid-column: 2; }
.tl-opts { grid-column: 3; grid-row: 1; justify-self: end; flex: none; box-sizing: border-box; width: calc(46em / 14 + 2px); height: calc(46em / 14 + 2px); padding: 0; font-size: max(.6em, calc(11px / var(--gp-k, 1))); border-radius: 50%; }
.tl-opts :global(.ti) { font-size: calc(18em / 14); }
.tl-me:hover { background: rgba(255,255,255,.14); border-color: rgba(255,255,255,.28); }
.tl-me:focus-visible { outline: 3px solid var(--edge); outline-offset: 2px; }
/* 引っ張ってリロード（本物の Hataskey UI のタイムラインと同じ）：カプセルが縦に伸び、タブは薄れて少し上へ逃げ、
   代わりに案内（引っ張ってリロード・離してリロード・リロード中）が出る。伸びた形は、元の丸みのままの角丸 */
.tl-head[data-pull] .tl-cap { align-items: flex-start; border-radius: var(--tl-pull-r, 999px); }
.tl-head[data-pull] .tl-cap > .tl-cap-tab, .tl-head[data-pull] .tl-cap > .tl-cap-ind { opacity: var(--tl-pull-nav, 1); }
.tl-head[data-pull] .tl-cap > .tl-cap-tab { transform: translateY(var(--tl-pull-shift, 0px)); }
.tl-pull { position: absolute; z-index: 1; display: none; align-items: center; justify-content: center; gap: .7em; box-sizing: border-box; font-size: calc(13px / var(--gp-k, 1)); font-weight: 700; color: var(--ink); opacity: var(--tl-pull-prompt, 0); pointer-events: none; }
.tl-head[data-pull] .tl-pull { display: flex; }
.tl-pull :global(.ti) { font-size: 1.45em; line-height: 1; transform: rotate(var(--tl-pull-turn, 0deg)); }
.tl-head[data-pull="refreshing"] .tl-pull :global(.ti) { animation: tl-pull-spin .9s linear infinite; }
@keyframes tl-pull-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .tl-head[data-pull="refreshing"] .tl-pull :global(.ti) { animation: none; } }
/* リスト・アンテナ・チャンネルの選ぶ一覧（タブの真下に出るガラスの一覧）。大きさはカプセルと同じ文字の大きさから */
.tl-menu { position: absolute; z-index: 3; display: grid; min-width: calc(200em / 14); padding: calc(6em / 14); font-size: max(.8em, calc(14px / var(--gp-k, 1))); border-radius: calc(18em / 14); background: linear-gradient(160deg, rgba(255,255,255,.16), rgba(255,255,255,.06) 42%, rgba(255,214,170,.06)), rgba(16,20,30,.84); border: 1px solid rgba(255,255,255,.18); box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 12px 32px rgba(0,0,0,.35); color: var(--ink); animation: rise .2s ease; }
@include g.keyframes-rise;
.tl-menu-item { display: flex; align-items: center; gap: calc(10em / 14); min-height: calc(44em / 14); padding: 0 calc(12em / 14); font: inherit; color: var(--ink); background: none; border: 0; border-radius: calc(12em / 14); text-align: left; cursor: pointer; }
.tl-menu-item:hover, .tl-menu-item:focus-visible { background: rgba(255,255,255,.1); outline: none; }
.tl-menu-item:focus-visible { box-shadow: inset 0 0 0 2px var(--edge); }
.tl-menu-item :global(.ti) { font-size: calc(18em / 14); color: var(--ink-dim); }
.tl-menu-label { flex: 1; white-space: nowrap; }
.tl-menu-item[role="menuitemradio"] :global(.ti-check) { visibility: hidden; color: var(--edge); }
.tl-menu-item[aria-checked="true"] { color: var(--edge); font-weight: 700; }
.tl-menu-item[aria-checked="true"] :global(.ti-check) { visibility: visible; }
.tl-menu-sep { height: 1px; margin: calc(4em / 14) calc(8em / 14); background: rgba(255,255,255,.14); }
@media (prefers-reduced-motion: reduce) { .tl-menu { animation: none; } }
.tl-list { flex: 1; min-height: 0; overflow: auto; display: grid; align-content: start; gap: 4px; touch-action: pan-y; overscroll-behavior: contain; scrollbar-width: none; mask-image: linear-gradient(transparent, #000 24px, #000 calc(100% - 40px), transparent); padding: 12px 4px 40px; }
.tl-list::-webkit-scrollbar { display: none; }
/* 投稿の一覧は、本物のタイムラインを暗いガラスの外枠（VDarkGlass の flow）で包んだもの。並び・字・色は本物の CSS とガラスの層が決める */
.tl-snap { display: block; min-width: 0; }
</style>
