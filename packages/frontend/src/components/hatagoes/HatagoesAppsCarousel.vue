<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: Hatask 統合の段階④。Apps の画面の上のアプリ紹介カルーセル（キャンバス MergedMobile）。中身はコントロールパネル「Apps のカルーセル」で決める。
     見られないアプリ（HataFeed を使えない人の HataFeed など）は親が渡す一覧から外す。 -->
<template>
<section v-if="slides.length" :class="$style.root" :data-desktop="desktop" :data-motion="motion" :aria-roledescription="appsViewCopy.carousel" :aria-label="appsViewCopy.appIntroductions">
	<div ref="trackEl" :class="$style.track" @scroll.passive="onScroll">
		<div v-for="(slide, index) in slides" :key="slide.id" :class="$style.slide" :aria-roledescription="appsViewCopy.slide" :aria-label="`${index + 1} / ${slides.length}`" :style="{ background: colorOf(slide) }" :data-shape="slide.shape" :inert="index !== current">
			<svg :class="$style.shape" viewBox="0 0 358 144" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
				<template v-if="slide.shape === 'circle'"><circle cx="320" cy="20" r="70"/><circle cx="290" cy="130" r="40" opacity="0.8"/></template>
				<rect v-else-if="slide.shape === 'rounded'" x="250" y="-20" width="140" height="140" rx="36" transform="rotate(18 320 50)"/>
				<path v-else-if="slide.shape === 'triangle'" d="M230 160 L320 10 L410 160 Z"/>
				<path v-else d="M190 150 C 240 90, 290 170, 360 100 L380 150 Z"/>
			</svg>
			<div :class="$style.body">
				<span :class="$style.icon"><HataFeatureIcon v-if="hataFeatureForScreen(slide.app)" :feature="hataFeatureForScreen(slide.app)!" :size="desktop ? 62 : 56" mode="mono-dark"/></span>
				<span :class="$style.copy"><span :class="$style.kicker">{{ HATA_APPS_CAROUSEL_KICKERS[slide.app] }}</span><span :class="$style.text"><span v-for="line in hataAppsTextLines(slide.text)" :key="line">{{ line }}</span></span></span>
				<button type="button" :class="$style.open" :style="{ color: colorOf(slide) }" :aria-label="appsViewCopyX.open({ p: HATA_APPS_CAROUSEL_KICKERS[slide.app] })" @click="emit('open', slide.app)">{{ appsViewCopy.open2 }}</button>
			</div>
		</div>
	</div>
	<div v-if="slides.length > 1" :class="$style.dots" role="group" :aria-label="appsViewCopy.chooseSlide">
		<button v-for="i in slides.length" :key="i" type="button" :class="$style.dot" :aria-label="appsViewCopyX.slide2({ i })" :aria-current="i - 1 === current ? 'true' : undefined" @click="goTo(i - 1)"></button>
	</div>
	<button v-if="motion && slides.length > 1" type="button" :class="$style.pause" :aria-label="paused ? appsViewCopy.resumeAutoAdvance : appsViewCopy.stopAutoAdvance" @click="paused = !paused">
		<i :class="paused ? 'ti ti-player-play' : 'ti ti-player-pause'" aria-hidden="true"></i>
	</button>
</section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from 'vue';
import type { HataAppsSlide } from '@/utility/hata-apps-carousel.js';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import { prefer } from '@/preferences.js';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';
import { HATA_APPS_CAROUSEL_COLORS, HATA_APPS_CAROUSEL_KICKERS, hataAppsTextLines } from '@/utility/hata-apps-carousel.js';
import { i18n } from '@/i18n.js';
const appsViewCopy = i18n.ts._hata._hatask._appsCarouselView;
const appsViewCopyX = i18n.tsx._hata._hatask._appsCarouselView;

const props = defineProps<{ slides: readonly HataAppsSlide[]; desktop?: boolean }>();
const emit = defineEmits<{ open: [screenId: string] }>();

const trackEl = shallowRef<HTMLElement | null>(null);
const current = ref(0);
const paused = ref(false);
const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined;
const systemReduced = ref(media?.matches ?? false);
const motion = computed(() => prefer.r.animation.value && !systemReduced.value);

