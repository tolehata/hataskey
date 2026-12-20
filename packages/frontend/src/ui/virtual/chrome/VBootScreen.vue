<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
扉の起動画面（フロアの設計 5.5）。モック ui/boot-screen.js の DOM と描き方、index.html の #boot の CSS の写し。
最後にいた階の、閉じた扉から始まる。字（Hataskey UI V）は出さない。ここが受け持つのは DOM だけ：描き手が立ち上がるまでの暗い地、
1.5 秒たっても暗いときの細い線の階数計、扉の下の字（上の段「UI を読み込んでいます」と、下の段の「いま組んでいるもの（景色の bootStep）と割合」）、
まぐさの階数計の外縁に左から伸びる細い暖かい線（進み）。扉とかご（3D）と起動の順番（logic/boot-sequence.js・boot-progress.js）は景色（world.js）が回し、
毎コマ bootFrame で知らせる。ここはそれを描く。'done' のコマで done を出し、外してもらう。
景色の順番は world.start から数えるので、その前（起動の前の準備・低スペックの警告を選ぶ間・チャンクの読み込み）は bootFrame が来ない。
モックの起動画面は読み込まれた時点から暗い間を数えるので、ここも部品が出た時点から、同じ順番と進みを自分でも回す（bootFrame が来たら受け渡す）。
起動の間は、景色の上のまわりを隠す（html.booting。隠す層は ui/virtual.vue の CSS）。
モックとの違い：起動できなかったときの文は、ここの字ではなく、低スペックの警告と同じ形の窓（VRendererFailed）が出す（設計 6.2）。
ここは地（扉を描く前なら暗いまま、描いたあとなら透けたまま）だけを残し、進みの読み上げをやめる。
-->

<template>
<div
	id="v-boot"
	ref="rootEl"
	:class="[$style.boot, { [$style.error]: failure != null, [$style['over-doors']]: failure?.overDoors === true }]"
	:role="failure ? undefined : 'progressbar'"
	:aria-valuemin="failure ? undefined : 0"
	:aria-valuemax="failure ? undefined : 100"
	:aria-label="failure ? undefined : i18n.ts._hata._uiV.boot.label"
	:aria-hidden="failure ? 'true' : undefined"
>
	<div ref="groundEl" :class="$style['boot-bg']"></div>
	<svg ref="svgEl" :class="$style['boot-dial']" aria-hidden="true">
		<g ref="fbEl" :class="$style['bd-fallback']">
			<path ref="fbArcEl" :class="$style['bd-line']"/>
			<line ref="fbBaseEl" :class="$style['bd-line']"/>
			<text ref="fbNum1El" :class="$style['bd-num']" text-anchor="middle">1</text>
			<text ref="fbNum2El" :class="$style['bd-num']" text-anchor="middle">2</text>
			<text ref="fbNum3El" :class="$style['bd-num']" text-anchor="middle">3</text>
			<line ref="fbNeedleEl" :class="$style['bd-needle']"/>
			<circle ref="fbHubEl" :class="$style['bd-line']"/>
		</g>
		<path ref="arcEl" :class="$style['bd-arc']" pathLength="1" stroke-dasharray="1 1"/>
	</svg>
	<div ref="noteEl" :class="$style['boot-note']">
		<p :class="$style['bn-title']">{{ i18n.ts._hata._uiV.boot.loading }}</p>
		<p :class="$style['bn-step']"><span :class="$style['bn-step-text']">{{ stepText }}</span><span ref="pctEl" :class="$style['bn-pct']">0%</span></p>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { doorwayFit } from '../logic/doorway.js';
import { createBootProgress } from '../logic/boot-progress.js';
import { createBootSequence } from '../logic/boot-sequence.js';
import { V_WORLD } from '../inject.js';
import { DIAL_ANGLE } from './floor-display.js';
import type { VBootFrame, VBootStep, VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 起動の階（最後にいた階）。bootFrame が来るまでの細い線の階数計の針に使う */
	floor: VFloor;
	/** 起動できなかった（rendererFailed）。overDoors は扉を描けたあとの失敗 */
	failure: { overDoors: boolean } | null;
}>();
const emit = defineEmits<{
	/** 起動の順番が 'done' になった（扉が開き終えた）。起動画面を外す合図 */
	(ev: 'done'): void;
}>();

