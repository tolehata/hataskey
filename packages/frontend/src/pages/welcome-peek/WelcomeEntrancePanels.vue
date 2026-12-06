<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div class="entrance-panels" data-welcome-entrance-panels :data-mobile="mobile" :data-motion="canAnimate" :data-panel="modelValue">
	<div
		ref="viewport"
		class="entrance-viewport"
		data-entrance-viewport
		:style="panelHeight == null ? undefined : { height: `${panelHeight}px` }"
		:data-height-ease="heightEase || undefined"
		@scroll.passive="onScroll"
		@scrollend="onScroll"
		@pointerdown.passive="onTouchStart"
		@touchstart.passive="onTouchStart"
		@pointerup.passive="onTouchEnd"
		@pointercancel.passive="onTouchEnd"
		@touchend.passive="onTouchEnd"
		@touchcancel.passive="onTouchEnd"
		@wheel.passive="interruptForNativeScroll"
	>
		<section ref="loginPanel" class="entrance-panel" data-entrance-panel="login" :inert="modelValue !== 0" :aria-hidden="modelValue !== 0" :aria-label="lang === 'ja' ? entranceCopy.log : 'Login'">
			<slot name="login"></slot>
		</section>
		<section ref="appsPanel" class="entrance-panel" data-entrance-panel="apps" :inert="modelValue !== 1" :aria-hidden="modelValue !== 1" aria-label="Hataskey Apps">
			<slot name="apps"></slot>
		</section>
	</div>
	<button v-if="!mobile" type="button" class="entrance-arrow" data-entrance-arrow :aria-label="label(modelValue === 0 ? 1 : 0)" @click="select(modelValue === 0 ? 1 : 0)">
		<i :class="modelValue === 0 ? 'ti ti-chevron-right' : 'ti ti-chevron-left'" aria-hidden="true"></i>
	</button>
	<div v-else class="entrance-dots" role="group" :aria-label="lang === 'ja' ? entranceCopy.choosePanel : 'Choose a panel'">
		<button type="button" class="entrance-dot" data-entrance-dot="0" :aria-label="label(0)" :aria-pressed="modelValue === 0" @click="select(0)"><span aria-hidden="true"></span></button>
		<button type="button" class="entrance-dot" data-entrance-dot="1" :aria-label="label(1)" :aria-pressed="modelValue === 1" @click="select(1)"><span aria-hidden="true"></span></button>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { i18n } from '@/i18n.js';
const entranceCopy = i18n.ts._hata._welcome._entrance;

const props = defineProps<{ modelValue: 0 | 1; mobile: boolean; motion: boolean; lang: 'ja' | 'en' }>();
const emit = defineEmits<{ 'update:modelValue': [value: 0 | 1] }>();
const viewport = ref<HTMLElement>();
const loginPanel = ref<HTMLElement>();
const appsPanel = ref<HTMLElement>();
const panelHeight = ref<number>();
const reducedMotion = ref(false);
const canAnimate = computed(() => props.motion && !reducedMotion.value);
let media: MediaQueryList | undefined;
let observer: ResizeObserver | undefined;
let settleTimer: number | undefined;
let measuredWidth = 0;
let frame: number | undefined;
let animation: { from: number; to: number; width: number; startedAt?: number } | undefined;
const slideDuration = 560;
// 旗鯖fork(2026-11-19 利用者の指摘): スマホで左右にスワイプすると背景が変わらず、動きがガタガタしていた。
// ・指が触れているあいだは選んだことにしない（止まった半端な位置で決めない）。指を離して落ち着いたら、近いほうの面に決める（iPhone の小数の位置でも決まる）
// ・指で動かしているあいだは高さを変えない（毎フレーム高さを変えると、下の中身が動いてガタつく）。落ち着いたら、なめらかに行き先の高さへ
let touching = false;
let nativeSwipe = false;
const heightEase = ref(false);
let heightEaseTimer: number | undefined;