function syncMotion(): void { systemReduced.value = media?.matches ?? false; }

function colorOf(slide: HataAppsSlide): string {
	return HATA_APPS_CAROUSEL_COLORS.find(color => color.id === slide.color)?.color ?? HATA_APPS_CAROUSEL_COLORS[0].color;
}

function onScroll(): void {
	const el = trackEl.value;
	if (!el || el.clientWidth === 0) return;
	current.value = Math.min(props.slides.length - 1, Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
}

function goTo(index: number): void {
	const n = props.slides.length;
	if (n === 0) return;
	current.value = (index + n) % n;
	const el = trackEl.value;
	if (!el) return;
	const direction = window.getComputedStyle(el).direction === 'rtl' ? -1 : 1;
	el.scrollTo({ left: current.value * el.clientWidth * direction, behavior: motion.value ? 'smooth' : 'auto' });
}

watch(() => props.slides.length, length => {
	if (current.value >= length) current.value = Math.max(0, length - 1);
});

watchEffect(onCleanup => {
	const track = trackEl.value;
	if (!track || !motion.value || paused.value || props.slides.length < 2) return;
	const next = current.value + 1;
	const timer = window.setInterval(() => {
		if (!window.document.hidden && !track.contains(window.document.activeElement)) goTo(next);
	}, 8000);
	onCleanup(() => window.clearInterval(timer));
});

onMounted(() => media?.addEventListener('change', syncMotion));
onBeforeUnmount(() => media?.removeEventListener('change', syncMotion));
</script>

<style lang="scss" module>
.root { position: relative; height: 144px; border-radius: 20px; overflow: hidden; flex: none; }

.track {
	position: absolute;
	inset: 0;
	display: flex;
	overflow-x: auto;
	scroll-snap-type: x mandatory;
	scrollbar-width: none;
	overscroll-behavior-x: contain;

	&::-webkit-scrollbar { display: none; }
}

.slide { position: relative; flex: 0 0 100%; height: 100%; overflow: hidden; scroll-snap-align: start; }

.shape {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	fill: rgba(255, 255, 255, 0.1);
}

.body {
	position: absolute;
	inset: 0;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 16px 18px 22px;
	color: #FFFFFF;
}

.icon { flex: none; width: 56px; height: 56px; display: flex; }

.copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }

.kicker { font-family: Righteous, sans-serif !important; font-synthesis: none; font-size: 12px; letter-spacing: 0.1em; opacity: 0.85; }

.text {
	font-family: 'Zen Old Mincho', serif;
	font-weight: 700;
	font-size: 16px;
	line-height: 1.4;

	> span { display: block; }
}

.open {
	flex: none;
	height: 36px;
	padding: 0 14px;
	border: 0;
	border-radius: 999px;
	background: #FFFFFF;
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;

	&:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
}

.root[data-desktop='true'] {
	width: min(100%, 720px);
	height: auto;
	margin-inline: auto;
	.track, .body { position: relative; }
	.slide { height: auto; }
	.body { min-height: 144px; padding: 16px clamp(18px, 4%, 34px) 30px; gap: 18px; }
	.icon { width: 62px; height: 62px; }
	.text { font-size: clamp(18px, 2.55cqi, 25px); }
}

.dots { position: absolute; inset-inline: 40px; bottom: 1px; display: flex; justify-content: center; }

.dot, .pause {
	display: grid;
	place-items: center;
	min-width: 26px;
	height: 26px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: white;
	cursor: pointer;
	&:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
}

.dot::before {
	content: '';
	width: 6px;
	height: 6px;
	border-radius: 999px;
	background: rgba(255, 255, 255, .5);
}
.dot { flex: 0 1 26px; min-width: 0; }
.dot[aria-current='true']::before { width: 16px; background: currentColor; }
.root[data-motion='true'] .dot::before { transition: width .3s, background-color .3s; }
.pause { position: absolute; inset-inline-end: 6px; bottom: 1px; }
</style>
