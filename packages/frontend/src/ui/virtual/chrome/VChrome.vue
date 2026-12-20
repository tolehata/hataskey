<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
景色の上のまわりの層（#v-chrome）と、そこに常に出す殻（設計 6.4。モック ui/chrome.js 全部と、ui/notifications.js の右上の島の殻の写し）。
- 右上：ボタンの並び（焚き火へ戻る・砂時計・お知らせ・鐘・音・⋯）と、その後ろから垂れ下がるガラスの島（形と動きは logic/notify-island.js）。
  島の胴は、浮かぶ通知（Task 20 が #float の口に描き、数だけを setFloats で渡す）・操作の知らせ（say）・板（openSheet）になる。
- 左上：1 本のカプセル（≡｜階の札｜人の所）。人の所は Task 18 が #people の口に、左上の島の絵は #left の口に描く。
- 3 秒ほど操作がないと、まわりが 600ms で薄れる（logic/idle-fade.js。#v-chrome に idle）。
- ほかの部品（ページの点・なぞりの案内など）は既定の口に置く（モックの #chrome の子と同じ並び）。
- 右下の ＋（記録する。モック main.js 1350〜1352・1835 行）：口の中身のあとに置く。焚き火のページ（景色のコマの onFire が 0.5 より上）では
  on-fire で隠す（入力バーで書けるので）。押すと post を知らせる（Task 30 が追加メニューに替えるまでは、投稿欄を開く）。ログインしているときだけ。
後の課題は V_CHROME（inject.ts の VChromeApi）を受け取って、板を開け閉めし、中身を Teleport で sheetBody へ描く。
操作の知らせは、口の外の部品（人・カードの層など）からも出せるよう、V_ACTIONS の toast に入れる（島に出せなければ toast を出す）。
DOM・class 名・aria・CSS の値と時間はモックのまま。Vue は形だけを描き、名前・押した状態・出し入れ・大きさはモックと同じく
DOM に直接書く（並びの class と、開いたボタンの × は、ほかの部品も素の名前で触るので。束ねた値は変わらないので Vue は描き直さない）。
要素には CSS モジュールの class と、モックの素の class 名の両方を付ける（素の名前は、部品をまたぐ規則と問い合わせだけが使う）。
-->

<template>
<div id="v-chrome" ref="rootEl" :class="$style.chrome">
	<!-- 右上の島。並びの後ろに置く（先に入れて、ボタンが上に描かれるように） -->
	<div ref="islandEl" :class="c('notify-island')">
		<div ref="glassEl" :class="c('ni-glass')">
			<div ref="floatEl" :class="c('notify-float')" aria-live="polite">
				<slot name="float"></slot>
			</div>
			<div ref="sayEl" :class="c('ni-say')" role="status" aria-live="polite"></div>
			<div ref="sheetEl" :class="c('ni-sheet')" hidden inert data-swipe-ignore @keydown="onSheetKeydown">
				<div :class="c('ns-head')">
					<h2 ref="sheetTitleEl">{{ shownTitle }}</h2>
					<div ref="sheetToolsEl" :class="c('ns-tools')"></div>
				</div>
				<div ref="sheetBodyEl" :class="[c('ns-rows'), shownBare ? c('bare') : []]"></div>
			</div>
		</div>
		<!-- ガラスの上の SVG：外側だけに落ちる影と、内側の縁の光 -->
		<svg :class="c('ni-edge')" aria-hidden="true">
			<defs>
				<linearGradient id="ni-line-grad" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#fff" stop-opacity="0.34"/>
					<stop offset="0.35" stop-color="#fff" stop-opacity="0.2"/>
					<stop offset="1" stop-color="#fff" stop-opacity="0.12"/>
				</linearGradient>
				<filter id="ni-blur" x="-40%" y="-40%" width="180%" height="180%">
					<feGaussianBlur stdDeviation="11"/>
				</filter>
				<!-- 影は輪郭の外にだけ落とす（ガラスの中を暗くしない） -->
				<mask id="ni-out" maskUnits="userSpaceOnUse" x="-120" y="-120" width="700" height="800">
					<rect x="-120" y="-120" width="700" height="800" fill="#fff"/>
					<path ref="maskPathEl" fill="#000"/>
				</mask>
				<!-- 縁は 2px で引いて内側の 1px だけ残す（にじまない細い光） -->
				<clipPath id="ni-clip">
					<path ref="clipPathEl"/>
				</clipPath>
			</defs>
			<g mask="url(#ni-out)">
				<path ref="shadowEl" :class="c('ni-shadow')" filter="url(#ni-blur)" transform="translate(0 9)"/>
			</g>
			<g clip-path="url(#ni-clip)">
				<path ref="lineEl" :class="c('ni-line')"/>
			</g>
		</svg>
	</div>

	<!-- 右上のボタンの並び。いつも島の頭（カプセル）に包まれているので、ボタンそれぞれのガラスは消す（joined） -->
	<div ref="clusterEl" :class="c('top-right', 'joined')">
		<!-- 焚き火へ戻る：並びの先頭。焚き火のページでは幅 0 で隠れ、ほかのページへ行くと伸びて出る -->
		<button ref="homeEl" type="button" :class="c('glass-btn', 'icon-btn', 'cap-home')" :aria-label="home.label" :title="home.label" @click="onHomeClick">
			<i :class="['ti', home.icon]" aria-hidden="true"></i>
		</button>
		<!-- 砂時計（集中タイマー）。UI V では VFocusTimer が口ごと差し替える（動いている間の札・板。ログインしていなければ出さない） -->
		<slot name="focus">
			<button type="button" :class="c('glass-btn', 'icon-btn', 'focus-btn')" aria-haspopup="dialog" :aria-label="T.focus" :title="T.focus" @click="emit('focus')">
				<i class="ti ti-hourglass" aria-hidden="true"></i>
				<span :class="c('focus-btn-time')" aria-hidden="true"></span>
				<span :class="c('focus-btn-bar')"></span>
			</button>
		</slot>
		<!-- お知らせ：鐘の左。未読がある間は幅 0 で隠れている -->
		<button ref="annEl" type="button" :class="c('glass-btn', 'icon-btn', 'cap-ann')" aria-haspopup="dialog" aria-expanded="false" :aria-label="T.announcements" :title="T.announcements" @click="emit('announcements')">
			<i class="ti ti-speakerphone" aria-hidden="true"></i>
		</button>
		<button ref="bellEl" type="button" :class="c('glass-btn', 'icon-btn', 'bell')" aria-haspopup="dialog" aria-expanded="false" :aria-label="T.bell" :title="T.bell" @click="onBellClick">
			<i class="ti ti-bell" aria-hidden="true"></i>
			<span ref="badgeEl" :class="c('bell-badge')" hidden></span>
		</button>
		<button ref="soundEl" type="button" :class="c('glass-btn', 'icon-btn', 'sound-btn')" @click="onSoundClick">
			<i class="ti ti-volume-off" aria-hidden="true"></i>
		</button>
		<button ref="menuEl" type="button" :class="c('glass-btn', 'icon-btn', 'menu-btn')" aria-haspopup="dialog" aria-expanded="false" :aria-label="T.menu" :title="T.menu" @click="emit('menu')">
			<i class="ti ti-dots" aria-hidden="true"></i>
		</button>
	</div>

	<!-- 左上のカプセル。箱は透明で、ガラスと縁は左上の島（Task 18。#left の口）が輪郭に合わせて描く -->
	<div ref="capEl" :class="c('top-left', 'lc-cap')">
		<slot name="left"></slot>
		<div ref="rowEl" :class="c('lc-row')">
			<!-- 左メニューを開く ≡（開き閉めは Task 18） -->
			<button ref="sideEl" type="button" :class="c('glass-btn', 'icon-btn', 'lc-side')" aria-haspopup="true" :aria-label="T.sideMenu" :title="T.sideMenu" @click="emit('side')">
				<i class="ti ti-menu-2" aria-hidden="true"></i>
			</button>
			<i :class="c('lc-sep', 'lc-floor-sep')" aria-hidden="true"></i>
			<!-- 階の札。開いている間は絵が × に変わる（開き閉めは Task 18 の操作盤） -->
			<button ref="floorEl" type="button" :class="c('lc-floor')" aria-haspopup="dialog" aria-expanded="false" aria-controls="elevator-panel" :data-close-label="T.floorClose" @click="emit('floor')">
				<span :class="c('lc-floor-ic')" aria-hidden="true">
					<i class="ti ti-elevator"></i>
					<i class="ti ti-x" :class="c('lc-floor-x')"></i>
				</span>
				<span ref="floorNameEl" :class="c('lc-floor-name')" aria-hidden="true">
					<span ref="floorNoEl" :class="c('lc-floor-no')"></span>
					<span ref="floorWordEl" :class="c('lc-floor-word')"></span>
				</span>
			</button>
			<!-- 人の所（Task 18。札のあと） -->
			<slot name="people"></slot>
		</div>
	</div>

	<slot></slot>

	<!-- ＋（記録する）。焚き火のページでは on-fire で隠す。追加メニュー（VAddSheet）を開いている間は 45° 回って × になり、名前も「閉じる」に -->
	<button v-if="canPost" ref="postEl" type="button" :class="c('glass-btn', 'icon-btn', 'post-btn')" aria-controls="add-sheet" :aria-expanded="addOpen" :aria-label="postLabel" :title="postLabel" @click="emit('post')">
		<i class="ti ti-plus" aria-hidden="true"></i>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { IdleFade } from '../logic/idle-fade.js';