/** 進みの線の半径（文字盤の半径に対して。真鍮の縁は 1.07 まで。そのすぐ外） */
const ARC_R = 1.17;
/** 文字盤の、扉の面からの手前への出（出入口の幅に対して。elevator-doors.js のまぐさの厚みと文字盤の浮き） */
const DIAL_Z = 0.0268;
/** 字・線・細い階数計が出る・消える速さ（ms） */
const EASE_MS = 220;

const world = inject(V_WORLD);
const rootEl = useTemplateRef<HTMLElement>('rootEl');
const groundEl = useTemplateRef<HTMLElement>('groundEl');
const svgEl = useTemplateRef<SVGSVGElement>('svgEl');
const fbEl = useTemplateRef<SVGGElement>('fbEl');
const fbArcEl = useTemplateRef<SVGPathElement>('fbArcEl');
const fbBaseEl = useTemplateRef<SVGLineElement>('fbBaseEl');
const fbNum1El = useTemplateRef<SVGTextElement>('fbNum1El');
const fbNum2El = useTemplateRef<SVGTextElement>('fbNum2El');
const fbNum3El = useTemplateRef<SVGTextElement>('fbNum3El');
const fbNeedleEl = useTemplateRef<SVGLineElement>('fbNeedleEl');
const fbHubEl = useTemplateRef<SVGCircleElement>('fbHubEl');
const arcEl = useTemplateRef<SVGPathElement>('arcEl');
const noteEl = useTemplateRef<HTMLElement>('noteEl');
const pctEl = useTemplateRef<HTMLElement>('pctEl');

// 最後にいた階（2F・3F を組めず 1F で始めるときは、bootFrame の floor が 1 に変わる）
const frameFloor = ref<VFloor | null>(null);
const floor = computed<VFloor>(() => frameFloor.value ?? props.floor);
// いま組んでいるもの（景色の bootStep）。景色が始まる前は、最初に立ち上げる描き手の準備
const step = ref<VBootStep>('renderer');
const stepText = computed(() => {
	const key = step.value;
	if (floor.value === 3 && (key === 'balcony' || key === 'city' || key === 'fire')) {
		return i18n.ts._hata._uiV.hataria.boot[key];
	}
	return i18n.ts._hata._uiV.boot._steps[key];
});

// ── 細い線の階数計（描き手が遅いとき）と進みの線 ──
/** 景色が渡した 3D の階数計の位置。まだなければ（描き手が立ち上がる前）扉の寸法の式から出す */
let fromDoors: { x: number; y: number; r: number } | null = null;

function fallbackGeom() {
	const W = window.innerWidth;
	const H = window.innerHeight;
	const a = W / H;
	const fit = doorwayFit({ aspect: a });
	const yd = H / W / 2 - fit.wallAbove - fit.dialDrop;
	// 文字盤は扉の面より DIAL_Z 手前にあるので、遠近の分だけ画面の真ん中から離れて大きく見える
	// （画角はカメラの組み立て camera-rig.js と同じ：横長 50°・縦長 62°）
	const port = Math.min(1, Math.max(0, (1.3 - a) / 0.7));
	const fov = (50 + 12 * port * port * (3 - 2 * port)) * Math.PI / 180;
	const k = 1 / (1 - 2 * DIAL_Z * Math.tan(fov / 2) * a);
	return { x: W / 2, y: H / 2 - yd * W * k, r: fit.dialR * W * k };
}

let laidOut = '';

