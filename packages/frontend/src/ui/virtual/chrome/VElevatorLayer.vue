<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
階を移る間の画面（フロアの設計 5.3。モック index.html の #floor-veil・#elevator-note・#elevator-shield・#floor-live と、main.js の say・setSlowNote）。
- 全面の幕 #elevator-shield：html.in-elevator の間だけ出て、押しを受ける（ページ送り・点・札・＋を効かせない）。押すと skip を知らせる（扉の動きを飛ばすのは virtual.vue）
- 「読み込んでいます…」の札 #elevator-note：8 秒たっても読み込めないとき（slowNote）、まぐさの下（--lintel-y）に出す。読み上げにも 1 度
- 動きを減らす設定の入れ替えの幕 #floor-veil：濃さは veil（景色が毎コマ渡す。0 で隠す）
- 読み上げの所 #floor-live：画面には出ない aria-live。say(text) で、同じ文でも読み直すよういったん空にし、続けて呼ばれた文は 1 つにつなげる
html.in-elevator と層の inert・焦点の控えと戻し・階の読み上げは virtual.vue（扉の知らせの聞き手）がする。
-->

<template>
<div id="floor-veil" :class="[$style.veil, 'veil']" :hidden="veil <= 0.001" :style="veil > 0.001 ? { opacity: String(Math.min(1, veil) * 0.85) } : undefined"></div>
<p id="elevator-note" :class="[$style.note, { [$style.on]: slowNote, on: slowNote }]" :style="{ '--lintel-y': `${Math.round(lintelY)}px` }" aria-hidden="true">{{ i18n.ts._hata._uiV.elevator.loading }}</p>
<div id="elevator-shield" :class="$style.shield" data-swipe-ignore aria-hidden="true" @pointerdown.prevent.stop="emit('skip')"></div>
<p id="floor-live" :class="[$style['sr-live'], 'sr-live']" aria-live="polite">{{ liveText }}</p>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 「読み込んでいます…」の札を出す */
	slowNote: boolean;
	/** 札を置く高さ（px。まぐさの下） */
	lintelY: number;
	/** 動きを減らす設定の幕の濃さ（0 で隠す） */
	veil: number;
}>();

const emit = defineEmits<{
	/** 幕を押した（扉の動きを飛ばす） */
	(ev: 'skip'): void;
}>();

const liveText = ref('');
let sayQueue: string[] | null = null;
let sayTimer: number | null = null;

/**
 * 読み上げる（画面には出ない）。同じ文でも読み直すよう、いったん空にして 40ms のあとに出す。
 * 続けて呼ばれた文は 1 つにつなげて読む（2F でロールが外れたときの知らせと「1F ラウンジへ移動しています」は
 * 同じコマで来るので、後の文で前の文が消えないように。モック main.js の say）
 */
function say(text: string) {
	if (sayQueue) {
		sayQueue.push(text);
		return;
	}
	sayQueue = [text];
	liveText.value = '';
	sayTimer = window.setTimeout(() => {
		liveText.value = (sayQueue ?? []).join(' ');
		sayQueue = null;
		sayTimer = null;
	}, 40);
}

// 札が出たとき 1 度だけ読み上げる（モックの setSlowNote。毎コマ lintelY が変わっても読み直さない）
watch(() => props.slowNote, on => {
	if (on) say(i18n.ts._hata._uiV.elevator.loading);
});

onBeforeUnmount(() => {
	if (sayTimer != null) window.clearTimeout(sayTimer);
	sayTimer = null;
	sayQueue = null;
});

defineExpose({ say });
</script>

<style lang="scss" module>
/* 全面の幕（モック index.html 957〜958 行）。押せないよう、階を移る間だけ全面を覆う */
.shield { position: fixed; inset: 0; z-index: 25; display: none; }
:global(:root.in-elevator) .shield { display: block; }
/* 8 秒たっても読み込めないとき、まぐさの下に出す一行（--lintel-y は扉の寸法から入れる） */
.note { position: fixed; left: 0; right: 0; top: var(--lintel-y, 28%); z-index: 24; margin: 18px 0 0; text-align: center; font-size: 13px; letter-spacing: .06em; color: rgba(232, 220, 200, .78); text-shadow: 0 1px 3px rgba(0,0,0,.7); opacity: 0; transition: opacity .6s ease; pointer-events: none; }
.note.on { opacity: 1; }
/* 動きを減らす設定の入れ替えの幕（扉を出さずに 300ms で景色を入れ替える。濃さは毎コマ入れる） */
.veil { position: fixed; inset: 0; z-index: 23; background: #0b0806; opacity: 0; pointer-events: none; }
.veil[hidden] { display: none; }
.sr-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .note { transition: none; } }
</style>