import { CAP_PAD, ISLAND_W, SHEET_INSET, bodyHeight, createIslandMotion, fitSheetHeight, islandBodyTarget, islandBodyWidth, islandGeom, islandNeck, islandPath, islandWidth, pendingSheetReady, sayDuration, sheetHeight, toastBelowIsland } from '../logic/notify-island.js';
import { escStack } from '../esc.js';
import { V_ACTIONS, V_CHROME, V_WORLD, registerActions } from '../inject.js';
import { morphToClose, setExpanded } from '../world/icons.js';
import { postPlace } from './post-place.js';
import { anchorIcon, floorWord as floorLabel } from './floor-display.js';
import type { VCapFlag, VChromeApi, VSheetOptions } from '../inject.js';
import type { VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	/** 鐘の未読の数 */
	unread?: number;
	/** 音を出しているか（メニューで変えたときも、ここから絵を替える） */
	sound?: boolean;
	/** 今の階（左上の札と、焚き火へ戻るの絵・名前） */
	floor?: VFloor;
	/** 焚き火のページ以外へ向かっているか（焚き火へ戻るを伸ばす） */
	away?: boolean;
	/** お知らせを全部読んだか（お知らせを伸ばす） */
	announcementsRead?: boolean;
	/** 動きを減らす設定 */
	calm?: boolean;
	/** 起動の間（まわりが薄れるまでの時間を数えない） */
	booting?: boolean;
	/** 屋上の周回中はガラスもボタンも非表示で幅を測れない */
	viewing?: boolean;
	/** 右下の ＋ を出すか（ログインしているときだけ） */
	canPost?: boolean;
	/** ＋ の追加メニューを開いているか（モック ui/add-sheet.js の setOpen が ＋ に付ける印と名前） */
	addOpen?: boolean;
}>(), { unread: 0, sound: true, floor: 1, away: false, announcementsRead: false, calm: false, booting: false, viewing: false, canPost: false, addOpen: false });

const emit = defineEmits<{
	/** 鐘を押した（鐘の板が開いていないとき。開いていれば閉じる） */
	bell: [];
	/** 音を切り替えた */
	sound: [on: boolean];
	/** 砂時計を押した（既定の中身のとき） */
	focus: [];
	/** ⋯ を押した */
	menu: [];
	/** 焚き火へ戻るを押した */
	home: [];
	/** お知らせを押した */
	announcements: [];
	/** ≡ を押した */
	side: [];
	/** 階の札を押した */
	floor: [];
	/** 島がまだ測れていないときの操作の知らせ（画面の上の真ん中のトーストで出す） */
	toast: [text: string];
	/** 右下の ＋ を押した（追加メニューを開け閉めする） */
	post: [];
}>();

