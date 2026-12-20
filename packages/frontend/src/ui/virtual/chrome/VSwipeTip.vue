<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
焚き火のページの「左右にスワイプして行き来できます」の案内（モック ui/swipe-tip.js と index.html の .swipe-tip・.st-* の写し）。
小さな絵の中で、指がページの帯をつまんで左右に動かし、焚き火の両どなりにページがあることを見せる。
いつ出すかは logic/swipe-tip.js が決め、親（virtual.vue）が open で出し入れする。ここは出し入れと見た目だけ。
open が true になると hidden を外し、2 コマ待って on を付ける（ふわっと出す）。false になると on を外し、400ms 後に hidden にする。
still は動きを減らす設定のとき（絵を止め、両向きの矢印だけ見せる）。閉じるボタンは close を出す。
モックとの違い：文は言語ファイル（_hata._uiV.swipeTip）にある。題の 2 つの span は「、」の所で折り返すためのもの（モックと同じ）。
-->

<template>
<section
	:class="[$style['swipe-tip'], $style.glass, 'swipe-tip', 'glass', { [$style.still]: still, still: still, [$style.on]: isOn, on: isOn }]"
	role="dialog"
	aria-modal="false"
	aria-labelledby="swipe-tip-title"
	:hidden="isHidden"
>
	<button type="button" :class="[$style['glass-btn'], $style['icon-btn'], $style.small, $style['swipe-tip-close'], 'glass-btn', 'icon-btn', 'small', 'swipe-tip-close']" :aria-label="i18n.ts._hata._uiV.swipeTip.close" :title="i18n.ts._hata._uiV.swipeTip.close" @click="emit('close')">
		<i class="ti ti-x" aria-hidden="true"></i>
	</button>
	<div :class="$style['swipe-tip-stage']" aria-hidden="true">
		<i class="ti ti-chevron-left" :class="[$style['swipe-tip-chev'], $style.l]"></i>
		<div :class="$style['swipe-tip-strip']">
			<span v-for="p in strip" :key="p.icon" :class="[$style['st-card'], { [$style.fire]: p.fire }]">
				<i :class="`ti ti-${p.icon}`"></i>
			</span>
		</div>
		<i class="ti ti-chevron-right" :class="[$style['swipe-tip-chev'], $style.r]"></i>
		<i class="ti ti-hand-finger" :class="$style['swipe-tip-hand']"></i>
	</div>
	<p id="swipe-tip-title" :class="$style['swipe-tip-title']">
		<span>{{ i18n.ts._hata._uiV.swipeTip.titleA }}</span><span>{{ i18n.ts._hata._uiV.swipeTip.titleB }}</span>
	</p>
