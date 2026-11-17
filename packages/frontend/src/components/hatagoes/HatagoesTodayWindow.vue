<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataGoes リデザインの「今日の窓」。1枚目はあいさつ、2枚目以降はコントロールパネル「HataGoesのカルーセル」で
管理者が作るお知らせ。背景・文字の位置・ぼかし・送り方もそこで決める（utility/hata-carousel.ts）。
-->
<template>
<section
	:class="$style.root"
	:data-layout="layout"
	:data-transition="settings.transition"
	aria-roledescription="カルーセル"
	aria-label="お知らせとあいさつ"
	@pointerenter="hovered = true"
	@pointerleave="hovered = false"
	@focusin="focused = true"
	@focusout="focused = false"
>
	<div
		ref="trackEl"
		:class="$style.track"
		:style="trackStyle"
		data-today-track
		@scroll.passive="onScroll"
		@touchstart.passive="onTouchStart"
		@touchend.passive="onTouchEnd"
	>
		<div
			:class="$style.slide"
			aria-roledescription="スライド"
			:aria-label="`1 / ${count}`"
			data-today-slide="greeting"
			:data-current="String(current === 0)"
			:inert="fade && current !== 0"
			:style="backgroundStyle(greeting)"
		>
			<MkSeasonalTree v-if="greeting.bg === 'tree'" :class="$style.tree" fit="cover" :animated="motion" :showCaption="false"/>
			<img v-else-if="greeting.bg === 'image' && greeting.image" :class="$style.cover" :src="greeting.image" alt="" decoding="async">
			<div v-if="greeting.blur > 0" :class="$style.veil" :data-pos="greeting.pos" :style="veilStyle(greeting.blur)" aria-hidden="true"></div>
			<div :class="$style.greeting" :data-pos="greeting.pos">
				<p :class="$style.date">{{ dateLabel }}</p>
				<h1 :class="$style.hello"><span v-for="line in greetingLines" :key="line">{{ line }}</span></h1>
				<p v-if="message" :class="$style.message">{{ message }}</p>
			</div>
			<div v-if="greeting.mascot && $slots.mascot" :class="$style.mascot" :data-pos="greeting.pos"><slot name="mascot"/></div>
		</div>
		<div
			v-for="(slide, index) in showing"
			:key="slide.id"
			:class="$style.slide"
			aria-roledescription="スライド"
			:aria-label="`${index + 2} / ${count}`"
			:data-today-slide="slide.kind"
			:data-current="String(current === index + 1)"
			:inert="fade && current !== index + 1"
			:style="backgroundStyle(slide)"
		>
			<MkSeasonalTree v-if="slide.bg === 'tree'" :class="$style.tree" fit="cover" :animated="motion" :showCaption="false"/>
			<img v-else-if="slide.bg === 'image' && slide.image" :class="$style.cover" :src="slide.image" alt="" loading="lazy" decoding="async">
			<div v-if="slide.blur > 0" :class="$style.veil" :data-pos="slide.pos" :style="veilStyle(slide.blur)" aria-hidden="true"></div>
			<div :class="$style.notice" :data-pos="slide.pos">
				<p v-if="slide.kicker" :class="$style.kicker">{{ slide.kicker }}</p>
				<h2 :class="$style.noticeTitle"><span v-for="(line, lineIndex) in titleLines(slide.title)" :key="lineIndex">{{ line }}</span></h2>
				<a
					v-if="hataCarouselHasButton(slide)"
					:class="$style.cta"
					:href="slide.link"
					:target="slide.link.startsWith('/') ? undefined : '_blank'"
					:rel="slide.link.startsWith('/') ? undefined : 'noopener noreferrer'"
					:style="slide.bg === 'solid' ? { color: slide.color } : undefined"
					@click="onCta($event, slide)"
				>{{ slide.button }}</a>
			</div>
		</div>
	</div>
	<template v-if="count > 1 && layout === 'desktop' && settings.arrows">
		<button type="button" :class="[$style.arrow, $style.prev]" aria-label="前へ" :disabled="!settings.loop && current === 0" @click="goTo(current - 1)"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
		<button type="button" :class="[$style.arrow, $style.next]" aria-label="次へ" :disabled="!settings.loop && current === count - 1" @click="goTo(current + 1)"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
	</template>
	<div v-if="count > 1 && settings.dots" :class="$style.dots" role="group" aria-label="スライドを選ぶ">
		<button
			v-for="i in count"
			:key="i"
			type="button"
			:class="$style.dot"
			:data-current="i - 1 === current ? 'true' : undefined"
			:aria-label="`${i}枚目`"
			:aria-current="i - 1 === current ? 'true' : undefined"
			@click="goTo(i - 1)"
		></button>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { HataLookTheme, HataTodayWindowLayout } from '@/utility/hata-look.js';
