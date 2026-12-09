<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
集中タイマーの板の、1 つのカプセルにまとめた選び（集中・休憩、長さ）。モック ui/focus-timer-ui.js の segmented と、index.html 141〜148 行の写し。
選んだ所へ、つまみが左右に滑る。今の値が選べる中にない（長さを自分で決めた、など）ときは、つまみを出さない（data-empty）。
選び直したら前の位置から Web Animations で滑らせる（モックと同じく、板を開き直しても前の位置を key ごとに覚えておく）。
-->

<template>
<div ref="segEl" :class="c('fp-seg')" role="group" :aria-label="label" :data-key="segKey" :data-empty="String(index < 0)" :style="{ '--n': String(options.length) }">
	<span ref="thumbEl" :class="c('fp-seg-thumb')" aria-hidden="true" :style="{ transform: `translateX(${Math.max(0, index) * 100}%)` }"></span>
	<button v-for="o in options" :key="String(o.value)" type="button" :class="c('fp-seg-btn')" :aria-pressed="o.value === current" :disabled="disabled" @click="emit('pick', o.value)">{{ o.label }}</button>
</div>
</template>

<script lang="ts">
/** 前に選んでいた位置（key ごと。板を開き直しても、つまみをそこから滑らせるため） */
const segPrev = new Map<string, number>();
</script>

<script lang="ts" setup>
import { computed, useCssModule, useTemplateRef, watch } from 'vue';

const props = withDefaults(defineProps<{
	/** どの選びか（mode・len-focus・len-break） */
	segKey: string;
	/** 読み上げの名前 */
	label: string;
	options: readonly { value: string | number; label: string }[];
	current: string | number;
	disabled?: boolean;
}>(), { disabled: false });

const emit = defineEmits<{
	pick: [value: string | number];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const thumbEl = useTemplateRef<HTMLElement>('thumbEl');
const index = computed(() => props.options.findIndex(o => o.value === props.current));
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 選び直したら、前の位置から滑らせる（止まった位置は style の transform。描画の合図が来ないときも正しいまま）
watch(index, i => {
	const prev = segPrev.get(props.segKey);
	if (prev != null && prev >= 0 && i >= 0 && prev !== i && !reduceMotion) {
		thumbEl.value?.animate?.([{ transform: `translateX(${prev * 100}%)` }, { transform: `translateX(${i * 100}%)` }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
	}
	segPrev.set(props.segKey, i);
}, { immediate: true, flush: 'post' });
</script>

<style lang="scss" module>
/* 1 つのカプセルにまとめた選び（モック index.html 141〜148 行） */
.fp-seg { position: relative; display: grid; grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr)); padding: 3px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.06); }
.fp-seg-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n, 2)); border-radius: 999px; background: linear-gradient(180deg, rgba(255,214,160,.28), rgba(255,160,90,.16)); border: 1px solid rgba(255,207,138,.45); pointer-events: none; transition: opacity .2s; }
.fp-seg[data-empty="true"] .fp-seg-thumb { opacity: 0; }
.fp-seg-btn { position: relative; z-index: 1; min-width: 0; font: inherit; font-size: 12.5px; color: var(--ink-dim); background: none; border: 0; border-radius: 999px; padding: 6px 4px; cursor: pointer; white-space: nowrap; transition: color .2s; }
.fp-seg-btn[aria-pressed="true"] { color: #ffe2bd; font-weight: 600; }
.fp-seg-btn:disabled { opacity: .4; cursor: default; }
.fp-seg-btn:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
</style>