const T = computed(() => i18n.ts._hata._uiV.chrome);
/** ＋ の名前（開いている間は「記録メニューを閉じる」） */
const postLabel = computed(() => (props.addOpen ? i18n.ts._hata._uiV.add.close : T.value.post));

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 印を付け外す（モックの classList.toggle。モジュールの class もそろえる） */
function flag(el: Element, name: string, on: boolean) {
	el.classList.toggle(name, on);
	const m = css[name];
	if (m) el.classList.toggle(m, on);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const rootEl = useTemplateRef<HTMLElement>('rootEl');
const islandEl = useTemplateRef<HTMLElement>('islandEl');
const glassEl = useTemplateRef<HTMLElement>('glassEl');
const floatEl = useTemplateRef<HTMLElement>('floatEl');
const sayEl = useTemplateRef<HTMLElement>('sayEl');
const sheetEl = useTemplateRef<HTMLElement>('sheetEl');
const sheetTitleEl = useTemplateRef<HTMLElement>('sheetTitleEl');
const sheetToolsEl = useTemplateRef<HTMLElement>('sheetToolsEl');
const sheetBodyEl = useTemplateRef<HTMLElement>('sheetBodyEl');
const maskPathEl = useTemplateRef<SVGPathElement>('maskPathEl');
const clipPathEl = useTemplateRef<SVGPathElement>('clipPathEl');
const shadowEl = useTemplateRef<SVGPathElement>('shadowEl');
const lineEl = useTemplateRef<SVGPathElement>('lineEl');
const clusterEl = useTemplateRef<HTMLElement>('clusterEl');
const homeEl = useTemplateRef<HTMLButtonElement>('homeEl');
const annEl = useTemplateRef<HTMLButtonElement>('annEl');
const bellEl = useTemplateRef<HTMLButtonElement>('bellEl');
const badgeEl = useTemplateRef<HTMLElement>('badgeEl');
const soundEl = useTemplateRef<HTMLButtonElement>('soundEl');
const menuEl = useTemplateRef<HTMLButtonElement>('menuEl');
const capEl = useTemplateRef<HTMLElement>('capEl');
const rowEl = useTemplateRef<HTMLElement>('rowEl');
const sideEl = useTemplateRef<HTMLButtonElement>('sideEl');
const floorEl = useTemplateRef<HTMLButtonElement>('floorEl');
const floorNameEl = useTemplateRef<HTMLElement>('floorNameEl');
const floorNoEl = useTemplateRef<HTMLElement>('floorNoEl');
const floorWordEl = useTemplateRef<HTMLElement>('floorWordEl');
const postEl = useTemplateRef<HTMLButtonElement>('postEl');

// ════════ 右上の島（notifications.js の殻） ════════

// 通知の一覧の板を画面の下から空ける長さ
const SHEET_BOTTOM = 16;

type OpenSheet = {
	key: string;
	rows: number | { height: number };
	fill: boolean;
	fit: boolean;
	/** 頼んだ側が描いた中身（描けたら入る。中身に合わせる板が高さを測る） */
	content: HTMLElement | null;
	opener: HTMLElement;
	onClose?: () => void;
	onEscape?: () => boolean;
	width: number;
};
let sheet: OpenSheet | null = null;
/** 今の板が縮み終わったら開く次の板（openSheet に渡したもの） */
let pending: VSheetOptions | null = null;
/** 縮んでいる途中の板の幅（縮み終わるまで、中身の薄れ方をこの幅で測る） */
let closingW: number | null = null;
let sheetFade = 0;
/** 板の箱に今いる中身（モックの replaceChildren の代わり。閉じても、薄れきるまでは残る） */
const shown = shallowRef<VSheetOptions | null>(null);
const shownTitle = computed(() => shown.value?.title ?? shown.value?.label ?? '');
const shownBare = computed(() => !!shown.value?.bare);
const shownKey = computed(() => shown.value?.key ?? null);
// 口の反応する写し（モックの getter と同じ値を、変わったその場で入れる）
const sheetOpenRef = ref(false);
const sheetKeyRef = ref<string | null>(null);
const sheetOpenerRef = shallowRef<HTMLElement | null>(null);

function syncSheetRefs() {
	sheetOpenRef.value = !!sheet;
	sheetKeyRef.value = sheet?.key ?? null;
	sheetOpenerRef.value = sheet?.opener ?? pending?.opener ?? null;
}

/** 浮かんでいる通知の数と「ほか N 件」（Task 20 が渡す） */
let floats = { count: 0, overflow: 0 };
/** 浮かんでいる通知を鐘へしまう受け手（Task 20） */
const tuckers = new Set<() => void>();

function tuck() {
	for (const fn of [...tuckers]) fn();
}

// 操作の知らせ（「音を出します」など）。頭のすぐ下に 1 行（長ければ折り返す）で出す。
// 知らせだけなら頭がそのまま下へ伸び、板や浮かぶ通知があれば、その上に差し込んで中身を下へずらす
/** 知らせを引っ込める時刻（performance.now）。0 なら出していない */
let sayUntil = 0;
/** 知らせの行の高さ */
let sayH = 0;
const sayShift = () => (sayUntil ? sayH : 0);
// 胴の中の箱の上の縁（頭の下・首・知らせの行の分）。変わったときだけ書く
const tops = new Map<HTMLElement, number>();

function setTop(box: HTMLElement, px: number) {
	if (tops.get(box) === px) return;
	tops.set(box, px);
	box.style.top = `${px}px`;
}

// 並びの大きさ（砂時計が動いていると広がる）と画面の幅から、島の頭と幅を決める
const motion = createIslandMotion();
type IslandStep = ReturnType<typeof motion.step>;
let capW = 0;
let capH = 0;
let islandW = 0;
let drawn = '';
let last = { moving: false, bodyH: 0, targetH: 0, sheetless: true };
/** 最後に描いたもの（並びの大きさが変わったら、すぐ描き直す） */
let lastDraw: { s: IslandStep; open: boolean; targetH: number; targetW: number } | null = null;
/** 島の箱の上の縁と右の縁（画面の px。measure で控える） */
let islandTop = 0;
let islandRight = 0;
/** 並びの右の画面の端までと、開いた島が左へ出てよい所 */
let rightGap = 16;
let minLeft = 8;
const bodyWidth = (want: number = ISLAND_W) => islandWidth({ viewW: window.innerWidth, right: rightGap, capW, minLeft, want });
// 左上のカプセルの 1 行目の右と下の縁（一覧を開いても 1 行目で測る）。胴がその下へ回り込むなら、首を伸ばしてカプセルから 8px 離す
let leftRight = 0;
let leftBottom = 0;
const neckFor = (w: number) => islandNeck({ bodyLeft: islandRight - w, bodyTop: islandTop + capH, leftRight, leftBottom });
/** 胴が出ていれば、その左の縁（画面の px） */
let bodyLeftNow: number | null = null;
/** トーストをずらしている上端（px）。ずらしていなければ null */
let toastTop: number | null = null;

let fitObserver: ResizeObserver | null = null;
let fitFrame: number | null = null;
let capWatch: ResizeObserver | null = null;
let sayWatch: ResizeObserver | null = null;
/** 中身に合わせる板（Focus）の中身の高さを見る */
let fitWatch: ResizeObserver | null = null;

/** Esc：板の中で戻れるところ（通知のフィルタ）があれば、先にそこから戻る */
function escapeSheet() {
	if (!sheet) return;
	if (sheet.onEscape?.()) return;
	closeSheet(true);
}

function onSheetKeydown(e: KeyboardEvent) {
	if (e.key !== 'Escape' || !sheet) return;
	e.stopPropagation();
	escapeSheet();
}

/** 板を閉じる。restoreFocus なら、開いたボタンへフォーカスを返す（× と Esc） */
function closeSheet(restoreFocus = false) {
	pending = null;
	if (!sheet) {
		syncSheetRefs();
		return;
	}
	const s = sheet;
	sheet = null;
	escStack.close('island-sheet');
	fitWatch?.disconnect();
	closingW = bodyWidth(s.width);
	setExpanded(s.opener, false);
	if (s.opener === bellEl.value) syncBell();
	const box = sheetEl.value;
	if (box) {
		box.inert = true;
		flag(box, 'on', false);
	}
	if (restoreFocus || (box != null && box.contains(window.document.activeElement))) s.opener.focus({ preventScroll: true });
	syncSheetRefs();
	s.onClose?.();
}

/**
 * 島の胴を板にして開く。別の板が開いている・縮んでいる途中なら、縮み終わってから開く。
 * 中身は頼んだ側が、shownKey が自分の key の間だけ Teleport で sheetBody へ描く
 */
function openSheet(opts: VSheetOptions) {
	if (!props.calm && (sheet || closingW != null)) {
		if (sheet) closeSheet(false);
		pending = opts;
		syncSheetRefs();
		return;
	}
	if (sheet) closeSheet(false);
	pending = null;
	const { key, rows = 0, fill = false, fit: fitContent = false, label, opener, onClose, onEscape, width = ISLAND_W } = opts;
	// 浮かんでいる通知は鐘へしまう（島の胴を板に使う）
	tuck();
	syncBell();
	shown.value = opts;
	const box = sheetEl.value;
	if (box) {
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-label', label);
		box.hidden = false;
		box.inert = false;
		flag(box, 'on', true);
	}
	// 中身の送りは、開くたびに頭から（モックは開くたびに新しい箱を作っていた）
	if (sheetBodyEl.value) sheetBodyEl.value.scrollTop = 0;
	// 閉じるは別の × を置かず、開いたボタンそのものを × に変える
	morphToClose(opener, i18n.tsx._hata._uiV.chrome.closeSheet({ label }));
	void opener.offsetWidth;
	setExpanded(opener, true);
	const mine: OpenSheet = { key, rows, fill, fit: fitContent, content: null, opener, onClose, onEscape, width };
	sheet = mine;
	// フォーカスが板の外にあっても、Esc で閉じる（最後の読み手の I4）
	escStack.open('island-sheet', escapeSheet);
	closingW = null;
	placeSheet();
	syncSheetRefs();
	// 中身は頼んだ側が描くので、描けてから測り（中身に合わせる板は、高さが変わったら胴も伸び縮みする）、フォーカスを移す
	void nextTick(() => {
		if (sheet !== mine) return;
		const body = sheetBodyEl.value;
		const content = body?.firstElementChild instanceof HTMLElement ? body.firstElementChild : null;
		mine.content = content;
		if (mine.fit && content) {
			fitWatch?.disconnect();
			fitWatch?.observe(content);
		}
		placeSheet();
		(body?.querySelector<HTMLElement>('button, input') ?? mine.opener).focus({ preventScroll: true });
	});
}

/** 外側を押したら閉じる（開いたボタンは、押すと開け閉めするので除く） */
function onPointerDownOutside(e: Event) {
	const box = sheetEl.value;
	const t = e.target instanceof Node ? e.target : null;
	if (sheet && box && !box.contains(t) && !sheet.opener.contains(t)) closeSheet(false);
}

/** 板の大きさを画面に合わせる（fill の板は、画面の下から 16px まで） */
function placeSheet() {
	const box = sheetEl.value;
	if (!sheet || !box) return;
	const neck = neckFor(bodyWidth(sheet.width));
	const room = Math.max(160, Math.round(window.innerHeight - SHEET_BOTTOM - (islandTop + capH + neck + sayShift())));
	if (sheet.fill) sheet.rows = { height: room };
	else if (sheet.fit) sheet.rows = { height: fitSheetHeight(Math.ceil(sheet.content?.offsetHeight ?? 0), room) };
	box.style.width = `${bodyWidth(sheet.width) - 12}px`;
	box.style.height = `${sheetHeight(sheet.rows) - SHEET_INSET}px`;
}

function measure() {
	const cluster = clusterEl.value;
	if (!cluster || props.viewing) return;
	const r = cluster.getBoundingClientRect();
	islandTop = r.top - CAP_PAD;
	islandRight = r.right + CAP_PAD;
	capW = Math.round(r.width) + CAP_PAD * 2;
	capH = Math.round(r.height) + CAP_PAD * 2;
	// 開いた島は、左上の ≡ の右の縁＋8px より左へ出ない（狭い画面で ≡ にかぶらないように）。
	// 左上のカプセルの人の所は 1 行目にあり、島の胴はその下から始まるので、≡ だけを見る
	const back = sideEl.value?.getBoundingClientRect();
	minLeft = back && back.width > 0 ? Math.max(8, Math.ceil(back.right) + 8) : 8;
	const row = rowEl.value;
	const rb = row?.getBoundingClientRect();
	// 左上のカプセルは島になり（Task 18）、頭は 1 行目のまわり 1px（縁の線の内側）
	const border = row ? 1 : 0;
	leftRight = rb && rb.width > 0 ? rb.right + border : 0;
	leftBottom = rb && rb.width > 0 ? rb.bottom + border : 0;
	rightGap = window.innerWidth - r.right;
	islandW = bodyWidth();
	if (floatEl.value) floatEl.value.style.width = `${islandW - 12}px`;
	placeSheet();
	drawn = '';
	// 並びが伸び縮みしている間（焚き火へ戻るが出入りする間など）も、頭がボタンを同じコマで包むように、ここで描き直す
	if (lastDraw) draw(lastDraw.s, lastDraw.open, lastDraw.targetH, lastDraw.targetW);
}

const paths = () => [maskPathEl.value, clipPathEl.value, shadowEl.value, lineEl.value].filter((p): p is SVGPathElement => p != null);

function draw(s: IslandStep, open: boolean, targetH: number, targetW: number = islandW) {
	const island = islandEl.value;
	const glass = glassEl.value;
	const box = sheetEl.value;
	const float = floatEl.value;
	if (!island || !glass || !box || !float) return;
	lastDraw = { s: { ...s }, open, targetH, targetW };
	const g = islandGeom({ capW, capH, bodyW: s.bodyW, bodyH: s.bodyH, neck: neckFor(targetW) });
	const d = islandPath(g);
	const key = `${d}|${s.opacity.toFixed(3)}|${s.reveal.toFixed(3)}|${open}`;
	if (key === drawn) return;
	drawn = key;
	island.style.width = `${g.w}px`;
	island.style.height = `${g.h}px`;
	island.style.opacity = s.opacity.toFixed(3);
	// 狭い画面では、上の真ん中のトーストが開いた島の胴に重なる。胴が出ている間は、トーストを島の下へずらす
	const body = s.bodyH > 0.5 && s.opacity > 0.01;
	bodyLeftNow = body ? islandRight - g.w : null;
	const tt = toastBelowIsland({ islandLeft: islandRight - g.w, islandBottom: body ? Math.round(islandTop + g.h) : 0, viewW: window.innerWidth });
	if (tt !== toastTop) {
		toastTop = tt;
		window.document.documentElement.style.setProperty('--toast-top', tt == null ? '0px' : `${tt}px`);
	}
	glass.style.clipPath = `path('${d}')`;
	for (const p of paths()) p.setAttribute('d', d);
	// 中身は島が板の幅へ広がるにつれて現れる（4 割まで広がってから。狭いうちに切れた字を見せない）。広げる余地のない狭い画面では高さで
	const grown = targetW > capW + 1 ? clamp01((g.w - capW) / (targetW - capW)) : clamp01(s.bodyH / Math.max(1, targetH));
	// 動きを減らす設定では、胴は一度に出て、中身だけが薄れる（reveal）
	const reveal = props.calm ? s.reveal : clamp01((grown - 0.4) / 0.6);
	const rv = reveal * reveal * (3 - 2 * reveal);
	// 板は、閉じたあとも島が縮むのに合わせて薄れていく（中身が急に消えない）
	sheetFade = sheet ? rv : Math.min(sheetFade, rv);
	box.style.opacity = sheetFade.toFixed(3);
	if (!sheet && sheetFade === 0 && !box.hidden) {
		box.hidden = true;
		shown.value = null;
	}
	float.style.opacity = (sheet || sheetFade > 0 ? 0 : rv).toFixed(3);
	flag(island, 'open', open);
}

/** 毎コマ（景色の frame）。板の待ち・知らせの時間・胴の伸び縮み */
function update(dtMs: number) {
	// 前の板が縮み終わったら（知らせの行が残っていれば、そこまで縮んで止まったら）、待っていた次の板を開く
	if (closingW != null && pendingSheetReady(last)) {
		closingW = null;
		if (pending) {
			const p = pending;
			pending = null;
			openSheet(p);
		}
	}
	const count = floats.count;
	// 知らせの時間が過ぎたら引っ込める（字が先に薄れ、胴が縮む）
	if (sayUntil && performance.now() >= sayUntil) {
		sayUntil = 0;
		if (sayEl.value) flag(sayEl.value, 'on', false);
		placeSheet();
	}
	const open = capW > 0 && (!!sheet || count > 0 || !!sayUntil);
	// 胴をしまい終えて止まっている間は何もしない（並びの大きさが変わると drawn が空になり、描き直す）
	if (!open && !last.moving && last.bodyH === 0 && drawn) return;
	const targetW = islandBodyWidth({ sheetW: sheet ? bodyWidth(sheet.width) : 0, closingW, cards: count, say: !!sayUntil, islandW, capW });
	// 胴の高さ：知らせの行・中身・首（左上のカプセルの下へ回り込むときに伸ばす分）
	const inner = sheet ? sheetHeight(sheet.rows) : bodyHeight(count, floats.overflow > 0);
	const neck = neckFor(targetW);
	const shift = sayShift();
	const targetH = islandBodyTarget({ inner, say: shift, neck });
	const sayBox = sayEl.value;
	if (sayBox) {
		setTop(sayBox, capH + neck);
		if (sayUntil) sayBox.style.width = `${targetW - 12}px`;
	}
	if (floatEl.value) setTop(floatEl.value, capH + neck + 6 + shift);
	if (sheetEl.value) setTop(sheetEl.value, capH + neck + 6 + shift);
	const s = motion.step(dtMs, { open, capW, bodyW: targetW, bodyH: targetH, calm: props.calm });
	last = { moving: s.moving, bodyH: s.bodyH, targetH, sheetless: !sheet };
	draw(s, open, targetH, targetW);
}

/**
 * 操作の知らせを島に出す（これまでのトーストの代わり）。島がまだ組めていなければ false（呼んだ側が別の出し方をする）。
 * 続けて呼ぶと字を差し替え、時間を延ばす
 */
function say(text: string): boolean {
	const sayBox = sayEl.value;
	if (!(capW > 0) || !sayBox) return false;
	const was = !!sayUntil;
	sayBox.textContent = text;
	sayUntil = performance.now() + sayDuration(text);
	// 出す幅で高さを測ってから胴を伸ばす（折り返す長い知らせは 2 行ぶん伸びる）
	sayBox.style.width = `${islandBodyWidth({ sheetW: sheet ? bodyWidth(sheet.width) : 0, closingW, cards: floats.count, say: true, islandW, capW }) - 12}px`;
	sayH = sayBox.offsetHeight;
	flag(sayBox, 'on', true);
	if (!was) placeSheet();
	return true;
}

/** 島の板（通知・メニュー・お知らせ）を閉じ、浮かんでいる通知を鐘へしまう（ページを移ったとき。読んだことにはしない） */
function tuckAway() {
	closeSheet(false);
	tuck();
}

/** 鐘の数と名前。開いている間は「通知を閉じる」のまま（閉じたら数の入った名前に戻す） */
function syncBell() {
	const bell = bellEl.value;
	const badge = badgeEl.value;
	if (!bell || !badge) return;
	const n = props.unread;
	badge.hidden = n === 0;
	badge.textContent = n > 99 ? '99+' : String(n);
	if (sheet?.opener !== bell) {
		const label = n ? i18n.tsx._hata._uiV.chrome.bellUnread({ n }) : T.value.bell;
		bell.setAttribute('aria-label', label);
		bell.title = label;
	}
}

function onBellClick() {
	if (sheet?.opener === bellEl.value) closeSheet(true);
	else emit('bell');
}

// ════════ 常に出すボタン（chrome.js） ════════

// カプセルのボタンの幅（左上に重なるときは CSS の .tight で 38px に詰める）。並びの間は 8px
const BTN_W = 42;
const BTN_TIGHT = 38;
const GAP = 8;

let shownFloor: VFloor | null = null;
let swapTimer = 0;
/** 焚き火のページ以外にいるか・お知らせを全部読んだか（最初はどちらでもない。最初の 1 回は必ず書く） */
let awayOn: boolean | null = null;
let annOn: boolean | null = null;
/** 見えているボタンの間の細い区切り（ボタンの中に描くと砂時計の overflow: hidden で切れるので、並びの上に置く） */
const seps: HTMLElement[] = [];

/** いまいる階の先頭へ戻るボタン */
const home = computed(() => ({
	label: props.floor === 3 ? i18n.ts._hata._uiV.hataria.home : props.floor === 2 ? T.value.homeStudy : T.value.home,
	icon: `ti-${anchorIcon(props.floor)}`,
}));

/** 札の字（着いたときに変わる。字は 160ms で入れ替える） */
function setFloor(no: VFloor) {
	const floorBtn = floorEl.value;
	const floorName = floorNameEl.value;
	const floorNo = floorNoEl.value;
	const floorWord = floorWordEl.value;
	if (!floorBtn || !floorName || !floorNo || !floorWord) return;
	const word = floorLabel(no);
	const label = i18n.tsx._hata._uiV.chrome.floorMove({ floor: `${no}F ${word}` });
	if (floorBtn.getAttribute('aria-expanded') === 'true') floorBtn.dataset.openLabel = label;
	else {
		floorBtn.setAttribute('aria-label', label);
		floorBtn.title = label;
	}
	if (no === shownFloor) return;
	const first = shownFloor == null;
	shownFloor = no;
	const write = () => {
		floorNo.textContent = `${no}F`;
		floorWord.textContent = word;
		flag(floorName, 'swap', false);
	};
	window.clearTimeout(swapTimer);
	if (first || props.calm) write();
	else {
		flag(floorName, 'swap', true);
		swapTimer = window.setTimeout(write, 160);
	}
}

function setSoundIcon(on: boolean) {
	const b = soundEl.value;
	if (!b) return;
	const icon = b.querySelector('.ti');
	if (icon) icon.className = `ti ti-${on ? 'volume' : 'volume-off'}`;
	b.setAttribute('aria-pressed', String(on));
	const label = on ? T.value.soundOff : T.value.soundOn;
	b.setAttribute('aria-label', label);
	b.title = label;
}

/**
 * 操作の知らせ。島に出せなければ、画面の上の真ん中のトーストで出してもらう。
 * mount の間は V_ACTIONS の toast の中身になる（どの部品の知らせも、モックの notifyUI.say と同じくここを通る）
 */
function toast(text: string) {
	if (!say(text)) emit('toast', text);
}

function onSoundClick() {
	const on = soundEl.value?.getAttribute('aria-pressed') !== 'true';
	setSoundIcon(on);
	emit('sound', on);
	toast(on ? T.value.soundOnSay : T.value.soundOffSay);
}

function clusterButtons(): HTMLButtonElement[] {
	const cluster = clusterEl.value;
	if (!cluster) return [];
	return [...cluster.children].filter((b): b is HTMLButtonElement => b instanceof HTMLButtonElement && !b.hidden);
}

/** 伸び縮みするボタンが、いま出ているか */
const isShown = (b: Element) => (b === homeEl.value ? !!awayOn : b === annEl.value ? !!annOn : true);
const nextShown = () => clusterButtons().find(b => b !== homeEl.value);

function onHomeClick() {
	// 縮んで押せなくなる前に、フォーカスを次の見えているボタンへ移す
	nextShown()?.focus({ preventScroll: true });
	emit('home');
}

function placeSeps() {
	const cluster = clusterEl.value;
	if (!cluster) return;
	const items = clusterButtons();
	const cr = cluster.getBoundingClientRect();
	const home = homeEl.value;
	const ann = annEl.value;
	// 伸び縮みするボタンの区切りは、伸びた分だけ出す（焚き火へ戻るは右の区切り、お知らせは左の区切り）
	const grown = (b: HTMLElement) => Math.min(1, b.getBoundingClientRect().width / (cluster.classList.contains('tight') ? BTN_TIGHT : BTN_W));
	let k = 0;
	for (let i = 1; i < items.length; i++) {
		const a = items[i - 1].getBoundingClientRect();
		const b = items[i].getBoundingClientRect();
		let sep = seps.at(k);
		if (!sep) {
			sep = window.document.createElement('i');
			sep.className = c('cap-sep').join(' ');
			sep.setAttribute('aria-hidden', 'true');
			cluster.append(sep);
			seps.push(sep);
		}
		sep.hidden = false;
		sep.style.left = `${((a.right + b.left) / 2 - cr.left - 0.5).toFixed(2)}px`;
		sep.style.opacity = home && items[i - 1] === home ? grown(home).toFixed(3) : ann && items[i] === ann ? grown(ann).toFixed(3) : '';
		k++;
	}
	for (; k < seps.length; k++) seps[k].hidden = true;
}

// 通知されたボタンの幅を ResizeObserver の中で書き換えると、同じコマ内で再通知される。
// 島の輪郭はその場で測り、並べ直しだけを次の描画の前に一回にまとめる。
function scheduleFit() {
	if (fitFrame != null) return;
	fitFrame = window.requestAnimationFrame(() => {
		fitFrame = null;
		fit();
	});
}

/** カプセルが左上のカプセルに重なるなら、ボタンの幅を詰める（詰めないときの寸法で見積もるので、行ったり来たりしない）。区切りも置き直す */
function fit(resizing = false) {
	if (props.viewing) return;
	const cluster = clusterEl.value;
	const left = capEl.value;
	const leftRow = rowEl.value;
	const floorWord = floorWordEl.value;
	if (!cluster || !left || !leftRow || !floorWord) return;
	const items = clusterButtons().filter(isShown);
	const wide = items.reduce((w, b) => w + (b.classList.contains('live') ? b.getBoundingClientRect().width : BTN_W), 0) + GAP * Math.max(0, items.length - 1);
	const narrow = wide - (BTN_W - BTN_TIGHT) * items.filter(b => !b.classList.contains('live')).length;
	const right = cluster.getBoundingClientRect().right;
	// 左上のカプセルの 1 行目（一覧を開いても幅は変わらない）の右の端を、顔も数も外さないときの寸法で見積もる（人の所は Task 18）
	const faces = leftRow.querySelector('.lc-people .faces');
	const count = leftRow.querySelector('.lc-people .online-n');
	const facesW = faces?.childElementCount ? faces.scrollWidth + 7 : 0;
	const countW = count ? count.scrollWidth + 6 : 0;
	const wordW = floorWord.scrollWidth + 5;
	// 左上も詰めている（.tight）なら、詰めないときの幅で見積もる（詰めたせいで並び、また広げる、を繰り返さないように）
	const rowRight = leftRow.getBoundingClientRect().right;
	const full = rowRight + (left.classList.contains('tight') ? BTN_W - BTN_TIGHT : 0) + (left.classList.contains('compact') ? facesW : 0) + (left.classList.contains('short') ? wordW : 0) + (left.classList.contains('mini') ? countW : 0);
	// 左の縁の 1px と右のガラスの余白を除き、左右のカプセルの間に 8px 残す。
	const limit = right - CAP_PAD - 8 - 1;
	const fits = (w: number, edge: number) => w + edge <= limit;
	// 並ばなければ、まず右上のボタンを詰め、それでも並ばなければ左上の顔を外し、札の名前を外して「1F」だけにし、さらに数を外す
	const tight = !fits(wide, full);
	const compact = tight && !fits(narrow, full);
	const short = compact && !fits(narrow, full - facesW);
	const mini = short && !fits(narrow, full - facesW - wordW);
	flag(cluster, 'tight', tight);
	// 左上のカプセルも右上と同じ高さにそろえる（右上が詰まれば、≡ も 38px に）
	flag(left, 'tight', tight);
	flag(left, 'compact', compact);
	flag(left, 'short', short);
	flag(left, 'mini', mini);
	// 名前も人数も省いた後や「戻る」が出入りする途中でも、実際の左の縁を越えない。
	// まず隙間だけを詰め、足りない分だけボタンが均等に縮む。高さは変えない。
	const edge = resizing ? leftRow.getBoundingClientRect().right : rowRight;
	const available = Math.max(0, Math.floor(limit - edge));
	const spaces = Math.max(1, items.length - 1);
	const gap = Math.max(0, Math.min(GAP, GAP + Math.floor((available - narrow) / spaces)));
	cluster.style.maxWidth = right > 0 ? `${available}px` : '';
	cluster.style.setProperty('--cap-gap', `${gap}px`);
	placeSeps();
}

// 横から縦へ回したときは、顔と階名が縮むのを待つと右側のボタンが一瞬つぶれる。
// 両方の幅とガラスの縁を、次の描画までに新しい向きにそろえる。
function resizeChrome() {
	const root = rootEl.value;
	if (!root || props.viewing) return;
	flag(root, 'resizing', true);
	try {
		fit(true);
		measure();
	} finally {
		flag(root, 'resizing', false);
	}
}

/** 焚き火のページ以外にいるか。いるなら焚き火へ戻るを伸ばし、焚き火へ戻ったら縮めて押せなくする */
function setAway(on: boolean) {
	const home = homeEl.value;
	const cluster = clusterEl.value;
	if (on === awayOn || !home || !cluster) return;
	awayOn = on;
	if (!on && home === window.document.activeElement) nextShown()?.focus({ preventScroll: true });
	home.inert = !on;
	home.setAttribute('aria-hidden', String(!on));
	home.tabIndex = on ? 0 : -1;
	flag(cluster, 'away', on);
	fit();
}

/** お知らせを全部読んだか。読んだら、鐘の左に「お知らせ」を伸ばして出す */
function setAnnouncements(allRead: boolean) {
	const ann = annEl.value;
	const cluster = clusterEl.value;
	if (allRead === annOn || !ann || !cluster) return;
	annOn = allRead;
	if (!allRead && ann === window.document.activeElement) bellEl.value?.focus({ preventScroll: true });
	ann.inert = !allRead;
	ann.setAttribute('aria-hidden', String(!allRead));
	ann.tabIndex = allRead ? 0 : -1;
	flag(cluster, 'ann', allRead);
	fit();
}

// 3 秒ほど操作がないと薄れる。触れた・動かしたら戻す（押したボタンが消えている間は、最初の一押しは戻すだけ）
const idle = new IdleFade();
const islandBusy = ref(false);
let chromeShown = true;
const poke = () => idle.poke();
const IDLE_INPUTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;
const focusVisible = (el: Element) => {
	try {
		return el.matches(':focus-visible');
	} catch {
		return false;
	}
};

function updateIdle(dtMs: number) {
	const root = rootEl.value;
	if (!root) return;
	// 板（メニュー・通知・集中タイマー）や左上の一覧を開いている間、通知の島が出ている間、キーボードで選んでいる間は消さない
	const a = window.document.activeElement;
	islandBusy.value = !!root.querySelector('.notify-island.open, .lc-cap.open');
	const hold = islandBusy.value || (a instanceof HTMLElement && root.contains(a) && focusVisible(a));
	idle.update(dtMs, { hold });
	if (idle.visible !== chromeShown) {
		chromeShown = idle.visible;
		flag(root, 'idle', !chromeShown);
	}
}

watch(() => props.floor, setFloor);
watch(() => props.sound, setSoundIcon);
watch(() => props.away, setAway);
watch(() => props.announcementsRead, setAnnouncements);
// 周回中に端末を回すこともある。display: none が外れたら、描画前に両方を測り直す。
watch(() => props.viewing, active => {
	if (!active) resizeChrome();
}, { flush: 'post' });
watch(() => props.unread, syncBell);

const world = inject(V_WORLD, null);
const actions = inject(V_ACTIONS, null);
const offs: Array<() => void> = [];

// ── ＋ を PC ではページのすぐ右へ（利用者の頼み。位置の決め方は post-place.ts） ──
// 板の位置は、景色の側が知っている今のページの板（.gpage。world.pageHost(uid) の中身から辿る）の、画面の上の四角から取る。
// 止まったページ（pageSettled）の板だけを測る（回っている間の板は斜めに写るので測らない）。ページを替える間は前の位置のまま、止まったら
// .post-btn の transition で滑らかに動く。板が出る・窓や並びが変わる動きの間は、数コマ続けて測り直す（板が 0.92 倍から広がる間など）。
// 板がないページ（焚き火・書斎）は何もしない（＋ は隠れている）。入りきらないときは、印を外して今どおり右下の角。
const POST_WATCH_MS = 900;
let settledUid: string | null = null;
let postWatchMs = 0;

function placePost() {
	const root = rootEl.value;
	if (!root || !world || settledUid == null) return;
	const box = world.pageHost(settledUid)?.closest<HTMLElement>('.gpage') ?? null;
	if (!box) return;
	const rect = box.getBoundingClientRect();
	const place = rect.width > 0 ? postPlace({ rect, vw: window.innerWidth, vh: window.innerHeight }) : null;
	if (place) {
		const left = `${place.left}px`;
		const bottom = `${place.bottom}px`;
		if (root.style.getPropertyValue('--post-left') !== left) root.style.setProperty('--post-left', left);
		if (root.style.getPropertyValue('--post-bottom') !== bottom) root.style.setProperty('--post-bottom', bottom);
		if (!root.hasAttribute('data-post-placed')) root.setAttribute('data-post-placed', '');
	} else if (root.hasAttribute('data-post-placed')) {
		root.removeAttribute('data-post-placed');
		root.style.removeProperty('--post-left');
		root.style.removeProperty('--post-bottom');
	}
}

/** しばらく毎コマ測り直す（frame の dt で数える） */
function watchPost() {
	postWatchMs = POST_WATCH_MS;
}

onMounted(() => {
	const box = sheetEl.value;
	if (box) {
		box.hidden = true;
		box.inert = true;
	}
	setFloor(props.floor);
	setSoundIcon(props.sound);
	if (clusterEl.value) flag(clusterEl.value, 'calm', props.calm);
	setAway(props.away);
	setAnnouncements(props.announcementsRead);
	syncBell();
	if (typeof ResizeObserver !== 'undefined') {
		const watched = [clusterEl.value, rowEl.value].filter((e): e is HTMLElement => e != null);
		capWatch = new ResizeObserver(() => measure());
		fitObserver = new ResizeObserver(scheduleFit);
		for (const e of watched) {
			capWatch.observe(e);
			fitObserver.observe(e);
		}
		// 幅の上限に達すると、ボタンの出入りで全体の幅が変わらなくても区切りは動く。
		for (const b of clusterButtons()) fitObserver.observe(b);
		sayWatch = new ResizeObserver(() => { sayH = sayEl.value?.offsetHeight ?? 0; });
		if (sayEl.value) sayWatch.observe(sayEl.value);
		fitWatch = new ResizeObserver(() => placeSheet());
	}
	window.addEventListener('resize', resizeChrome);
	window.addEventListener('resize', watchPost);
	window.addEventListener('pointerdown', onPointerDownOutside, true);
	for (const type of IDLE_INPUTS) window.addEventListener(type, poke, { capture: true, passive: true });
	// 知らせの口（VActions.toast）を受け持つ。外すのは onBeforeUnmount（offs）
	if (actions) offs.push(registerActions(actions, { toast }));
	if (world) {
		offs.push(
			world.events.on('frame', f => {
				update(f.dt);
				// 起動の間は、まわりが薄れるまでの時間を数えない（扉が開いてから 3 秒は出しておく）
				updateIdle(props.booting ? 0 : f.dt);
				// 焚き火のページでは ＋ を出さない（入力バーでノートを書けるので。モック main.js 1835 行）
				if (postEl.value) flag(postEl.value, 'on-fire', f.onFire > 0.5);
				if (postWatchMs > 0) {
					postWatchMs -= f.dt;
					placePost();
				}
			}),
			world.events.on('pageSettled', p => { settledUid = p.uid; watchPost(); }),
			// 回っている間・扉が動いている間は測らない（前の位置のまま。止まったら新しい板へ動く）
			world.events.on('pageLeave', () => { settledUid = null; }),
			world.events.on('rideStarted', () => { settledUid = null; }),
			world.events.on('ringChanged', () => watchPost()),
			world.events.on('layoutChanged', () => watchPost()),
			world.events.on('rideEnded', () => watchPost()),
			// ページを移った・扉が閉まり始めたら、島の板を閉じて浮かぶ通知を鐘へしまう（モック main.js の closePopups の島の分）
			world.events.on('pageLeave', () => tuckAway()),
			world.events.on('rideStarted', () => tuckAway()),
		);
	}
});

onBeforeUnmount(() => {
	window.clearTimeout(swapTimer);
	capWatch?.disconnect();
	fitObserver?.disconnect();
	if (fitFrame != null) window.cancelAnimationFrame(fitFrame);
	sayWatch?.disconnect();
	fitWatch?.disconnect();
	window.removeEventListener('resize', resizeChrome);
	window.removeEventListener('resize', watchPost);
	window.removeEventListener('pointerdown', onPointerDownOutside, true);
	for (const type of IDLE_INPUTS) window.removeEventListener(type, poke, { capture: true });
	for (const off of offs.splice(0)) off();
	if (sheet) escStack.close('island-sheet');
	sheet = null;
	pending = null;
	tuckers.clear();
	if (toastTop != null) window.document.documentElement.style.removeProperty('--toast-top');
});

const api: VChromeApi = {
	openSheet,
	closeSheet,
	sheetOpen: sheetOpenRef,
	sheetKey: sheetKeyRef,
	sheetOpener: sheetOpenerRef,
	shownKey,
	sheetTitle: sheetTitleEl,
	sheetTools: sheetToolsEl,
	sheetBody: sheetBodyEl,
	say,
	tuckAway,
	get body() {
		return bodyLeftNow == null ? null : { left: bodyLeftNow };
	},
	setFloats(f) {
		floats = { count: Math.max(0, f.count), overflow: Math.max(0, f.overflow) };
	},
	onTuck(fn) {
		tuckers.add(fn);
		return () => {
			tuckers.delete(fn);
		};
	},
	cap: capEl,
	row: rowEl,
	cluster: clusterEl,
	bellButton: bellEl,
	menuButton: menuEl,
	annButton: annEl,
	homeButton: homeEl,
	sideMenuButton: sideEl,
	floorButton: floorEl,
	setCapFlag(name: VCapFlag, on: boolean) {
		if (capEl.value) flag(capEl.value, name, on);
		// 動きを減らす設定では参加者のボタンが一度に戻る。次のコマまで待たずに場所を空ける。
		if (name === 'off-fire' && !on) fit();
	},
	fit: () => fit(),
};
provide(V_CHROME, api);

// 親（virtual.vue）は V_CHROME を inject できない（V_CHROME の持ち主の親なので）。階の札は扉のあとの焦点の戻し先として、
// ＋ は追加メニュー（Task 30。開くと × に回る・aria-expanded）が、⋯ はメニューから開いたページを並べる画面（Task 29）の
// 閉じたあとのフォーカスの戻し先として使うので見せる
defineExpose({ floorButton: floorEl, postButton: postEl, menuButton: menuEl, islandBusy });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 絵だけのボタンの基本（モック index.html 83〜85・91・99〜102 行。共有の mixin） */
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* 起動の間は浮かぶ通知も隠す（モック 70 行。#v-chrome ごと隠すのは virtual.vue） */
:global(html.booting) .notify-float { opacity: 0 !important; pointer-events: none !important; }

/* 読みやすさの調整（モック 87・88 行の .notify-island・.lc-cap の分） */
.notify-island, .lc-cap { @include g.readability-ink-dim; @include g.readability-text-shadow; }

/* 右上の砂時計の既定の中身（モック 109・111・118・120・121・169 行）。動いている間（.live）の札は VFocusTimer が描く。
   並びの中の .live の幅の規則（110・115・230・250 行）は並びの規則なので、ここに素の名前で写す（fit が .live の幅を測る） */
.focus-btn { position: relative; overflow: hidden; transition: width .45s cubic-bezier(.2,.8,.2,1), padding .45s, background .3s; }
.top-right :global(.focus-btn.live) { width: auto; min-width: 42px; padding: 0 13px 0 11px; display: flex; gap: 7px; border-radius: 999px; background: rgba(40,26,14,.5); border-color: rgba(255,207,138,.4); }
.focus-btn :global(.ti) { transition: transform .6s ease; }
.top-right :global(.focus-btn.live)[aria-expanded="true"] { width: 42px; min-width: 42px; padding: 0; display: grid; }
.focus-btn-time { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: .03em; display: none; }
.focus-btn-bar { position: absolute; left: 10px; right: 10px; bottom: 5px; height: 2px; border-radius: 1px; background: rgba(255,255,255,.12); display: none; }
.focus-btn-bar::after { content: ''; position: absolute; inset: 0; width: calc(var(--p, 0) * 100%); border-radius: inherit; background: linear-gradient(90deg, #ffcf8a, #ff9a55); box-shadow: 0 0 6px rgba(255,160,80,.8); }
@media (prefers-reduced-motion: reduce) { .focus-btn { transition: none; } }

/* 右上のボタンの並び（鐘・音・メニュー。モック 198〜204 行）。並びの中のボタンは口の中身（砂時計）も含めて素の名前 .icon-btn で引く */
.top-right { position: absolute; right: max(16px, env(safe-area-inset-right)); top: max(16px, env(safe-area-inset-top)); display: flex; gap: var(--cap-gap, 8px); }
.top-right :global(.icon-btn) { flex-shrink: 1; min-width: 0; }
.top-right :global(.icon-btn) { width: 42px; height: 42px; background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), rgba(14,18,28,.38); -webkit-backdrop-filter: blur(14px) saturate(1.4); backdrop-filter: blur(14px) saturate(1.4); }
.bell { position: relative; }
.bell-badge { position: absolute; right: -3px; top: -3px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: linear-gradient(180deg, #ffb35c, #ff7a3a); color: #2a1206; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; box-shadow: 0 0 12px rgba(255,140,60,.7); }
.bell-badge[hidden] { display: none; }

/* 届いた通知の島（右上の並びの後ろから垂れ下がるひと続きのガラス。モック 206〜222 行）。
   位置は並びと同じ所から余白 5px（CAP_PAD）だけ外へ。大きさ・透明度・輪郭は draw が書く */
.chrome > .notify-island { position: absolute; right: calc(max(16px, env(safe-area-inset-right)) - 5px); top: calc(max(16px, env(safe-area-inset-top)) - 5px); width: 0; height: 0; opacity: 0; pointer-events: none; color: var(--ink); }
.ni-glass { background: linear-gradient(170deg, rgba(255,255,255,calc(.13 * var(--rd-sheen,1))), rgba(255,255,255,calc(.04 * var(--rd-sheen,1))) 46%, rgba(255,214,170,calc(.05 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), rgba(14,18,28,.3); -webkit-backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.5); backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.5); }
.ni-glass { position: absolute; inset: 0; pointer-events: none; }
/* 開いている間は、島の上を押しても景色へ抜けない（輪郭の外は clip-path で押せない） */
.notify-island.open .ni-glass { pointer-events: auto; }
/* 板は画面の下まで伸びるので、ページの点や＋より上に重ねる。カプセルの中身（ボタン）はさらにその上 */
.chrome > .notify-island { z-index: 1; }
.chrome > .top-right, .chrome > .lc-cap { z-index: 2; }
.ni-edge { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.ni-shadow { fill: rgba(0,0,0,.4); }
.ni-line { fill: none; stroke: url(#ni-line-grad); stroke-width: 2; }
/* 浮かぶ通知の入れ物（中のカードと「ほか N 件」は Task 20） */
.notify-float { position: absolute; right: 6px; top: 58px; width: 318px; height: 0; }
.notify-float.hush > * { opacity: 0; pointer-events: none; transition-delay: 0s; }
/* 島が灯っている間は、ボタンそれぞれのガラスを消して島の帯に溶かす（モック 231〜234 行）。
   並びはいつも joined なので、ぼかしは none にする（blur(0px) でも none でなければ、ボタンごとに後ろを読み直す合成の面が毎コマ残る。2026-12-10） */
.top-right :global(.icon-btn) { transition: background .25s, border-color .25s, box-shadow .25s, transform .2s; }
.top-right.joined :global(.icon-btn) { background: transparent; border-color: transparent; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
.top-right.joined :global(.icon-btn):hover { background: rgba(255,255,255,.1); }
/* カプセルのナビ：見えているボタンの間に細い区切り（placeSeps が置く）。板を開いているボタン（aria-expanded）は柔らかい灯り（モック 235〜239 行） */
.top-right > .cap-sep { position: absolute; top: 50%; width: 1px; height: 18px; margin-top: -9px; border-radius: 1px; background: rgba(255,255,255,.14); pointer-events: none; }
.top-right.joined :global(.focus-btn.live) { background: rgba(255,186,120,.12); border-color: transparent; }
.top-right.joined :global(.icon-btn)[aria-expanded="true"] { background: rgba(255,255,255,.14); }
/* 焚き火へ戻る：焚き火のページでは幅 0。ほかのページへ行くと、伸びて灯る（並びの間の 8px も一緒に出し入れする。モック 240〜245 行） */
.top-right .cap-home { width: 0; margin-right: calc(-1 * var(--cap-gap, 8px)); border: 0; opacity: 0; overflow: hidden; transition: width .38s cubic-bezier(.2,.8,.2,1), margin-right .38s cubic-bezier(.2,.8,.2,1), opacity .38s cubic-bezier(.2,.8,.2,1), background .25s; }
.top-right.away .cap-home { width: 42px; margin-right: 0; opacity: 1; }
.top-right .cap-home :global(.ti) { color: #ffc993; text-shadow: 0 0 10px rgba(255,150,70,.55); }
.top-right.calm .cap-home { transition: opacity .15s ease; }
@media (prefers-reduced-motion: reduce) { .top-right .cap-home { transition: opacity .15s ease; } }
/* 狭い画面で、カプセルが左上に重なるときは、ボタンを詰める（モック 246〜250 行） */
.top-right.tight :global(.icon-btn) { height: 38px; }
/* 伸び縮みする 2 つ（焚き火へ戻る・お知らせ）は、出ている間だけ 38px（隠れている間は幅 0 のまま） */
.top-right.tight :global(.icon-btn):not(.cap-home, .cap-ann) { width: 38px; }
.top-right.tight.away .cap-home { width: 38px; }
.top-right.tight :global(.focus-btn.live) { width: auto; padding: 0 11px 0 9px; }
/* 何もしていない間は、閉じたカプセルもボタンと一緒に薄れる（モック 252・253 行） */
.chrome > .notify-island { transition: opacity .6s ease; }
.chrome.idle > .notify-island:not(.open) { opacity: 0 !important; }
/* お知らせ：全部読んだら、鐘の左に伸びて出る（焚き火へ戻ると同じ動き。こちらは左の 8px を出し入れする。モック 255〜260 行） */
.top-right .cap-ann { width: 0; margin-left: calc(-1 * var(--cap-gap, 8px)); border: 0; opacity: 0; overflow: hidden; transition: width .38s cubic-bezier(.2,.8,.2,1), margin-left .38s cubic-bezier(.2,.8,.2,1), opacity .38s cubic-bezier(.2,.8,.2,1), background .25s; }
.top-right.ann .cap-ann { width: 42px; margin-left: 0; opacity: 1; }
.top-right.tight.ann .cap-ann { width: 38px; }
.top-right.calm .cap-ann { transition: opacity .15s ease; }
@media (prefers-reduced-motion: reduce) { .top-right .cap-ann { transition: opacity .15s ease; } }
.top-right.joined .cap-ann[aria-expanded="true"] { background: rgba(255,255,255,.14); }
/* 操作の知らせ（トーストの代わり）。頭のすぐ下の 1 行（長ければ折り返す）。字は胴が伸びてから現れ、引っ込むときは先に薄れる。
   知らせが出入りすると、下の板や浮かぶ通知は胴の伸び縮みと同じ速さでずれる（モック 264〜268 行） */
.ni-say { position: absolute; right: 6px; top: 58px; box-sizing: border-box; padding: 2px 14px 11px; text-align: center; font-size: 13px; line-height: 1.5; color: var(--ink); word-break: auto-phrase; text-wrap: balance; opacity: 0; pointer-events: none; transition: opacity .14s ease; }
.ni-say.on { opacity: 1; transition: opacity .22s ease .1s; }
.notify-float, .ni-sheet { transition: top .32s cubic-bezier(.2,.8,.2,1); }
@media (prefers-reduced-motion: reduce) { .ni-say, .ni-say.on { transition: opacity .15s ease; } .notify-float, .ni-sheet { transition: none; } }
/* 板（島の胴の中）。頭の行に題と、× の左のボタン。中身は頼んだ側が描く（モック 269〜284 行） */
.ni-sheet { position: absolute; right: 6px; top: 58px; width: 318px; display: grid; grid-template-rows: 46px minmax(0, 1fr); grid-template-columns: minmax(0, 1fr); opacity: 0; pointer-events: none; }
.ni-sheet[hidden] { display: none; }
.ni-sheet.on { pointer-events: auto; }
.ns-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 6px 0 12px; }
/* 板を開いたボタンそのものが × になる（モック 272〜276 行。_v-glass.scss の morph と同じ値）。
   × は openSheet が足す素の名前の絵（icons.ts）で、開くボタンは口の中身（砂時計）もありうるので、並びの中を素の名前で引く。
   :where で包み、詳しさはモックの .morph > .ti と同じにする */
:where(.top-right) :global(.morph) > :global(.ti) { grid-area: 1 / 1; transition: opacity .2s ease, transform .3s cubic-bezier(.2,.8,.2,1); }
:where(.top-right) :global(.morph) > :global(.morph-x) { opacity: 0; transform: rotate(-90deg) scale(.6); }
:where(.top-right) :global(.morph)[aria-expanded="true"] > :global(.ti):not(:global(.morph-x)) { opacity: 0; transform: rotate(90deg) scale(.6); }
:where(.top-right) :global(.morph)[aria-expanded="true"] > :global(.morph-x) { opacity: 1; transform: none; }
:where(.top-right) :global(.morph)[aria-expanded="true"] > .bell-badge { opacity: 0; }
.ns-tools { display: flex; align-items: center; gap: 4px; }
.ns-tools :global(.icon-btn)[aria-pressed="true"], .ns-tools :global(.icon-btn)[aria-expanded="true"] { background: rgba(255,255,255,.14); color: #ffd9a8; }
.ns-head h2 { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: .04em; }
.ns-rows { min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; mask-image: linear-gradient(#000 calc(100% - 14px), transparent); }
.ns-rows::-webkit-scrollbar { display: none; }
/* 中身が自分で送る板（通知の一覧）：頭の行の下を、そのまま中身に渡す */
.ns-rows.bare { overflow: hidden; display: grid; mask-image: none; -webkit-mask-image: none; }

/* 常に出すボタン：3 秒操作がないと 600ms で消える（モック 718〜722 行）。ページの点と＋は、ほかの部品の素の名前で引く */
.top-left { position: absolute; }
.menu-btn { position: relative; }
.chrome > .top-left, .chrome > .top-right, .chrome > :global(.page-dots) { transition: opacity .6s ease; }
.chrome.idle > .top-left, .chrome.idle > .top-right, .chrome.idle > :global(.page-dots), .chrome.idle > :global(.post-btn) { opacity: 0; pointer-events: none; }

/* 右下の ＋（記録する。モック 693〜697・721・930〜933 行）。狭い画面で入力バーの上へ上げる raised・しまう tucked は、モックでも付ける所がない（値だけ写す） */
.post-btn { position: absolute; right: max(16px, env(safe-area-inset-right)); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 30px); width: 54px !important; height: 54px !important; background: linear-gradient(180deg, color-mix(in srgb, var(--theme-accent) 40%, transparent), color-mix(in srgb, var(--theme-accent) 22%, transparent)) !important; border-color: color-mix(in srgb, var(--theme-accent) 60%, transparent) !important; box-shadow: 0 0 22px color-mix(in srgb, var(--theme-accent) 32%, transparent), inset 0 1px 0 rgba(255,255,255,.3); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); }
.post-btn :global(.ti) { font-size: 24px !important; }
.post-btn.raised { bottom: calc(max(14px, env(safe-area-inset-bottom)) + 136px); }
.post-btn { transition: bottom .35s cubic-bezier(.2,.8,.2,1), opacity .6s ease, transform .45s cubic-bezier(.2,.8,.2,1); }
.post-btn.tucked, .post-btn.on-fire { opacity: 0; transform: scale(.6); pointer-events: none; }
.chrome > .post-btn { z-index: 4; }
.post-btn :global(.ti) { transition: transform .22s cubic-bezier(.2,0,0,1); }
.post-btn[aria-expanded="true"] :global(.ti) { transform: rotate(45deg); }
/* PC：板のすぐ右に置くとき（placePost が #v-chrome に data-post-placed と --post-left・--post-bottom を書く。入りきらないときは書かず、右下の角のまま）。
   上げる印（raised）の間は、今どおりの高さを使う。ページを替える間は、今の bottom と同じ時間と曲線で滑らかに動く */
.chrome[data-post-placed] > .post-btn { right: auto; left: var(--post-left); transition: left .35s cubic-bezier(.2,.8,.2,1), bottom .35s cubic-bezier(.2,.8,.2,1), opacity .6s ease, transform .45s cubic-bezier(.2,.8,.2,1); }
.chrome[data-post-placed] > .post-btn:not(.raised) { bottom: var(--post-bottom); }

/* 左上のカプセル（≡｜階の札｜人の所。モック 727・735〜741 行）。箱は透明で押せず、大きさは左上の島（Task 18）が書く。
   左上のカプセルの高さは、右上のカプセル（ボタン＋上下 5px）とそろえる：ふだん 52px（行 50＋縁の線の内側 1×2）、右上を 38px に詰めたときは 48px */
.chrome > .lc-cap { left: calc(max(16px, env(safe-area-inset-left)) - 5px); top: calc(max(16px, env(safe-area-inset-top)) - 5px); width: 0; height: 0; pointer-events: none; color: var(--ink); }
.lc-row { position: absolute; left: 1px; top: 1px; z-index: 1; display: flex; align-items: center; width: max-content; height: 50px; padding: 0 4px; pointer-events: auto; }
.lc-cap.tight .lc-row { height: 46px; }
.lc-cap.tight .lc-row > :global(.icon-btn) { width: 38px; height: 38px; }
.lc-cap :global(.icon-btn) { width: 42px; height: 42px; flex: none; background: transparent; border-color: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; }
.lc-cap :global(.icon-btn):hover { background: rgba(255,255,255,.1); }
.lc-sep { flex: none; width: 1px; height: 18px; margin: 0 3.5px; border-radius: 1px; background: rgba(255,255,255,.14); transition: opacity .38s ease, margin .38s cubic-bezier(.2,.8,.2,1), width .38s cubic-bezier(.2,.8,.2,1); }
/* 階の札（フロアの設計 5.1。モック 764〜779 行）：≡ と人の数の間。絵（ti-elevator）と「1F ラウンジ」。開いている間は絵が × に変わる。
   混んだら名前を外して「1F」だけ（.short。fit） */
.lc-floor { flex: none; position: relative; display: flex; align-items: center; gap: 7px; height: 42px; padding: 0 13px 0 10px; border: 0; border-radius: 999px; background: transparent; color: var(--ink); font: inherit; font-size: 13.5px; cursor: pointer; white-space: nowrap; transition: background .2s; }
.lc-floor:hover { background: rgba(255,255,255,.1); }
.lc-floor[aria-expanded="true"] { background: rgba(255,255,255,.14); }
.lc-floor:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
/* 右上と揃えて詰めるときは、札の余白も少し詰める（390 の縦向きで、2 桁の人の数を残すため） */
.lc-cap.tight .lc-floor { height: 38px; gap: 5px; padding: 0 10px 0 8px; }
.lc-floor-ic { display: grid; place-items: center; width: 18px; height: 18px; font-size: 18px; }
.lc-floor-ic > :global(.ti) { grid-area: 1 / 1; transition: opacity .2s ease, transform .3s cubic-bezier(.2,.8,.2,1); }
.lc-floor-x { opacity: 0; transform: rotate(-90deg) scale(.6); }
.lc-floor[aria-expanded="true"] .lc-floor-ic > :global(.ti):not(.lc-floor-x) { opacity: 0; transform: rotate(90deg) scale(.6); }
.lc-floor[aria-expanded="true"] .lc-floor-x { opacity: 1; transform: none; }
.lc-floor-name { display: inline-flex; align-items: baseline; transition: opacity .16s ease; }
.lc-floor-name.swap { opacity: 0; }
.lc-floor-no { letter-spacing: .03em; }
.lc-floor-word { max-width: 155px; margin-left: 5px; overflow: hidden; font-weight: 600; letter-spacing: .04em; transition: max-width .3s cubic-bezier(.2,.8,.2,1), margin .3s cubic-bezier(.2,.8,.2,1), opacity .2s ease; }
.lc-cap.short .lc-floor-word { max-width: 0; margin-left: 0; opacity: 0; }

/* 端末の回転中だけ、前の画面幅からの補間を止める。 */
.chrome.resizing .lc-row *,
.chrome.resizing .top-right :is(.cap-home, .cap-ann) { transition-property: opacity; }

/* 小さい端末でも残り時間と階番号は残し、それぞれの絵だけを省く。 */
@media (max-width: 480px) {
	.top-right.joined :global(.focus-btn.live):not([aria-expanded="true"]) {
		flex-shrink: 0; width: auto; min-width: 48px; padding: 0 5px; justify-content: center;
		:global(.ti) { display: none; }
		:global(.focus-btn-time) { font-size: 12px; }
	}
}
@media (max-width: 380px) {
	.lc-cap.short .lc-floor { min-width: 34px; padding: 0 4px; justify-content: center; }
	.lc-cap.short .lc-floor:not([aria-expanded="true"]) .lc-floor-ic,
	.lc-cap.short .lc-floor[aria-expanded="true"] .lc-floor-name { display: none; }
	.lc-cap.short .lc-floor-sep { margin-inline: 1.5px; }
}

/* 左メニューを開いている間（と縮み終わるまで）、左上の島は幕より手前に上がる（モック 926 行。lifted は Task 18 が setCapFlag で付ける） */
.chrome > .lc-cap.lifted { z-index: 5; }
@media (prefers-reduced-motion: reduce) {
	/* モック 928 行（人の所は Task 18） */
	.chrome > .lc-cap, .lc-sep { transition-property: opacity; transition-duration: .2s; }
	/* モック 949 行 */
	.post-btn :global(.ti), :where(.top-right) :global(.morph) > :global(.ti), .lc-floor-ic > :global(.ti) { transition: opacity .15s; }
}

/* 景色の空いた所を軽く押すと、まわりの要素を隠す（設計 4.7。モック 951〜955 行。html の class は後の課題が付ける）。
   新しい通知の島が出ている間は右上も出す */
:global(html.chrome-hidden) .chrome > .top-left,
:global(html.chrome-hidden) .chrome > :global(.page-dots),
:global(html.chrome-hidden) .chrome > :global(.post-btn),
:global(html.chrome-hidden) .chrome:not(:has(> .notify-island.open)) > .top-right,
:global(html.chrome-hidden) .chrome > .notify-island:not(.open) { opacity: 0 !important; pointer-events: none !important; }
:global(html.chrome-quick) .chrome > .top-left,
:global(html.chrome-quick) .chrome > .top-right,
:global(html.chrome-quick) .chrome > :global(.page-dots),
:global(html.chrome-quick) .chrome > :global(.post-btn),
:global(html.chrome-quick) .chrome > .notify-island { transition-duration: .25s !important; }
/* 階を移る間は、浮かぶ通知も扉の奥に隠れる（モック 960〜962 行の .notify-float の分） */
:global(html.in-elevator) .notify-float { opacity: 0 !important; pointer-events: none !important; transition: opacity .3s ease !important; }

/* 「ガラスのぼかし」を切ったとき（モック 476〜478 行の .ni-glass・.post-btn の分。.icon-btn の分は mixin）。
   モック 479 行の「並びのボタンの地を消す」は写さない（2026-12-10）。ここでは並びの .top-right.joined :global(.icon-btn)（0,3,0）が
   mixin の no-blur の地（0,2,1）にもともと勝つので要らず、写すと詳しさ（0,4,1）で乗せたとき・開いている間・動いている砂時計の地まで消してしまう */
:global(html.no-blur) .ni-glass { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
:global(html.no-blur) .ni-glass { background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), linear-gradient(160deg, rgba(40,46,60,.86), rgba(18,22,32,.84)); }
:global(html.no-blur) .post-btn { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
</style>
