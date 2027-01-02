<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- おみくじの場面。綱を引くと旗が揚がる。使い方は文では書かず、揺れる取っ手と下向きの印で示す -->
<template>
<div ref="rootEl" :class="$style.scene" :style="{ aspectRatio: `${width} / ${height}` }" data-omikuji-scene>
	<svg :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
		<path ref="hillsEl" :class="$style.hills" :d="OMIKUJI_LANDSCAPE.hills"/>
		<path ref="groundEl" :class="$style.ground" :d="OMIKUJI_LANDSCAPE.ground"/>
		<ellipse cx="140" cy="584" rx="66" ry="9" fill="#000" opacity=".1"/>
	</svg>
	<canvas ref="canvasEl" role="img" :aria-label="label"></canvas>
	<svg :class="$style.front" :viewBox="`0 0 ${width} ${height}`">
		<defs>
			<linearGradient :id="`${uid}-pole`" x1="0" x2="1"><stop offset="0" :class="$style.woodDark"/><stop offset=".35" :class="$style.woodLight"/><stop offset="1" :class="$style.woodDark"/></linearGradient>
			<linearGradient :id="`${uid}-roll`" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".34"/></linearGradient>
		</defs>
		<path ref="stoneEl" :class="$style.stone" :d="OMIKUJI_LANDSCAPE.stone"/>
		<rect x="134" y="34" width="12" height="526" rx="5" :fill="`url(#${uid}-pole)`"/>
		<circle ref="finialEl" :class="$style.finial" cx="140" cy="31" r="9"/>
		<rect ref="woodEl" :class="$style.wood" x="128" y="62" :width="raised ? 222 : 292" height="9" rx="4.5"/>
		<g ref="rollEl">
			<rect ref="rollBodyEl" x="144" width="194" height="26" rx="12" :fill="flag ? OMIKUJI_DYE[flag.luck].cloth : undefined" :class="{ [$style.finial]: !flag }"/>
			<rect ref="rollShadeEl" x="144" width="194" height="26" rx="12" :fill="`url(#${uid}-roll)`"/>
			<path ref="bandsEl" :class="$style.bands" d="M196 0 v26 M286 0 v26"/>
		</g>
		<g :class="[$style.pull, { [$style.gone]: raised }]">
			<circle :class="$style.pulley" cx="408" cy="76" r="11"/>
			<path ref="ropeEl" :class="$style.rope"/>
			<path ref="twistEl" :class="$style.twist"/>
			<g
				ref="gripEl"
				:class="$style.grip"
				role="button"
				:tabindex="raised ? -1 : 0"
				:aria-label="copy.pull"
				:aria-disabled="!ready || raised"
				:aria-hidden="raised || undefined"
				@pointerdown="onDown"
				@pointermove="onMove"
				@pointerup="onUp"
				@pointercancel="onUp"
				@keydown.enter.prevent="hoist"
				@keydown.space.prevent="hoist"
			>
				<title>{{ copy.pull }}</title>
				<g :class="{ [$style.hint]: inviting }">
					<rect x="-48" y="-44" width="96" height="172" fill="transparent"/>
					<path d="M0 0 V12" :class="$style.rope"/>
					<path d="M0 10 C-15 18 -15 46 0 50 C15 46 15 18 0 10Z" :class="$style.finial"/>
					<path d="M-9 21 H9 M-10 28 H10" :class="$style.knot"/>
					<path d="M-8 50 L-12 76 M-3 51 L-4 79 M3 51 L4 79 M8 50 L12 76" :class="$style.tassel"/>
				</g>
			</g>
		</g>
	</svg>
	<i v-if="inviting" class="ti ti-chevrons-down" :class="$style.cue" aria-hidden="true"></i>
	<slot></slot>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
import { useMotionRest } from '@/composables/use-motion-rest.js';
import { i18n } from '@/i18n.js';
import type { OmikujiLuck } from '@/utility/hatask-omikuji.js';
import { createOmikujiCloth, loadOmikujiFont, OMIKUJI_DYE, OMIKUJI_LANDSCAPE, OMIKUJI_SCENE, paintOmikujiCloth } from '@/utility/hatask-omikuji-flag.js';
import type { OmikujiCloth, OmikujiSceneColors } from '@/utility/hatask-omikuji-flag.js';