</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { anchorIcon } from './floor-display.js';
import type { VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 出しているか */
	open: boolean;
	floor?: VFloor;
	/** 動きを減らす設定のとき（絵を止める） */
	still?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

// 案内の中央も、画面下のページの点と同じ階の絵にする。
const strip = computed(() => [
	{ icon: 'messages', fire: false },
	{ icon: anchorIcon(props.floor ?? 1), fire: true },
	{ icon: 'star', fire: false },
	{ icon: 'home', fire: false },
]);

const isHidden = ref(true);
const isOn = ref(false);
let hideTimer = 0;
/** 出すときの「一コマ置く」を取り消すための番号 */
let showToken = 0;

function show() {
	window.clearTimeout(hideTimer);
	isHidden.value = false;
	const token = ++showToken;
	// 一コマ置いてから、ふわっと出す
	requestAnimationFrame(() => requestAnimationFrame(() => { if (token === showToken) isOn.value = true; }));
}

function hide() {
	showToken++;
	isOn.value = false;
	window.clearTimeout(hideTimer);
	hideTimer = window.setTimeout(() => { isHidden.value = true; }, 400);
}

watch(() => props.open, open => { if (open) show(); else hide(); }, { immediate: true });
onBeforeUnmount(() => {
	showToken++;
	window.clearTimeout(hideTimer);
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* ガラス（モック index.html の .glass・.glass-btn・.icon-btn の共有の規則） */
.glass { @include g.glass; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* ここから index.html 653〜691 行の .swipe-tip・.st-* の写し */
.swipe-tip { position: absolute; left: 50%; bottom: calc(max(10px, env(safe-area-inset-bottom)) + 150px); width: min(360px, calc(100vw - 28px)); box-sizing: border-box; padding: 16px 18px 17px; border-radius: 26px; text-align: center; opacity: 0; transform: translate(-50%, 14px) scale(.98); transition: opacity .45s ease, transform .55s cubic-bezier(.2, .75, .2, 1); pointer-events: none; z-index: 6; }
.swipe-tip.on { opacity: 1; transform: translate(-50%, 0) scale(1); pointer-events: auto; }
.swipe-tip[hidden] { display: none; }
.swipe-tip-close { position: absolute; top: 10px; right: 10px; }
.swipe-tip-stage { position: relative; height: 78px; margin: 2px 26px 10px; overflow: hidden; -webkit-mask-image: linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent); mask-image: linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent); }
/* 真ん中の「いま見ているページ」を、やわらかい光でそっと示す（線の枠は付けない） */
.swipe-tip-stage::before { content: ''; position: absolute; left: 50%; top: 8px; width: 64px; height: 50px; transform: translateX(-50%); border-radius: 16px; background: radial-gradient(closest-side, rgba(255,207,138,.22), transparent); }
.swipe-tip-strip { position: absolute; top: 13px; left: calc(50% - 88px); display: flex; gap: 10px; animation: st-drag 5.6s cubic-bezier(.55, .05, .3, 1) infinite; }
.st-card { width: 52px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: rgba(255,255,255,.09); box-shadow: inset 0 1px 0 rgba(255,255,255,.14); color: var(--ink-dim); font-size: 20px; }
.st-card.fire { background: linear-gradient(160deg, rgba(255,190,110,.32), rgba(255,140,80,.14)); color: var(--warm); box-shadow: inset 0 1px 0 rgba(255,230,190,.35), 0 0 18px rgba(255,170,90,.28); }
.swipe-tip-hand { position: absolute; left: calc(50% - 11px); top: 42px; font-size: 26px; color: #fff8ee; filter: drop-shadow(0 3px 6px rgba(0,0,0,.45)); transform-origin: 50% 20%; animation: st-hand 5.6s cubic-bezier(.55, .05, .3, 1) infinite; }
.swipe-tip-chev { position: absolute; top: 22px; font-size: 18px; color: var(--ink-dim); opacity: .55; }
.swipe-tip-chev.l { left: 2px; animation: st-chev-l 5.6s ease-in-out infinite; }
.swipe-tip-chev.r { right: 2px; animation: st-chev-r 5.6s ease-in-out infinite; }
.swipe-tip-title { margin: 0 8px; font-size: 15px; font-weight: 700; letter-spacing: .02em; color: var(--ink); }
.swipe-tip-title span { display: inline-block; }
/* 指が帯をつまんで動かす：左へ（右のページが真ん中に）→ 戻す → 右へ（左のページが真ん中に）→ 戻す */
@keyframes st-drag { 0%, 10% { transform: translateX(0); } 28%, 40% { transform: translateX(-62px); } 58%, 62% { transform: translateX(0); } 80%, 90% { transform: translateX(62px); } 98%, 100% { transform: translateX(0); } }
@keyframes st-hand {
	0% { transform: translate(0, 5px) scale(1); }
	8%, 10% { transform: translate(0, 0) scale(.9); }
	28% { transform: translate(-62px, 0) scale(.9); }
	32%, 37% { transform: translate(-62px, 5px) scale(1); }
	40% { transform: translate(-62px, 0) scale(.9); }
	58%, 62% { transform: translate(0, 0) scale(.9); }
	80% { transform: translate(62px, 0) scale(.9); }
	84%, 88% { transform: translate(62px, 5px) scale(1); }
	90% { transform: translate(62px, 0) scale(.9); }
	98% { transform: translate(0, 0) scale(.9); }
	100% { transform: translate(0, 5px) scale(1); }
}
@keyframes st-chev-l { 0%, 8%, 30%, 100% { transform: translateX(0); opacity: .45; } 18% { transform: translateX(-4px); opacity: 1; } }
@keyframes st-chev-r { 0%, 60%, 82%, 100% { transform: translateX(0); opacity: .45; } 70% { transform: translateX(4px); opacity: 1; } }
/* 動きを減らす設定：絵は止め、両向きの矢印をはっきり見せる */
.swipe-tip.still .swipe-tip-strip, .swipe-tip.still .swipe-tip-hand, .swipe-tip.still .swipe-tip-chev { animation: none; }
.swipe-tip.still .swipe-tip-chev { opacity: .9; }
@media (prefers-reduced-motion: reduce) {
	.swipe-tip-strip, .swipe-tip-hand, .swipe-tip-chev { animation: none; }
	.swipe-tip-chev { opacity: .9; }
	.swipe-tip { transition: opacity .2s ease; transform: translate(-50%, 0); }
}
</style>