function layout() {
	const svg = svgEl.value;
	const fbArc = fbArcEl.value;
	const fbBase = fbBaseEl.value;
	const fbNeedle = fbNeedleEl.value;
	const fbHub = fbHubEl.value;
	const arc = arcEl.value;
	const fbNums = [fbNum1El.value, fbNum2El.value, fbNum3El.value];
	if (!svg || !fbArc || !fbBase || !fbNeedle || !fbHub || !arc) return;
	const g = fromDoors ?? fallbackGeom();
	const key = `${window.innerWidth}|${window.innerHeight}|${g.x.toFixed(1)}|${g.y.toFixed(1)}|${g.r.toFixed(1)}|${floor.value}`;
	if (key === laidOut) return;
	laidOut = key;
	svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
	const { x, y, r } = g;
	const semi = (rr: number) => `M${(x - rr).toFixed(1)} ${y.toFixed(1)} A${rr.toFixed(1)} ${rr.toFixed(1)} 0 0 1 ${(x + rr).toFixed(1)} ${y.toFixed(1)}`;
	fbArc.setAttribute('d', semi(r));
	fbBase.setAttribute('x1', (x - r * 1.07).toFixed(1));
	fbBase.setAttribute('x2', (x + r * 1.07).toFixed(1));
	fbBase.setAttribute('y1', y.toFixed(1));
	fbBase.setAttribute('y2', y.toFixed(1));
	fbNums.forEach((t, i) => {
		if (!t) return;
		const a = DIAL_ANGLE[(i + 1) as VFloor] * Math.PI / 180;
		t.setAttribute('x', (x + Math.sin(a) * r * 0.70).toFixed(1));
		t.setAttribute('y', (y - Math.cos(a) * r * 0.70 + r * 0.12).toFixed(1));
		t.setAttribute('font-size', (r * 0.36).toFixed(1));
	});
	const na = DIAL_ANGLE[floor.value] * Math.PI / 180;
	fbNeedle.setAttribute('x1', x.toFixed(1));
	fbNeedle.setAttribute('y1', y.toFixed(1));
	fbNeedle.setAttribute('x2', (x + Math.sin(na) * r * 0.49).toFixed(1));
	fbNeedle.setAttribute('y2', (y - Math.cos(na) * r * 0.49).toFixed(1));
	fbHub.setAttribute('cx', x.toFixed(1));
	fbHub.setAttribute('cy', y.toFixed(1));
	fbHub.setAttribute('r', (r * 0.075).toFixed(1));
	arc.setAttribute('d', semi(r * ARC_R));
}

function onResize() {
	fromDoors = null;
	wake();
}

// ── 景色の順番が来る前：部品が出た時点から暗い間を数える（モック ui/boot-screen.js の loop・schedule） ──
// 順番（logic/boot-sequence.js）と進み（logic/boot-progress.js）を自分でも 1 つずつ持ち、bootFrame が来るまでは毎コマ（裏のタブで rAF が来なくても 100ms ごと）回して描く。
// 描き手を立ち上げるのは景色なので、自分の順番は暗いまま（1.5 秒で fallbackDial）。景色が渡す段の割合（bootProgress）は自分の進みにも入れる。
// 部品が出た時点は UI V のコードが読めた時点（モック main.js の start）なので、モックと同じくコードの段を入れ、字形が読めたら字形の段も入れる
// （景色は world.start でまた同じ段を入れるが、進みは前より小さい値を捨てるので重ならない）。
// bootFrame が来たら景色の様子を描く（自分では回さない）。ただし継ぎ目で戻らないよう、次の 2 つは自分の分と合わせる：
//   - 細い線の階数計：景色の順番が暗いままの間は、自分の数えた暗い間でも出す（景色の順番は暗い間を 0 から数え直すので、そのままだと一度消えてまた出る）
//   - 進みの線：景色の見せる値と自分の進みの大きい方を描く（景色の進みは 0 から始まるので、そのままだと戻る。景色の finish の満たしは景色の方が上回る）
// 描く値がもう動かなくなったら（階数計・字・線が出きり、進みの線が読めた量＋0.12 に追いついた）自分でも回すのをやめ、景色の進み（bootProgress）か
// 窓の大きさが変わったら回し直す。低スペックの警告を選ぶまで待つ間など、景色が始まらないままでも毎コマ描き続けない（見た目は回し続けたときと同じ）
const ownSeq = createBootSequence();
const ownProgress = createBootProgress();
/** bootFrame が来た（自分では回さない） */
let handedOver = false;
let stopped = false;
/** 描く値が動かないので、自分の回しを休めている（wake で回し直す） */
let idle = false;
/** 字・階数計・線の出方（approach）が出きったとみなす値（opacity は小数 3 桁で書くので、これより上は 1.000 と同じ） */
const SHOWN_K = 0.9995;
/** 進みの線が追いついたとみなす、1ms あたりの伸び。忍び寄り（時定数 4 秒）の残りが 0.00004 を切る（線の位置は小数 4 桁で書く） */
const SETTLED_RATE = 1e-8;

/** 景色の順番が来る前のコマ（暗い間。灯りも数字もまだない） */
function ownFrame(): VBootFrame {
	return { phase: 'dark', light: 0, fade: 0, fallbackDial: ownSeq.state.fallbackDial, numeralLit: false, shown: ownProgress.shown, dial: null, floor: floor.value };
}

function ownLoop() {
	if (stopped || handedOver || ended || props.failure) return;
	const before = ownProgress.shown;
	const dt = tick();
	draw(ownFrame(), dt);
	if (ownSettled(dt, ownProgress.shown - before)) idle = true;
	else schedule();
}