const props = defineProps<{
	/** 竿に付ける旗。まだ引いていなければ null */
	flag: { key: string; luck: OmikujiLuck; no: number } | null;
	/** 揚がりきった旗として見せる（綱は消える） */
	raised: boolean;
	tied: boolean;
	/** 綱を引けるか（保存した記録を読み終えるまでは引けない） */
	ready: boolean;
	animations: boolean;
}>();
const emit = defineEmits<{
	/** 綱を引き始めた。ここで番号が決まる */
	draw: [];
	/** 旗が上まで揚がった */
	raised: [];
}>();

const copy = i18n.ts._hata._hatask._omikuji;
const { width, height } = OMIKUJI_SCENE;
const uid = useId();
const rootEl = shallowRef<HTMLElement | null>(null);
const canvasEl = shallowRef<HTMLCanvasElement | null>(null);
const hillsEl = shallowRef<SVGElement | null>(null);
const groundEl = shallowRef<SVGElement | null>(null);
const stoneEl = shallowRef<SVGElement | null>(null);
const finialEl = shallowRef<SVGElement | null>(null);
const woodEl = shallowRef<SVGElement | null>(null);
const rollEl = shallowRef<SVGElement | null>(null);
const rollBodyEl = shallowRef<SVGElement | null>(null);
const rollShadeEl = shallowRef<SVGElement | null>(null);
const bandsEl = shallowRef<SVGElement | null>(null);
const ropeEl = shallowRef<SVGElement | null>(null);
const twistEl = shallowRef<SVGElement | null>(null);
const gripEl = shallowRef<SVGGElement | null>(null);

// 取っ手のふだんの高さと、引き始めたとみなす動き（これより小さければ、押しただけとして自動で揚げる）
const REST_Y = 300, SLACK = 10;
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const animated = computed(() => props.animations && !reduced);
const visible = ref(false);
const resting = useMotionRest(computed(() => visible.value && animated.value));
const running = computed(() => visible.value && animated.value && !resting.value);
const touched = ref(false);
const inviting = computed(() => props.ready && !props.raised && !props.flag && !touched.value);
const label = computed(() => props.flag && (props.raised || props.tied) ? copy._luck[props.flag.luck] : copy.rolled);

let cloth: OmikujiCloth | null = null;
let frame = 0, last = 0, clock = 0, wind = 0;
/** shown は旗が下りてきた割合、goal はその行き先 */
let shown = 0, goal = 0;
let handY = REST_Y, pointer: number | null = null, startY = 0, startGoal = 0, moved = 0, autoFrom: number | null = null;
let observer: IntersectionObserver | null = null, sizes: ResizeObserver | null = null;

const ease = (k: number): number => k * k * (3 - 2 * k);

function begin(): void {
	touched.value = true;
	if (!props.flag) emit('draw');
}

function hoist(): void {
	if (!props.ready || props.raised || autoFrom !== null) return;
	begin();
	if (!animated.value) { goal = 1; settle(); return; }
	autoFrom = clock;
}

function onDown(event: PointerEvent): void {
	if (!props.ready || props.raised || autoFrom !== null || pointer !== null || event.button > 0) return;
	event.preventDefault();
	pointer = event.pointerId;
	gripEl.value?.setPointerCapture?.(event.pointerId);
	startY = event.clientY;
	startGoal = goal;
	moved = 0;
}

function onMove(event: PointerEvent): void {
	if (pointer !== event.pointerId) return;
	const scale = height / (rootEl.value?.clientHeight || height);
	const distance = Math.max(-20, Math.min(190, (event.clientY - startY) * scale));
	moved = Math.max(moved, distance);
	handY = REST_Y + distance;
	if (moved < SLACK) return;
	begin();
	goal = Math.max(goal, Math.min(1, startGoal + Math.max(0, distance) / 300));
	if (!animated.value) settle();
}

function onUp(event: PointerEvent): void {
	if (pointer !== event.pointerId) return;
	pointer = null;
	if (moved < SLACK) { if (event.type === 'pointerup') hoist(); return; }
	// 一度しっかり引けば、あとは風が揚げてくれる
	if (goal > 0.6) goal = 1;
	if (!animated.value) { handY = REST_Y; settle(); }
}