function label(index: 0 | 1) {
	if (index === 1) return props.lang === 'ja' ? entranceCopy.showHataskeyApps : 'Show Hataskey Apps';
	return props.lang === 'ja' ? entranceCopy.showLogin : 'Show login';
}

function clearSettleTimer() {
	if (settleTimer !== undefined) window.clearTimeout(settleTimer);
	settleTimer = undefined;
}

function measureHeight() {
	const element = viewport.value;
	if (!element?.clientWidth || !loginPanel.value || !appsPanel.value) return;
	if (nativeSwipe && !animation) return;
	// Height follows the displayed horizontal position, including native swipes
	// and interrupted slides. A separate CSS transition would lag behind it or
	// snap to the target when an inner opening animation changes the measurement.
	const progress = Math.min(1, Math.max(0, element.scrollLeft / element.clientWidth));
	const loginHeight = loginPanel.value.offsetHeight;
	const appsHeight = appsPanel.value.offsetHeight;
	panelHeight.value = loginHeight + (appsHeight - loginHeight) * progress;
}

function stopAnimation(restoreSnap = true) {
	if (frame !== undefined) window.cancelAnimationFrame(frame);
	frame = undefined;
	animation = undefined;
	if (restoreSnap && viewport.value) viewport.value.style.scrollSnapType = '';
}

function align(animate: boolean) {
	const element = viewport.value;
	clearSettleTimer();
	stopAnimation(false);
	if (!element?.clientWidth) {
		if (element) element.style.scrollSnapType = '';
		return;
	}
	measureHeight();
	const left = element.clientWidth * props.modelValue;
	const from = element.scrollLeft;
	// Mandatory snapping can correct intermediate script positions. Suspend it
	// only for button-driven motion; native swipes keep the browser's snap behavior.
	element.style.scrollSnapType = 'none';
	if (!animate || !canAnimate.value || Math.abs(left - from) < 1) {
		element.scrollTo({ left, behavior: 'instant' });
		element.style.scrollSnapType = '';
		measureHeight();
		return;
	}
	// Cancel any browser-owned smooth scroll at its current displayed position.
	element.scrollTo({ left: from, behavior: 'instant' });
	const current = { from, to: left, width: element.clientWidth, startedAt: undefined as number | undefined };
	animation = current;
	const tick = (now: number) => {
		if (animation !== current) return;
		frame = undefined;
		if (element.clientWidth !== current.width || !canAnimate.value) {
			align(false);
			return;
		}
		current.startedAt ??= now;
		const progress = Math.min(1, Math.max(0, (now - current.startedAt) / slideDuration));
		const eased = progress * progress * (3 - 2 * progress);
		element.scrollLeft = current.from + (current.to - current.from) * eased;
		measureHeight();
		if (progress === 1) stopAnimation();
		else frame = window.requestAnimationFrame(tick);
	};
	frame = window.requestAnimationFrame(tick);
}

function select(index: 0 | 1) {
	if (index === props.modelValue) align(true);
	else emit('update:modelValue', index);
}

function onScroll() {
	clearSettleTimer();
	if (!animation) nativeSwipe = true;
	measureHeight();
	if (animation) return;
	// scrollend is unavailable in some webviews. Only commit a settled native
	// swipe; the intermediate frames of a button transition are not selections.
	settleTimer = window.setTimeout(settleNativeSwipe, 140);
}

function settleNativeSwipe() {
	settleTimer = undefined;
	const element = viewport.value;
	if (!element?.clientWidth) return;
	// A finger can pause between the two snap points. Keep the current panel
	// accessible while it is still touching; after release, the nearer panel wins.
	if (touching) return;
	const index = element.scrollLeft >= element.clientWidth / 2 ? 1 : 0;
	nativeSwipe = false;
	heightEase.value = true;
	if (heightEaseTimer !== undefined) window.clearTimeout(heightEaseTimer);
	heightEaseTimer = window.setTimeout(() => { heightEase.value = false; heightEaseTimer = undefined; }, 320);
	measureHeight();
	if (index !== props.modelValue) emit('update:modelValue', index);
}