import type { HataCarousel, HataCarouselLook, HataTodaySlide } from '@/utility/hata-carousel.js';
import MkSeasonalTree from '@/components/MkSeasonalTree.vue';
import { prefer } from '@/preferences.js';
import { hataTodayWindowMask } from '@/utility/hata-look.js';
import { hataTodayGreeting, hataTodayDateLabel, splitJapaneseLines } from '@/utility/hata-today-window.js';
import { defaultHataCarousel, hataCarouselHasButton, hataCarouselShowing } from '@/utility/hata-carousel.js';

const props = withDefaults(defineProps<{
	theme: HataLookTheme;
	layout?: HataTodayWindowLayout;
	userName?: string | null;
	message?: string | null;
	carousel?: HataCarousel | null;
	/** テスト用。省略時は1分ごとに更新する */
	now?: Date | null;
}>(), { layout: 'desktop', userName: null, message: null, carousel: null, now: null });

// アプリ内の行き先（`/` 始まり）を押したときは、親に移動を任せる。
const emit = defineEmits<{ navigate: [href: string] }>();

const fallback = defaultHataCarousel();
const trackEl = shallowRef<HTMLElement | null>(null);
const current = ref(0);
const hovered = ref(false);
const focused = ref(false);
const clock = ref(new Date());
const systemReduced = ref(false);
let media: MediaQueryList | undefined;
let clockTimer: number | undefined;
let advanceTimer: number | undefined;
let touchX: number | null = null;

const settings = computed(() => props.carousel?.settings ?? fallback.settings);
const greeting = computed(() => props.carousel?.greeting ?? fallback.greeting);
const showing = computed(() => hataCarouselShowing(props.carousel?.slides ?? [], props.now ?? clock.value));
const count = computed(() => 1 + showing.value.length);
const fade = computed(() => settings.value.transition === 'fade');
// 季節の木はアニメーションがオフでも表示する。止めるのは動きだけ。
const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const trackStyle = computed(() => {
	const mask = hataTodayWindowMask(props.theme, props.layout);
	return { maskImage: mask, WebkitMaskImage: mask };
});
const greetingLines = computed(() => hataTodayGreeting(props.now ?? clock.value, props.userName));
const dateLabel = computed(() => hataTodayDateLabel(props.now ?? clock.value, props.layout === 'desktop'));

/** 見出しは管理者が入れた改行で分け、改行が無ければ「、」「。」で分ける。 */
function titleLines(title: string): string[] {
	const lines = title.split('\n').map(line => line.trim()).filter(line => line !== '');
	return lines.length > 1 ? lines : splitJapaneseLines(lines[0] ?? title);
}

/** 季節の木・画像の下地と、単色の背景。画像が無いときは色で埋める。 */
function backgroundStyle(look: HataCarouselLook): Record<string, string> | undefined {
	if (look.bg === 'solid' || (look.bg === 'image' && !look.image)) return { background: look.color };
	return undefined;
}

function veilStyle(blur: number): Record<string, string> {
	return { '--hg-veil-blur': `${blur}px` };
}

function onMediaChange() { systemReduced.value = media?.matches ?? false; }

function onScroll() {
	const el = trackEl.value;
	if (fade.value || !el || el.clientWidth === 0) return;
	current.value = Math.min(count.value - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)));
}

function goTo(index: number) {
	const n = count.value;
	const next = settings.value.loop ? (index + n) % n : Math.min(n - 1, Math.max(0, index));
	current.value = next;
	const el = trackEl.value;
	if (fade.value || !el) return;
	el.scrollTo?.({ left: next * el.clientWidth, behavior: motion.value ? 'smooth' : 'auto' });
}

// フェードのときはトラックが動かないので、横のスワイプで送る。
function onTouchStart(event: TouchEvent) {
	touchX = fade.value && event.touches.length === 1 ? event.touches[0].clientX : null;
}

function onTouchEnd(event: TouchEvent) {
	if (touchX == null) return;
	const dx = (event.changedTouches[0]?.clientX ?? touchX) - touchX;
	touchX = null;
	if (Math.abs(dx) > 40) goTo(current.value + (dx < 0 ? 1 : -1));
}

function onCta(event: MouseEvent, slide: HataTodaySlide) {
	// 外部リンクは新しいタブで開き、アプリ内の行き先は親に任せる。
	if (slide.link.startsWith('/')) {
		event.preventDefault();
		emit('navigate', slide.link);
	}
}