function paintScene(): void {
	const canvas = canvasEl.value;
	if (!canvas || !cloth) return;
	const gust = wind * (1 + 0.3 * Math.sin(clock * 0.7) * Math.sin(clock * 0.31));
	const ratio = Math.min(2, window.devicePixelRatio || 1);
	cloth.draw(Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio), clock, props.flag ? shown : 0, gust);

	const thick = 26 - 15 * shown;
	const sway = shown * gust * 3 * Math.sin(clock * 2.4);
	rollEl.value?.setAttribute('transform', `translate(${sway.toFixed(1)} ${(70 + 487 * shown - thick * 0.4).toFixed(1)})`);
	rollEl.value?.setAttribute('visibility', shown > 0.985 ? 'hidden' : 'visible');
	for (const part of [rollBodyEl.value, rollShadeEl.value]) {
		part?.setAttribute('height', thick.toFixed(1));
		part?.setAttribute('rx', (thick / 2).toFixed(1));
	}
	bandsEl.value?.setAttribute('visibility', shown < 0.02 || props.tied ? 'inherit' : 'hidden');

	if (props.raised) return;
	const swing = pointer === null ? 3 * Math.sin(clock * 1.5) : 0;
	const line = `M418 78 C${424 + swing} 140 ${422 + swing} ${handY - 90} ${420 + swing} ${handY}`;
	ropeEl.value?.setAttribute('d', line);
	twistEl.value?.setAttribute('d', line);
	gripEl.value?.setAttribute('transform', `translate(${420 + swing} ${handY})`);
}

function finishIfUp(): void {
	if (shown >= 0.985 && !props.raised && props.flag) {
		autoFrom = null;
		emit('raised');
	}
}

/** 動きを出さないときは、行き先まで一度に進める */
function settle(): void {
	shown = goal;
	wind = shown > 0.97 ? 0.6 : 0.2;
	clock ||= 1.2;
	paintScene();
	finishIfUp();
}

function tick(now: number): void {
	const delta = Math.min(0.05, (now - last) / 1000);
	last = now;
	clock += delta;
	frame = window.requestAnimationFrame(tick);
	if (autoFrom !== null) {
		const time = clock - autoFrom, phase = time % 0.9;
		const pull = ease(Math.min(1, phase / 0.55));
		handY = REST_Y + 130 * (phase < 0.55 ? pull : 1 - (phase - 0.55) / 0.35);
		goal = Math.max(goal, Math.min(1, (Math.floor(time / 0.9) + pull) * 0.42));
	} else if (pointer === null) {
		handY += (REST_Y - handY) * Math.min(1, delta * 7);
	}
	shown += (goal - shown) * Math.min(1, delta * (props.raised ? 3.4 : 9));
	if (Math.abs(goal - shown) < 0.004) shown = goal;
	wind += ((shown > 0.97 ? 0.62 : 0.2 + 0.2 * shown) - wind) * Math.min(1, delta * 1.6);
	paintScene();
	finishIfUp();
}

watch(running, value => {
	window.cancelAnimationFrame(frame);
	if (!value) return;
	last = performance.now();
	frame = window.requestAnimationFrame(tick);
});

// 別の日の旗に替えたら、上からもう一度ほどく。引いている途中の旗には、色だけを付ける
watch(() => props.flag?.key, (key, before) => {
	cloth?.paint(props.flag ? paintOmikujiCloth(props.flag.luck, props.flag.no) : null);
	if (props.raised || !key) {
		shown = 0;
		goal = key ? (props.tied ? 0.1 : 1) : 0;
		autoFrom = null;
		handY = REST_Y;
		if (before && !key) touched.value = false;
	}
	if (!running.value) settle();
}, { flush: 'post' });
watch(() => props.tied, tied => {
	if (!props.raised) return;
	goal = tied ? 0.1 : 1;
	if (!running.value) settle();
}, { flush: 'post' });

