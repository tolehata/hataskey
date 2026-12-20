<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
階を移る操作盤（フロアの設計 5.1・5.2・5.9。モック ui/elevator-panel.js 全部の写し）。
左上のカプセルの札（VChrome の floorButton）を押すと、左上の島（V_LEFT_ISLAND）の胴が伸びて、この板が出る。開き閉めは virtual.vue が toggle を呼ぶ。
真鍮の板（細い筋とねじ）に小さな針の階数計、丸いボタン 3 つ（上から屋上・書斎・ラウンジ）。いまいる階の数字だけ琥珀色に灯る。
押すと沈んで行き先の数字が灯り、320ms で胴を閉じてから pick を知らせる（virtual.vue が goFloor を呼ぶ）。
2F に入れないときは「2」に鍵と沈んだ色。押せるまま（押すと理由が出る）で、板の中に鍵の絵と理由。
札は開いている間 × に変わる（板に別の × は置かない）。閉じるのは札・Esc・外を押す。開いたら今の階のボタンにフォーカス、閉じたら札へ戻す。
板の中の一行は、鍵の理由のほか、読み込みに失敗したときの知らせ（showNotice）と、動きを減らす設定で扉を出さずに待つ間の
「移動しています…」（showStatus。その間はボタンを押せない）にも使う。
板は左上の島の胴の置き場（モックの板の根 .ev-panel そのもの）に Teleport で描く。針の角度と琥珀の灯りを扉の階数計に合わせる。
要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<Teleport v-if="panelEl" :to="panelEl">
	<div ref="innerEl" :class="c('ev-inner')">
		<div :class="c('ev-plate')">
			<!-- 扉と同じ琺瑯の階数計。針は現在階、選択中の数字は行き先を示す -->
			<svg :class="c('ev-dial')" viewBox="0 0 120 64" aria-hidden="true">
				<path :class="c('ev-dial-arc')" d="M8 62 A52 52 0 0 1 112 62"/>
				<path :class="c('ev-dial-inner')" d="M13 60 A47 47 0 0 1 107 60 M38 60 A22 22 0 0 1 82 60"/>
				<line v-for="mark in MINOR_TICKS" :key="`mark-${mark}`" :class="c('ev-dial-minor')" x1="60" y1="12" x2="60" :y2="mark % 5 === 0 ? 16 : 14" :transform="`rotate(${mark * 6.4} 60 60)`"/>
				<line v-for="tickAngle in DIAL_ANGLE" :key="tickAngle" :class="c('ev-dial-tick')" x1="60" y1="10" x2="60" y2="15" :transform="`rotate(${tickAngle} 60 60)`"/>
				<text
					v-for="n in 3" :key="`floor-${n}`"
					:class="c('ev-dial-num')"
					:data-lit="n === (lit ?? floor)"
					:x="60 + (n - 2) * 31" :y="n === 2 ? 31 : 51" text-anchor="middle"
				>{{ n }}</text>
				<path :class="c('ev-dial-base')" d="M6 61 H114"/>
				<line :class="c('ev-needle')" x1="60" y1="60" x2="60" y2="36" :style="{ transform: `rotate(${DIAL_ANGLE[floor]}deg)` }"/>
				<circle :class="c('ev-dial-hub')" cx="60" cy="60" r="4.2"/>
			</svg>
			<div :class="c('ev-rows')">
				<template v-for="n in ORDER" :key="n">
					<button
						:ref="el => setButton(n, el)"
						type="button"
						:class="buttonClass(n)"
						:data-floor="n"
						:aria-label="buttonLabel(n)"
						:aria-current="n === floor ? 'true' : undefined"
						:aria-disabled="busy == null ? undefined : busy"
						@click="press(n)"
					>
						<span :class="c('ev-num')" aria-hidden="true">{{ n }}</span>
						<i v-if="n === 2" class="ti ti-lock" :class="c('ev-lock')" aria-hidden="true"></i>
					</button>
					<span :class="c('ev-name')" aria-hidden="true">{{ floorWord(n) }}</span>
				</template>
			</div>
		</div>
		<p :class="c('ev-locked')" role="status" :hidden="!msgShown">
			<i :class="`ti ti-${msgIcon}`" aria-hidden="true"></i>
			<span>{{ msgText }}</span>
		</p>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, useCssModule, useTemplateRef, watch } from 'vue';