function scheduleAdvance() {
	window.clearTimeout(advanceTimer);
	advanceTimer = undefined;
	const s = settings.value;
	if (!s.auto || count.value < 2 || !motion.value || (s.pauseHover && hovered.value) || focused.value) return;
	if (!s.loop && current.value >= count.value - 1) return;
	advanceTimer = window.setTimeout(() => { goTo(current.value + 1); scheduleAdvance(); }, s.interval * 1000);
}

watch([count, motion, hovered, focused, settings], scheduleAdvance);
watch(count, n => { if (current.value >= n) goTo(0); });

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	if (!props.now) clockTimer = window.setInterval(() => { clock.value = new Date(); }, 60_000);
	scheduleAdvance();
});

onBeforeUnmount(() => {
	media?.removeEventListener?.('change', onMediaChange);
	window.clearInterval(clockTimer);
	window.clearTimeout(advanceTimer);
});

defineExpose({ goTo, current });
</script>

<style lang="scss" module>
// 寸法・文字の大きさはキャンバス「HataGoes ホーム リデザイン」の Main / Mobile、
// 文字の位置・ぼかしの形は CarouselAdmin のプレビューに合わせる。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	position: relative;
	flex: none;
	overflow: hidden;
	border-radius: 22px;
	aspect-ratio: 640 / 420;
	background: var(--hl-bg, #0E1117);
	isolation: isolate;

	&[data-layout='mobile'] {
		border-radius: 0;
		aspect-ratio: 390 / 290;
	}
}

.track {
	position: absolute;
	inset: 0;
	display: flex;
	overflow-x: auto;
	overflow-y: hidden;
	scroll-snap-type: x mandatory;
	scrollbar-width: none;
	overscroll-behavior-x: contain;

	&::-webkit-scrollbar { display: none; }

	.root[data-transition='fade'] & {
		display: block;
		overflow: hidden;
		scroll-snap-type: none;
	}
}

.slide {
	position: relative;
	flex: 0 0 100%;
	height: 100%;
	overflow: hidden;
	scroll-snap-align: start;
	scroll-snap-stop: always;

	.root[data-transition='fade'] & {
		position: absolute;
		inset: 0;
		opacity: 0;
		transition: opacity 0.7s $ease;

		&[data-current='true'] { z-index: 1; opacity: 1; }

		@media (prefers-reduced-motion: reduce) { transition: none; }
	}
}

.tree, .cover {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}

.cover { object-fit: cover; }