/** 自分の順番で描く値が、もう変わらない（1.5 秒の階数計が出て、字・階数計・線が出きり、進みの線がほぼ伸びなくなった） */
function ownSettled(dt: number, grown: number): boolean {
	return ownSeq.state.fallbackDial && noteK >= SHOWN_K && fbK >= SHOWN_K && arcK >= SHOWN_K && dt > 0 && grown / dt < SETTLED_RATE;
}

/** 休めていた自分の回しを回し直す（景色の進みが来た・窓の大きさが変わった） */
function wake() {
	if (!idle) return;
	idle = false;
	schedule();
}

function schedule() {
	let fired = false;
	const go = () => {
		if (fired) return;
		fired = true;
		ownLoop();
	};
	window.requestAnimationFrame(go);
	window.setTimeout(go, 100);
}

// ── 毎コマ：順番の様子を、地・字・線に映す ──
let lastT = performance.now();
let noteK = 0;
let fbK = 0;
let arcK = 0;
let ended = false;
const approach = (v: number, target: number, dt: number) => v + (target - v) * (1 - Math.exp(-dt / EASE_MS));

/** 前のコマからの時間（ms。0〜100）。自分の順番と進みも同じだけ進める */
function tick(): number {
	const now = performance.now();
	const dt = Math.min(100, Math.max(0, now - lastT));
	lastT = now;
	ownSeq.update(dt);
	ownProgress.step(dt);
	return dt;
}

function onFrame(f: VBootFrame) {
	if (ended || props.failure) return;
	handedOver = true;
	const dt = tick();
	// 3D の階数計の画面の位置（描き手が立ち上がったあと、毎コマ来る）と、起動の階
	if (f.dial && Number.isFinite(f.dial.x) && Number.isFinite(f.dial.y) && f.dial.r > 0) fromDoors = f.dial;
	frameFloor.value = f.floor;
	if (f.phase === 'done') {
		ended = true;
		emit('done');
		return;
	}
	if (f.phase === 'failed') return;
	draw({
		...f,
		fallbackDial: f.fallbackDial || (f.phase === 'dark' && ownSeq.state.fallbackDial),
		shown: Math.max(f.shown, ownProgress.shown),
	}, dt);
}

function draw(st: VBootFrame, dt: number) {
	const root = rootEl.value;
	const ground = groundEl.value;
	const note = noteEl.value;
	const fb = fbEl.value;
	const arc = arcEl.value;
	if (!root || !ground || !note || !fb || !arc) return;
	layout();
	// 扉が開く間は fade の間に薄れる。動きを減らす設定では、地が濃くなりきる（扉を外す）までに消す（景色の上に線と字を残さない）
	const leaving = st.phase === 'fading' || st.phase === 'done' ? Math.max(0, 1 - st.fade * 2) : 1 - st.fade;
	const lit = st.phase !== 'dark';
	noteK = approach(noteK, lit || st.fallbackDial ? 1 : 0, dt);
	fbK = approach(fbK, st.fallbackDial ? 1 : 0, dt);
	// 進みの線は、細い階数計か、点いていく灯りと一緒に出る
	arcK = approach(arcK, st.fallbackDial ? 1 : 0, dt);
	const arcOn = Math.max(arcK, lit ? st.light : 0);
	note.style.opacity = (noteK * leaving).toFixed(3);
	fb.style.opacity = fbK.toFixed(3);
	arc.style.opacity = (arcOn * leaving).toFixed(3);
	arc.setAttribute('stroke-dashoffset', (1 - st.shown).toFixed(4));
	// 地：描き手が立ち上がるまでは暗いまま。そのあとは扉（3D）が見える。動きを減らす設定では、一度濃くしてまた薄くする
	ground.style.opacity = st.phase === 'dark' ? '1' : st.phase === 'fading' ? Math.sin(Math.PI * st.fade).toFixed(3) : '0';
	const pct = Math.round(st.shown * 100);
	root.setAttribute('aria-valuenow', String(pct));
	root.setAttribute('aria-valuetext', `${stepText.value} ${pct}%`);
	const pctBox = pctEl.value;
	if (pctBox) pctBox.textContent = `${pct}%`;
}