import { canEnter } from '../logic/floors.js';
import { escStack } from '../esc.js';
import { setExpanded } from '../world/icons.js';
import { V_CHROME, V_LEFT_ISLAND } from '../inject.js';
import { preloadFloor } from '../logic/floor-modules.js';
import { DIAL_ANGLE, floorWord } from './floor-display.js';
import type { VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	/** いまいる階（着いたときに変わる） */
	floor: VFloor;
	/** 2F に入れるか（入れないと「2」に鍵） */
	upperAllowed: boolean;
	/** 動きを減らす設定（針・ボタンの動きを止め、開いたらすぐフォーカス） */
	calm?: boolean;
	/** 扉が動いている間など、札を押しても開かないとき true */
	blocked?: boolean;
}>(), { calm: false, blocked: false });

const emit = defineEmits<{
	/** 行き先を選んだ（胴を閉じたあと） */
	pick: [to: VFloor];
}>();

const T = computed(() => i18n.ts._hata._uiV.elevator);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** モジュールの class と素の名前を一緒に付け外しする */
function flag(el: Element, name: string, on: boolean) {
	el.classList.toggle(name, on);
	const m = css[name];
	if (m) el.classList.toggle(m, on);
}

/** 押してから胴を閉じるまで（押した数字が灯るのを見せてから、扉を主役にする） */
const PICK_MS = 320;
/** 板の幅と、胴の内側の余白 */
const PLATE_W = 168;
const PAD = 12;
/** 操作盤は最上階から並べる */
const ORDER = [3, 2, 1] as const;
const MINOR_TICKS = Array.from({ length: 25 }, (_, i) => i - 12).filter(i => i % 10 !== 0);

const chrome = inject(V_CHROME, null);
const island = inject(V_LEFT_ISLAND, null);

/** 板の置き場（左上の島の胴の中）。島が入る前に頼んでも、入ったときに作られる。calm は起動のときに決まり、変わらないので一度だけ読む */
const leftPanel = island?.panel('panel', {
	class: [...c('ev-panel'), ...(props.calm ? c('calm') : [])],
	attrs: { id: 'elevator-panel', role: 'dialog', 'aria-label': T.value.label },
	bottom: 16,
	exclusive: true,
	onEvict: () => close({ quiet: true }),
}) ?? null;
const panelEl = computed(() => leftPanel?.el.value ?? null);
const innerEl = useTemplateRef<HTMLElement>('innerEl');
const buttons = new Map<VFloor, HTMLButtonElement>();

function setButton(n: VFloor, el: unknown) {
	if (el instanceof HTMLButtonElement) buttons.set(n, el);
	else buttons.delete(n);
}

const isOpen = ref(false);
/** 押した行き先が灯っている間（胴を閉じるまで） */
let picking = false;
/** 押した行き先（次に映し直すまで灯ったまま。しまう間も灯っている） */
const lit = ref<VFloor | null>(null);
/** 「移動しています…」の間（ボタンを押せない）。null は一度も切り替えていない（aria-disabled を付けない） */
const busy = ref<boolean | null>(null);

// 板の中の一行（種類は lock・notice・status。ロールが戻ったときに消すのは鍵の理由だけ）
const msgShown = ref(false);
const msgIcon = ref('lock');
const msgText = ref(T.value.locked);
let msgKind: 'lock' | 'notice' | 'status' | null = null;

const locked = computed(() => !canEnter(2, { upperRole: props.upperAllowed }));

function buttonClass(n: VFloor): string[] {
	return [
		...c('ev-btn'),
		...(n === props.floor ? c('here') : []),
		...(n === 2 && locked.value ? c('locked') : []),
		...(lit.value === n ? c('lit') : []),
	];
}