onMounted(async () => {
	const canvas = canvasEl.value;
	const root = rootEl.value;
	if (!canvas || !root) return;
	cloth = createOmikujiCloth(canvas);
	if (props.raised) shown = goal = props.tied ? 0.1 : 1;
	wind = shown > 0.97 ? 0.62 : 0.2;
	clock = 1.2;
	sizes = new ResizeObserver(() => { if (!running.value) paintScene(); });
	sizes.observe(root);
	observer = new IntersectionObserver(entries => { visible.value = entries[entries.length - 1].isIntersecting; });
	observer.observe(root);
	paintScene();
	await loadOmikujiFont();
	if (!cloth) return;
	cloth.paint(props.flag ? paintOmikujiCloth(props.flag.luck, props.flag.no) : null);
	if (!running.value) paintScene();
});

onBeforeUnmount(() => {
	window.cancelAnimationFrame(frame);
	observer?.disconnect();
	sizes?.disconnect();
	cloth?.dispose();
	cloth = null;
});

/** 保存する画像を、画面と同じ色で描くための色 */
function colors(): OmikujiSceneColors {
	const fill = (element: Element | null): string => element ? window.getComputedStyle(element).fill : '#888';
	return {
		sky: rootEl.value ? window.getComputedStyle(rootEl.value).backgroundColor : '#fff',
		hills: fill(hillsEl.value), ground: fill(groundEl.value), stone: fill(stoneEl.value), wood: fill(woodEl.value), finial: fill(finialEl.value),
	};
}

defineExpose({ colors, hoist });
</script>

<style lang="scss" module>
.scene {
	--omikuji-wood: #8a6a4a;
	--omikuji-wood-dark: #6f5338;
	position: relative;
	overflow: hidden;
	border: 1px solid var(--rule);
	border-radius: var(--card-radius, 24px);
	background-color: #ece8df;
	user-select: none;
	-webkit-user-select: none;

	> svg, > canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
}

.hills { fill: #ddd6c9; }
.ground { fill: #f4f1eb; }
.stone { fill: #cfc8bc; }
.wood { fill: var(--omikuji-wood); }
.woodLight { stop-color: var(--omikuji-wood); }
.woodDark { stop-color: var(--omikuji-wood-dark); }
.finial { fill: var(--accent); }
.bands { fill: none; stroke: #fffdf8; stroke-width: 5; }
.pull { transition: opacity .35s; }
.gone { opacity: 0; visibility: hidden; transition: opacity .35s, visibility 0s .35s; }
.pulley { fill: none; stroke: var(--omikuji-wood-dark); stroke-width: 5; }
.rope { fill: none; stroke: var(--omikuji-wood); stroke-width: 4.5; stroke-linecap: round; }
.twist { fill: none; stroke: #ece8df; stroke-width: 1.6; stroke-dasharray: 3 6; opacity: .7; }
.knot { fill: none; stroke: #fffdf8; stroke-width: 2.5; }
.tassel { fill: none; stroke: var(--accent); stroke-width: 4; stroke-linecap: round; }

.grip {
	pointer-events: auto;
	cursor: grab;
	// 場面の上でも画面は送れるように、指の動きを受け取るのは取っ手だけにする
	touch-action: none;
	outline: none;

	&:active { cursor: grabbing; }
	&:focus-visible > g > rect { stroke: var(--accent); stroke-width: 3; rx: 18px; }
	&[aria-disabled='true'] { cursor: default; opacity: .5; }
}

.gone .grip { pointer-events: none; }

.hint { animation: tug 2.2s ease-in-out infinite; }

.cue {
	position: absolute;
	top: 62.5%;
	left: 80.8%;
	color: var(--accent);
	font-size: 30px;
	line-height: 1;
	translate: -50% 0;
	pointer-events: none;
	animation: cue 2.2s ease-in-out infinite;
}

:global([data-hatask-mode='dark']) .scene {
	--omikuji-wood: #a98a68;
	--omikuji-wood-dark: #7f6549;
	background-color: #151c2b;

	.hills { fill: #232d42; }
	.ground { fill: #1d2330; }
	.stone { fill: #3b4459; }
	.twist { stroke: #151c2b; }
}

@keyframes tug { 0%, 55%, 100% { transform: none; } 28% { transform: translateY(16px); } }
@keyframes cue { 0%, 60%, 100% { transform: none; opacity: .35; } 30% { transform: translateY(10px); opacity: 1; } }

:global([data-omikuji-motion='off']) :is(.hint, .cue) { animation: none; }
:global([data-omikuji-motion='off']) .gone { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.hint, .cue { animation: none; }
	.pull, .gone { transition: none; }
}
</style>