function onTouchStart() {
	touching = true;
	interruptForNativeScroll();
}

function onTouchEnd() {
	if (!touching) return;
	touching = false;
	// The browser may already have finished snapping while the finger was down.
	if (!animation) { clearSettleTimer(); settleTimer = window.setTimeout(settleNativeSwipe, 140); }
}

function interruptForNativeScroll() {
	if (!animation) return;
	// Do not interpret pointer coordinates or wheel deltas. The browser takes
	// over scrolling, including vertical gestures and pinch zoom, unchanged.
	stopAnimation();
	onScroll();
}

function onReducedMotion(event: MediaQueryListEvent) {
	reducedMotion.value = event.matches;
	if (event.matches) align(false);
}

watch(() => props.modelValue, () => align(true), { flush: 'post' });
watch(() => props.mobile, () => align(false), { flush: 'post' });
watch(() => props.motion, value => {
	if (!value) align(false);
}, { flush: 'post' });

onMounted(() => {
	media = window.matchMedia('(prefers-reduced-motion: reduce)');
	reducedMotion.value = media.matches;
	media.addEventListener('change', onReducedMotion);
	measuredWidth = viewport.value?.clientWidth ?? 0;
	align(false);
	observer = new ResizeObserver(() => {
		const width = viewport.value?.clientWidth ?? 0;
		if (width !== measuredWidth) {
			measuredWidth = width;
			align(false);
		} else measureHeight();
	});
	for (const element of [viewport.value, loginPanel.value, appsPanel.value]) {
		if (element) observer.observe(element);
	}
});

onBeforeUnmount(() => {
	clearSettleTimer();
	if (heightEaseTimer !== undefined) window.clearTimeout(heightEaseTimer);
	stopAnimation();
	observer?.disconnect();
	media?.removeEventListener('change', onReducedMotion);
});
</script>

<style scoped>
.entrance-panels { display: grid; grid-template-columns: 40px minmax(0, 1fr) 40px; gap: 8px; min-width: 0; }
.entrance-viewport { grid-column: 2; grid-row: 1; display: flex; align-items: flex-start; min-width: 0; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; scroll-snap-type: x mandatory; scroll-behavior: auto; scrollbar-width: none; transition: none; }
.entrance-viewport::-webkit-scrollbar { display: none; }
.entrance-viewport[data-height-ease] { transition: height .28s cubic-bezier(.22,1,.36,1); }
.entrance-panel { display: flow-root; flex: 0 0 100%; width: 100%; min-width: 0; box-sizing: border-box; scroll-snap-align: start; overflow-wrap: anywhere; }
.entrance-arrow, .entrance-dot { appearance: none; border: 0; font: inherit; color: var(--hk-fgStrong); background: transparent; cursor: pointer; }
.entrance-arrow { grid-column: 3; grid-row: 1; align-self: center; display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; font-size: 24px; }
.entrance-panels[data-panel='1'] .entrance-arrow { grid-column: 1; }
.entrance-arrow:hover, .entrance-dot:hover { background: var(--hk-tabActiveBg); }
.entrance-arrow:focus-visible, .entrance-dot:focus-visible { outline: 2px solid var(--hk-accentInk); outline-offset: -2px; }
.entrance-panels[data-mobile='true'] { grid-template-columns: minmax(0, 1fr); gap: 0; }
.entrance-panels[data-mobile='true'] .entrance-viewport { grid-column: 1; }
.entrance-dots { display: flex; justify-content: center; }
.entrance-dot { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border-radius: 50%; }
.entrance-dot span { width: 6px; height: 6px; border-radius: 50%; background: var(--hk-fgStrong); opacity: .3; }
.entrance-dot[aria-pressed='true'] span { background: var(--hk-accentInk); opacity: 1; }
@media (prefers-reduced-motion: reduce) { .entrance-panels[data-motion] .entrance-viewport { scroll-behavior: auto; transition: none; } }
</style>