function buttonLabel(n: VFloor): string {
	return n === 2 && locked.value ? T.value.lockedLabel : `${n}F ${floorWord(n)}`;
}

/** 板の中の一行を書き換えて見せる */
function setMsg(icon: string, text: string) {
	msgKind = icon === 'lock' ? 'lock' : icon === 'elevator' ? 'status' : 'notice';
	msgIcon.value = icon;
	msgText.value = text;
	msgShown.value = true;
}

/** いまの階・ロールを映す（開くたび・着いたとき・ロールが変わったとき・扉が開き切ったとき）。灯り・針・名前は props から映るので、押した灯りを消す */
function refresh() {
	if (!picking) lit.value = null;
	if (!locked.value && msgShown.value && msgKind === 'lock') {
		msgShown.value = false;
		resize();
	}
}

watch(() => props.floor, refresh);
watch(locked, refresh);

/** 鍵の付いた「2」を押した：板の中に理由を出す */
function showLocked() {
	setMsg('lock', T.value.locked);
	resize();
}

function setBusy(on: boolean) {
	busy.value = on;
	if (panelEl.value) flag(panelEl.value, 'busy', on);
}

/** 読み込みに失敗して元の階に戻ったときの知らせ。板を開いて見せる（閉じるのはいつもと同じ） */
function showNotice(text: string) {
	setBusy(false);
	if (!isOpen.value) open({ force: true });
	setMsg('alert-circle', text);
	resize();
}

/** 動きを減らす設定で、扉を出さずに待つ間の一行（その間はボタンを押せない）。null で消して閉じる（出していなければ何もしない） */
function showStatus(text: string | null) {
	if (text == null) {
		if (!busy.value) return;
		setBusy(false);
		if (isOpen.value) {
			msgShown.value = false;
			close({ quiet: true });
		}
		return;
	}
	setBusy(true);
	if (!isOpen.value) open({ force: true, keepFocus: true });
	setMsg('elevator', text);
	resize();
}

function focusCurrent() {
	(buttons.get(props.floor) ?? buttons.get(2))?.focus({ preventScroll: true });
}

let pickTimer: number | null = null;
let focusTimer: number | null = null;
let focusFrame: number | null = null;

function press(to: VFloor) {
	if (picking || props.blocked || busy.value) return;
	if (to === props.floor) return;
	if (to === 2 && locked.value) {
		showLocked();
		return;
	}
	picking = true;
	// 押した階が点灯している間にコードの読み込みだけを始める。
	void preloadFloor(to);
	msgShown.value = false;
	lit.value = to;
	pickTimer = window.setTimeout(() => {
		pickTimer = null;
		picking = false;
		close({ restore: true });
		emit('pick', to);
	}, PICK_MS);
}

/** 胴に出したい大きさ（中身の高さは描いたあとの板） */
function size() {
	return { w: PLATE_W + PAD * 2, h: (innerEl.value?.offsetHeight ?? 0) + PAD * 2 };
}

/** 一行が出た・消えたら、描けてから胴の高さを合わせ直す */
function resize() {
	if (!isOpen.value) return;
	leftPanel?.want(size());
	void nextTick(() => {
		if (isOpen.value) leftPanel?.want(size());
	});
}

/** force：扉が動いている間でも開く（知らせ・待つ間の一行）。keepFocus：フォーカスを動かさない */
function open({ force = false, keepFocus = false } = {}) {
	if (isOpen.value || !leftPanel || !panelEl.value || (!force && props.blocked)) return;
	isOpen.value = true;
	msgShown.value = false;
	refresh();
	resize();
	const btn = chrome?.floorButton.value;
	if (btn) setExpanded(btn, true);
	escStack.open('elevator', () => close({ restore: true }));
	// 島が伸びて中身が見えてから、今の階のボタンへ。胴が押せて（inert が外れて）、見えて（.on。隠れている間はフォーカスを受けない）から。
	// コマが遅い端末でも外さないよう、220ms のあとは毎コマ確かめる
	if (!keepFocus) focusTimer = window.setTimeout(() => focusWhenReady(0), props.calm ? 0 : 220);
}