/** 止まる。扉が描けていれば扉は閉じたまま（地は透けたまま）、描き手が立ち上がれなかったときは暗い地のまま。理由の文は VRendererFailed が出す */
function applyFailure(f: { overDoors: boolean }) {
	const root = rootEl.value;
	const ground = groundEl.value;
	const note = noteEl.value;
	const arc = arcEl.value;
	if (!root || !ground || !note || !arc) return;
	root.removeAttribute('aria-valuenow');
	root.removeAttribute('aria-valuetext');
	ground.style.opacity = f.overDoors ? '0' : '1';
	note.style.opacity = '0';
	arc.style.opacity = '0';
}

watch(() => props.failure, f => {
	if (f) applyFailure(f);
}, { flush: 'post' });

let offFrame: (() => void) | null = null;
let offProgress: (() => void) | null = null;
let offStep: (() => void) | null = null;
onMounted(() => {
	window.document.documentElement.classList.add('booting');
	rootEl.value?.setAttribute('aria-valuenow', '0');
	layout();
	window.addEventListener('resize', onResize);
	offFrame = world?.events.on('bootFrame', onFrame) ?? null;
	offStep = world?.events.on('bootStep', s => {
		step.value = s.step;
	}) ?? null;
	offProgress = world?.events.on('bootProgress', p => {
		ownProgress.set(p.stage, p.value);
		wake();
	}) ?? null;
	// モック main.js の start の 126〜127 行（このあと低スペックの警告を選ぶまで待つ間も、読めた量がこの 2 つの段の分だけある）
	ownProgress.set('code', 1);
	void (window.document.fonts as FontFaceSet | undefined)?.ready.then(() => {
		if (stopped) return;
		ownProgress.set('fonts', 1);
		wake();
	});
	if (props.failure) applyFailure(props.failure);
	else schedule();
});
onBeforeUnmount(() => {
	stopped = true;
	offFrame?.();
	offFrame = null;
	offProgress?.();
	offProgress = null;
	offStep?.();
	offStep = null;
	window.removeEventListener('resize', onResize);
	window.document.documentElement.classList.remove('booting');
});
</script>

<style lang="scss" module>
/* 扉の起動画面（フロアの設計 5.5。動きは world.js の起動の順番、扉は 3D）。描き手が立ち上がるまでは暗い地、そのあとは地が透けて扉が見える。
   この上に出すのは、扉の下の小さな字と、まぐさの階数計の外縁の細い暖かい線（進み）と、描き手が遅いときの細い線の階数計だけ。光の輪・粒・閃光は使わない */
.boot { position: fixed; inset: 0; z-index: 50; color: var(--ink-dim); }
.boot > .boot-bg { position: absolute; inset: 0; background: #060608; }
.boot > .boot-dial { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.boot .bd-fallback { opacity: 0; }
.boot .bd-line { fill: none; stroke: rgba(236, 226, 210, .34); stroke-width: 1px; }
.boot .bd-needle { stroke: rgba(236, 226, 210, .5); stroke-width: 1.2px; stroke-linecap: round; }
.boot .bd-num { font-family: 'Camp Righteous', var(--font-content); fill: rgba(236, 226, 210, .32); }
.boot .bd-arc { fill: none; stroke: #e9a466; stroke-opacity: .82; stroke-width: 1.5px; stroke-linecap: round; opacity: 0; }
/* 扉の下の字：上の段は「UI を読み込んでいます」、下の段はいま組んでいるものと割合（割合は進みの線と同じ暖かい色と、階数計と同じ字形） */
.boot .boot-note { position: absolute; left: 16px; right: 16px; top: 62%; margin: 0; display: flex; flex-direction: column; align-items: center; gap: 9px; text-align: center; text-shadow: 0 1px 3px rgba(0, 0, 0, .75); opacity: 0; }
.boot .bn-title { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: .08em; color: rgba(244, 234, 214, .94); }
.boot .bn-step { margin: 0; display: flex; align-items: baseline; justify-content: center; gap: 10px; max-width: 100%; font-size: 12.5px; letter-spacing: .04em; color: rgba(236, 226, 210, .68); }
.boot .bn-step-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boot .bn-pct { flex: none; min-width: 2.8em; text-align: right; font-family: 'Camp Righteous', var(--font-content); font-size: 13px; letter-spacing: .03em; font-variant-numeric: tabular-nums; color: #e9a466; }
@media (max-width: 500px) { .boot .bn-title { font-size: 14px; } .boot .bn-step { font-size: 12px; } }
.boot.error .boot-dial { display: none; }
</style>