// 文字の後ろだけを暗くぼかし、背景そのものは全体が見えるようにする。強さはスライドごと（0〜24px）。
.veil {
	position: absolute;
	bottom: 0;
	width: 70%;
	height: 82%;
	background: rgba(8, 10, 16, 0.5);
	-webkit-backdrop-filter: blur(var(--hg-veil-blur, 14px));
	backdrop-filter: blur(var(--hg-veil-blur, 14px));
	pointer-events: none;

	&[data-pos='left'] {
		left: 0;
		mask-image: radial-gradient(120% 115% at 0% 100%, #000 36%, rgba(0, 0, 0, 0.55) 56%, transparent 80%);
		-webkit-mask-image: radial-gradient(120% 115% at 0% 100%, #000 36%, rgba(0, 0, 0, 0.55) 56%, transparent 80%);
	}

	&[data-pos='right'] {
		right: 0;
		mask-image: radial-gradient(120% 115% at 100% 100%, #000 36%, rgba(0, 0, 0, 0.55) 56%, transparent 80%);
		-webkit-mask-image: radial-gradient(120% 115% at 100% 100%, #000 36%, rgba(0, 0, 0, 0.55) 56%, transparent 80%);
	}

	&[data-pos='center'] {
		left: 0;
		width: 100%;
		mask-image: linear-gradient(to top, #000 30%, transparent 85%);
		-webkit-mask-image: linear-gradient(to top, #000 30%, transparent 85%);
	}

	.root[data-layout='mobile'] & {
		width: 76%;
		height: 86%;

		&[data-pos='left'] {
			mask-image: radial-gradient(120% 110% at 0% 85%, #000 34%, rgba(0, 0, 0, 0.55) 54%, transparent 78%);
			-webkit-mask-image: radial-gradient(120% 110% at 0% 85%, #000 34%, rgba(0, 0, 0, 0.55) 54%, transparent 78%);
		}

		&[data-pos='right'] {
			mask-image: radial-gradient(120% 110% at 100% 85%, #000 34%, rgba(0, 0, 0, 0.55) 54%, transparent 78%);
			-webkit-mask-image: radial-gradient(120% 110% at 100% 85%, #000 34%, rgba(0, 0, 0, 0.55) 54%, transparent 78%);
		}

		&[data-pos='center'] { width: 100%; }
	}
}

// 下のフェードにかからない高さに置く。
.greeting, .notice {
	position: absolute;
	display: flex;
	flex-direction: column;
	color: #FFFFFF;

	&[data-pos='right'] { align-items: flex-end; text-align: right; }
	&[data-pos='center'] { align-items: center; text-align: center; }
}

.greeting {
	left: 24px;
	bottom: 46px;
	max-width: 50%;
	gap: 6px;
	text-shadow: 0 1px 14px rgba(0, 0, 0, 0.4);

	&[data-pos='right'] { left: auto; right: 24px; }
	&[data-pos='center'] { left: 10%; right: 10%; max-width: none; }

	.root[data-layout='mobile'] & {
		left: 20px;
		bottom: 92px;
		max-width: 56%;
		gap: 3px;
		text-shadow: 0 1px 12px rgba(0, 0, 0, 0.4);

		&[data-pos='right'] { left: auto; right: 20px; }
		&[data-pos='center'] { left: 8%; right: 8%; max-width: none; }
	}
}

.notice {
	left: 28px;
	right: 28px;
	bottom: 48px;
	gap: 8px;
	text-shadow: 0 1px 14px rgba(0, 0, 0, 0.3);

	&[data-pos='center'] { left: 10%; right: 10%; }

	.root[data-layout='mobile'] & {
		left: 20px;
		right: 20px;
		bottom: 92px;
		gap: 6px;

		&[data-pos='center'] { left: 8%; right: 8%; }
	}
}

.date {
	margin: 0;
	font-size: 12px;
	color: #DDE1E9;

	.root[data-layout='mobile'] & { font-size: 11px; }
}

.hello, .noticeTitle {
	margin: 0;
	font-family: 'Zen Old Mincho', serif;
	font-weight: 700;

	> span { display: block; }
}

.hello {
	font-size: 28px;
	line-height: 1.3;
	letter-spacing: 0.02em;

	.root[data-layout='mobile'] & { font-size: 22px; letter-spacing: 0; }
}

.noticeTitle {
	font-size: 26px;
	line-height: 1.35;

	.root[data-layout='mobile'] & { font-size: 21px; }
}

.message {
	margin: 0;
	font-size: 13px;
	color: #E6E9EF;

	.root[data-layout='mobile'] & { font-size: 12px; }
}

.kicker {
	margin: 0;
	font-family: 'Righteous', sans-serif;
	font-size: 14px;
	letter-spacing: 0.12em;
	text-transform: uppercase;
	color: rgba(255, 255, 255, 0.78);

	.root[data-layout='mobile'] & { font-size: 12px; }
}

.cta {
	align-self: flex-start;
	display: flex;
	align-items: center;
	box-sizing: border-box;
	height: 40px;
	margin-top: 4px;
	padding: 0 18px;
	border-radius: 999px;
	background: #FFFFFF;
	color: #1C2433;
	font-size: 14px;
	font-weight: 700;
	text-decoration: none;
	text-shadow: none;

	&:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }

	.notice[data-pos='right'] & { align-self: flex-end; }
	.notice[data-pos='center'] & { align-self: center; }

	.root[data-layout='mobile'] & {
		height: 36px;
		margin-top: 0;
		padding: 0 16px;
		font-size: 13px;
	}
}

// 文字を右下に置いたときは、マスコットの○を左へよける。
.mascot {
	position: absolute;
	right: 18px;
	bottom: 42px;

	&[data-pos='right'] { right: auto; left: 18px; }

	.root[data-layout='mobile'] & { bottom: 96px; }
}

.arrow {
	position: absolute;
	z-index: 2;
	top: 50%;
	margin-top: -20px;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: rgba(10, 12, 18, 0.45);
	color: #FFFFFF;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18px;
	cursor: pointer;
	-webkit-backdrop-filter: blur(6px);
	backdrop-filter: blur(6px);

	&:disabled { opacity: 0.35; cursor: default; }
	&:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
}

.prev { left: 10px; }
.next { right: 10px; }

.dots {
	position: absolute;
	z-index: 2;
	left: 50%;
	bottom: 14px;
	transform: translateX(-50%);
	display: flex;
	gap: 6px;

	.root[data-layout='mobile'] & {
		top: 26px;
		bottom: auto;
	}
}

.dot {
	width: 8px;
	height: 8px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.5);
	cursor: pointer;
	transition: width 0.45s $ease, background-color 0.3s;

	&[data-current] {
		width: 22px;
		background: #FFFFFF;
	}

	&:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }

	@media (prefers-reduced-motion: reduce) { transition: none; }
}
</style>
