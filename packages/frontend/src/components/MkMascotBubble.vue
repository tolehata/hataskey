<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

旗鯖fork(マスコットのパワーアップ): マスコットの吹き出し(形・縁・登場/退場の動き)。
  - 形が角丸で縁が既定の太さなら、今の CSS の吹き出し(::after の三角)をそのまま描く(既存の見た目を変えない)。
    色だけ CSS 変数で差し替え、既定値は今の値。
  - それ以外は本体としっぽを1つの SVG で描く(太い線で全体を描いてから塗りで覆うので継ぎ目に線が出ない)。
  - 位置(left/top)・文字の大きさ・文字色は呼び出し側が外側の要素に付ける(今と同じ)。
  - 動きは内側の箱だけに付ける(外側の translate(-50%,-50%) を壊さない)。既定は動きなし。
-->
<template>
<!-- data-tail は外側に付ける(位置の付いた要素で口の向きを読む既存の作りに合わせる) -->
<div v-if="shown !== ''" :class="$style.root" :data-tail="tail" :data-interactive="interactive ? 'true' : undefined">
	<div
		ref="boxEl"
		:class="$style.box"
		data-mascot-bubble-box
		:data-legacy="String(legacy)"
		:data-shape="shape"
		:data-shadow="String(bubbleStyle.shadow)"
		:data-motion="motion ?? undefined"
		:style="boxStyle"
	>
		<svg v-if="!legacy" :class="$style.svg" :style="svgStyle" :viewBox="viewBox" aria-hidden="true">
			<g v-if="bubbleStyle.borderWidth > 0" :style="strokeStyle"><path :d="paths.body"/><path :d="paths.tail"/></g>
			<g :style="fillStyle"><path :d="paths.body"/><path :d="paths.tail"/></g>
		</svg>
		<span :class="[$style.text, placeholder && $style.placeholder]">{{ typedText }}<span v-if="restText !== ''" data-typing-rest :class="$style.rest">{{ restText }}</span></span>
	</div>
	<slot/>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { MascotBubbleShape, MascotBubbleTail } from '@/utility/mascot-bubble.js';
import type { MascotBubbleStyle } from '@/utility/mascot-options.js';
import { isLegacyBubble } from '@/utility/mascot-options.js';
import { BUBBLE_SVG_PAD, bubbleShapePaths } from '@/utility/mascot-bubble.js';

const props = defineProps<{
	text: string;
	shape: MascotBubbleShape;
	tail: MascotBubbleTail;
	bubbleStyle: MascotBubbleStyle;
	/** false なら登場・退場の動きを付けない(アニメーション OFF・動きを減らす設定)。 */
	animate: boolean;
	/** 設定のプレビュー用: 文言が空のときの仮の文字を薄く出す。 */
	placeholder?: boolean;
	/** 設定のプレビュー用: ドラッグで位置を変えられるようにポインターを受ける。 */
	interactive?: boolean;
}>();

const SPEED = { slow: 1.7, normal: 1, fast: 0.6 } as const;
const EXIT_MS = 220;
const ENTER_MS = 320;
const TYPE_MS = 55;
const ORIGIN: Record<MascotBubbleTail, string> = { left: '0% 50%', right: '100% 50%', top: '50% 0%', bottom: '50% 100%' };

const legacy = computed(() => isLegacyBubble(props.shape, props.bubbleStyle));

// ===== 表示中の文言と動き =====
const shown = ref(props.text);
const motion = ref<string | null>(null);
const typedCount = ref<number | null>(null);
const typedText = computed(() => typedCount.value == null ? shown.value : [...shown.value].slice(0, typedCount.value).join(''));
const restText = computed(() => typedCount.value == null ? '' : [...shown.value].slice(typedCount.value).join(''));

let sequence = 0;
const timers = new Set<number>();

function wait(ms: number): Promise<void> {
	return new Promise(resolve => {
		const t = window.setTimeout(() => { timers.delete(t); resolve(); }, ms);
		timers.add(t);
	});
}

onBeforeUnmount(() => {
	sequence++;
	for (const t of timers) window.clearTimeout(t);
	timers.clear();
});