function focusWhenReady(tries: number) {
	focusTimer = null;
	focusFrame = null;
	if (!isOpen.value) return;
	const root = panelEl.value;
	if (root && (root.inert || !root.classList.contains('on')) && tries < 90) focusFrame = window.requestAnimationFrame(() => focusWhenReady(tries + 1));
	else focusCurrent();
}

/** restore：札・Esc で閉じたら札にフォーカスを戻す。quiet：ほかのもの（左メニュー・人の一覧）を開いた・外を押した */
function close({ restore = false, quiet = false } = {}) {
	if (!isOpen.value) return;
	isOpen.value = false;
	leftPanel?.want(null);
	const btn = chrome?.floorButton.value;
	if (btn) setExpanded(btn, false);
	escStack.close('elevator');
	if (btn && !quiet && (restore || panelEl.value?.contains(window.document.activeElement))) btn.focus({ preventScroll: true });
}

/** 札を押した */
function toggle() {
	if (isOpen.value) close({ restore: true });
	else open();
}

/** 外を押したら閉じる（カプセルの中は、それぞれの押し方で） */
function onPointerDownOutside(ev: PointerEvent) {
	if (!isOpen.value || !(ev.target instanceof Node)) return;
	if (chrome?.cap.value?.contains(ev.target)) return;
	close({ quiet: true });
}

onMounted(() => {
	window.addEventListener('pointerdown', onPointerDownOutside, true);
});

onBeforeUnmount(() => {
	window.removeEventListener('pointerdown', onPointerDownOutside, true);
	for (const t of [pickTimer, focusTimer]) if (t != null) window.clearTimeout(t);
	if (focusFrame != null) window.cancelAnimationFrame(focusFrame);
	if (isOpen.value) {
		isOpen.value = false;
		escStack.close('elevator');
		const btn = chrome?.floorButton.value;
		if (btn) setExpanded(btn, false);
	}
});

onUnmounted(() => {
	// 置き場の中の描いたもの（Teleport）が外れてから返す
	leftPanel?.dispose();
});

defineExpose({ toggle, open, close, refresh, showNotice, showStatus });
</script>