watch(() => props.text, async (next) => {
	const my = ++sequence;
	const style = props.bubbleStyle;
	const k = SPEED[style.speed] ?? 1;
	typedCount.value = null;
	if (props.animate && shown.value !== '' && style.exit !== 'none') {
		motion.value = `out-${style.exit}`;
		await wait(EXIT_MS * k);
		if (my !== sequence) return;
	}
	motion.value = null;
	shown.value = next;
	if (next === '' || !props.animate || style.enter === 'none') return;
	await nextTick();
	if (my !== sequence) return;
	if (style.enter === 'type') {
		// 全文で大きさを確保したまま、見せる文字を増やす(吹き出しの大きさが毎文字ゆれない)
		motion.value = 'in-fade';
		const length = [...next].length;
		for (let i = 0; i <= length; i++) {
			typedCount.value = i;
			await wait(TYPE_MS * k);
			if (my !== sequence) return;
		}
		typedCount.value = null;
		motion.value = null;
		return;
	}
	motion.value = `in-${style.enter}`;
	await wait(ENTER_MS * k);
	if (my === sequence) motion.value = null;
});

// ===== 見た目 =====
const boxStyle = computed(() => {
	const style = props.bubbleStyle;
	const s: Record<string, string> = {
		'--mb-origin': ORIGIN[props.tail],
		'--mb-dur': `${Math.round((motion.value?.startsWith('out-') ? EXIT_MS : motion.value === 'in-fade' && typedCount.value != null ? 140 : ENTER_MS) * (SPEED[style.speed] ?? 1))}ms`,
	};
	if (style.bgColor) s['--mb-bg'] = style.bgColor;
	if (style.borderColor) s['--mb-border'] = style.borderColor;
	return s;
});

// SVG のときは文字の箱の大きさを測って形を描く
const boxEl = shallowRef<HTMLElement | null>(null);
const size = ref({ w: 0, h: 0 });

function measure() {
	const el = boxEl.value;
	if (!el) return;
	const w = el.clientWidth, h = el.clientHeight;
	if (w !== size.value.w || h !== size.value.h) size.value = { w, h };
}

let observer: ResizeObserver | null = null;
// 今の CSS の吹き出し(既定)では測る必要が無いので、SVG で描くときだけ監視する。
watch([boxEl, legacy], ([el, isLegacy]) => {
	observer?.disconnect();
	observer = null;
	if (!el || isLegacy) return;
	if (typeof ResizeObserver !== 'undefined') {
		observer = new ResizeObserver(measure);
		observer.observe(el);
	}
	measure();
}, { flush: 'post' });
watch([shown, () => props.shape, legacy], () => nextTick(measure));
onBeforeUnmount(() => { observer?.disconnect(); });

const paths = computed(() => bubbleShapePaths(props.shape, size.value.w, size.value.h, props.tail));
const viewBox = computed(() => `${-BUBBLE_SVG_PAD} ${-BUBBLE_SVG_PAD} ${size.value.w + BUBBLE_SVG_PAD * 2} ${size.value.h + BUBBLE_SVG_PAD * 2}`);
const svgStyle = computed(() => ({
	left: `${-BUBBLE_SVG_PAD}px`, top: `${-BUBBLE_SVG_PAD}px`,
	width: `${size.value.w + BUBBLE_SVG_PAD * 2}px`, height: `${size.value.h + BUBBLE_SVG_PAD * 2}px`,
}));
const strokeStyle = computed<CSSProperties>(() => ({
	fill: 'var(--mb-border, var(--MI_THEME-divider))',
	stroke: 'var(--mb-border, var(--MI_THEME-divider))',
	strokeWidth: String(props.bubbleStyle.borderWidth * 2),
	strokeLinejoin: 'round',
}));
const fillStyle: CSSProperties = { fill: 'var(--mb-bg, var(--MI_THEME-panel))' };
</script>

<style lang="scss" module>
.root {
	position: absolute;
	transform: translate(-50%, -50%);
	width: max-content;
	max-width: 200px;
	color: var(--MI_THEME-fg);
	line-height: 1.4;
	text-align: center;
	white-space: pre-line;
	word-break: break-word;
	pointer-events: none;
	z-index: 2;
}
.root[data-interactive='true'] { pointer-events: auto; cursor: grab; touch-action: none; }
.root[data-interactive='true']:active { cursor: grabbing; }

.box {
	position: relative;
	transform-origin: var(--mb-origin, 50% 50%);
}

/* 今の吹き出し(MkMascotFloating / mascot / 設定プレビューの .bubble と同じ値) */
.box[data-legacy='true'] {
	padding: 6px 10px;
	background: var(--mb-bg, var(--MI_THEME-panel));
	border: 1px solid var(--mb-border, var(--MI_THEME-divider));
	border-radius: 14px;
	box-shadow: 0 2px 8px rgba(0,0,0,.25);
}
.box[data-legacy='true'][data-shadow='false'] { box-shadow: none; }
.box[data-legacy='true']::after { content:''; position:absolute; top:50%; width:0; height:0; border-style:solid; }
.root[data-tail='left'] > .box[data-legacy='true']::after { right:100%; transform:translateY(-50%); border-width:8px 12px 8px 0; border-color:transparent var(--mb-bg, var(--MI_THEME-panel)) transparent transparent; margin-right:-2px; }
.root[data-tail='right'] > .box[data-legacy='true']::after { left:100%; transform:translateY(-50%); border-width:8px 0 8px 12px; border-color:transparent transparent transparent var(--mb-bg, var(--MI_THEME-panel)); margin-left:-2px; }
.root[data-tail='top'] > .box[data-legacy='true']::after { top:auto; bottom:100%; left:50%; transform:translateX(-50%); border-width:0 8px 12px; border-color:transparent transparent var(--mb-bg, var(--MI_THEME-panel)); margin-bottom:-2px; }
.root[data-tail='bottom'] > .box[data-legacy='true']::after { top:100%; left:50%; transform:translateX(-50%); border-width:12px 8px 0; border-color:var(--mb-bg, var(--MI_THEME-panel)) transparent transparent; margin-top:-2px; }

/* SVG で描く形。文字の余白は形ごとに(はみ出しが文字に被らないように) */
.box[data-legacy='false'] { padding: 6px 10px; }
.box[data-legacy='false'][data-shape='oval'] { padding: 8px 16px; }
.box[data-legacy='false'][data-shape='cloud'] { padding: 9px 13px; }
.box[data-legacy='false'][data-shape='burst'] { padding: 10px 15px; }
.box[data-legacy='false'][data-shape='wavy'] { padding: 8px 12px; }
.box[data-legacy='false'][data-shadow='true'] .svg { filter: drop-shadow(0 2px 4px rgba(0,0,0,.25)); }

.svg { position: absolute; overflow: visible; pointer-events: none; }
.text { position: relative; }
.placeholder { opacity: .45; }
.rest { visibility: hidden; }
</style>

<style lang="scss">
/* 旗鯖fork: 登場・退場の動き。keyframes は module 外に置く(module 内だと名前がハッシュ化され参照が切れる)。 */
[data-mascot-bubble-box][data-motion='in-fade'] { animation: htkMbInFade var(--mb-dur, 320ms) ease-out both; }
[data-mascot-bubble-box][data-motion='in-pop'] { animation: htkMbInPop var(--mb-dur, 320ms) cubic-bezier(.34,1.56,.64,1) both; }
[data-mascot-bubble-box][data-motion='in-rise'] { animation: htkMbInRise var(--mb-dur, 320ms) cubic-bezier(.16,1,.3,1) both; }
[data-mascot-bubble-box][data-motion='in-stretch'] { animation: htkMbInStretch var(--mb-dur, 320ms) cubic-bezier(.16,1,.3,1) both; }
[data-mascot-bubble-box][data-motion='out-fade'] { animation: htkMbOutFade var(--mb-dur, 220ms) ease-in both; }
[data-mascot-bubble-box][data-motion='out-shrink'] { animation: htkMbOutShrink var(--mb-dur, 220ms) ease-in both; }
[data-mascot-bubble-box][data-motion='out-float'] { animation: htkMbOutFloat var(--mb-dur, 220ms) ease-in both; }
@keyframes htkMbInFade { from { opacity: 0; } }
@keyframes htkMbInPop { from { opacity: 0; transform: scale(.4); } }
@keyframes htkMbInRise { from { opacity: 0; transform: translateY(10px); } }
@keyframes htkMbInStretch { from { opacity: 0; transform: scale(0); } 50% { opacity: 1; } }
@keyframes htkMbOutFade { to { opacity: 0; } }
@keyframes htkMbOutShrink { to { opacity: 0; transform: scale(.4); } }
@keyframes htkMbOutFloat { to { opacity: 0; transform: translateY(-10px); } }
@media (prefers-reduced-motion: reduce) {
	[data-mascot-bubble-box][data-motion] { animation: none !important; }
}
</style>