<style lang="scss" module>
/* 扉と同じ真鍮と琺瑯。現在階には点灯に加えて名前の下に印を入れる。 */
.ev-panel { padding: 12px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
.ev-panel::-webkit-scrollbar { display: none; }
.ev-inner { width: 168px; }
.ev-plate {
	position: relative;
	box-sizing: border-box;
	width: 100%;
	padding: 10px 14px 16px;
	border-radius: 14px;
	color: #22170f;
	background:
		radial-gradient(ellipse at 32% 0%, #fff4d340, transparent 55%),
		repeating-linear-gradient(94deg, #fffbe612 0 1px, transparent 1px 2px, #37200f12 2px 3px, transparent 3px 5px),
		linear-gradient(110deg, #986536, #e7c688 23%, #c1945c 62%, #dab57c 87%, #ac7745);
	box-shadow:
		inset 0 1px #fff2d6bd, inset 0 -2px #3a260ebd, inset 0 0 0 2px #543a1659,
		inset 0 0 0 4px #f9d28f70, inset 0 0 0 5px #52341b8f, 0 3px 6px #0007;
}
.ev-dial { display: block; width: 116px; margin: 0 auto 10px; overflow: visible; }
.ev-dial-arc { fill: #152528; stroke: #604223; stroke-width: 3; }
.ev-dial-inner { fill: none; stroke: #ac8852; stroke-width: .65; }
.ev-dial-base { stroke: #815829; stroke-width: 2.5; stroke-linecap: round; }
.ev-dial-minor { stroke: #c5a470; stroke-width: .75; }
.ev-dial-tick { stroke: #ffdaa4; stroke-width: 2; }
.ev-dial-num {
	fill: #ddd4c0;
	font: 500 16px var(--font);
	font-variant-numeric: tabular-nums;
	transition: fill .18s ease;
}
.ev-dial-num[data-lit='true'] { fill: #ffbb53; font-weight: 700; }
.ev-needle {
	stroke: #f8ca84;
	stroke-width: 2.5;
	stroke-linecap: round;
	transform-origin: 60px 60px;
	transition: transform .5s cubic-bezier(.45,0,.55,1);
}
.ev-dial-hub { fill: #b9793b; stroke: #f8d494; stroke-width: 1.5; }
.ev-rows { display: grid; grid-template-columns: auto 1fr; gap: 10px; align-items: center; }
.ev-btn {
	position: relative;
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	margin: 4px;
	padding: 0;
	border: 0;
	border-radius: 50%;
	cursor: pointer;
	font: 600 19px/1 var(--font);
	color: #382514;
	background: radial-gradient(circle at 42% 30%, #fffdf2, #e7d9bb 61%, #bca077);
	box-shadow:
		0 0 0 2px #503319, 0 0 0 3px #a28151, 0 0 0 4px #ffe4a7ad,
		0 4px 5px #0009, inset 0 -2px 3px #60401a52, inset 0 1px 2px #fff;
	transition: transform .12s ease, box-shadow .12s ease;
}
.ev-btn::before {
	content: '';
	position: absolute;
	inset: -2px;
	pointer-events: none;
	border-radius: inherit;
	box-shadow: inset 0 0 0 2px #ffb846, 0 0 0 1px #57361d, inset 0 0 10px #e58506a6;
	opacity: 0;
	transition: opacity .18s ease;
}
.ev-btn.here::before, .ev-btn.lit::before { opacity: 1; }
.ev-btn:active, .ev-btn.lit {
	transform: translateY(1px) scale(.95);
	box-shadow: 0 0 0 3px #79532d, 0 0 0 4px #ffebc847, 0 1px 2px #0006, inset 0 2px 4px #60401a60;
}
.ev-btn:focus-visible { outline: 2px solid #112e35; outline-offset: 5px; }
.ev-num { transition: color .18s ease; }
.ev-btn.here .ev-num, .ev-btn.lit .ev-num { color: #793507; }
.ev-btn.here + .ev-name { font-weight: 750; }
.ev-btn.here + .ev-name::after {
	content: '';
	display: block;
	width: 15px;
	height: 2px;
	margin-top: 3px;
	background: #704017;
	box-shadow: 0 1px #f9d492;
}
.ev-lock { position: absolute; right: -6px; bottom: -6px; display: none; place-items: center; width: 20px; height: 20px; border-radius: 50%; font-size: 12px; background: #3a2a18; color: #e9d3a6; box-shadow: 0 0 0 1px rgba(255,235,200,.25), 0 1px 2px rgba(0,0,0,.4); }
.ev-btn.locked .ev-lock { display: grid; }
.ev-btn.locked { filter: saturate(.35) brightness(.88); }
.ev-name { min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.4; letter-spacing: .02em; overflow-wrap: anywhere; color: #2a1d10; text-shadow: 0 1px rgba(255,240,210,.4); }
.ev-locked { display: flex; gap: 6px; align-items: flex-start; margin: 10px 2px 0; font-size: 12px; line-height: 1.55; color: var(--ink); }
.ev-locked[hidden] { display: none; }
.ev-locked :global(.ti) { flex: none; margin-top: 2px; font-size: 14px; }
.ev-panel.calm {
	.ev-needle, .ev-dial-num, .ev-btn, .ev-btn::before, .ev-num { transition: none; }
}
/* 「移動しています…」の間は押せない（モック 971 行） */
.ev-panel.busy .ev-btn { cursor: default; }
@media (prefers-reduced-motion: reduce) {
	.ev-needle, .ev-dial-num, .ev-btn, .ev-btn::before, .ev-num { transition: none; }
}
</style>
