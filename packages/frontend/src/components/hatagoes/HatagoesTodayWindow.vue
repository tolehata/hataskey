<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataGoes リデザインの「今日の窓」。1枚目はあいさつ、2枚目以降はコントロールパネル「HataGoesのカルーセル」で
管理者が作るお知らせ。背景・文字の位置・ぼかし・送り方もそこで決める（utility/hata-carousel.ts）。
-->
<template>
<section
	:class="$style.root"
	data-kyu-card="after"
	:data-layout="layout"
	:data-transition="settings.transition"
	:aria-roledescription="windowCopy.carousel"
	:aria-label="windowCopy.noticesGreetings"
	:data-touch-active="touchActive || undefined"
	:data-scene-current="sceneCurrent || undefined"
	:data-slot-current="slotCurrent || undefined"
	@pointerdown="onPointerDown"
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
			:aria-roledescription="windowCopy.slide"
			:aria-label="`1 / ${count}`"
			data-today-slide="greeting"
			:data-current="String(current === 0)"
			:inert="fade && current !== 0"
			:style="$slots.default ? undefined : backgroundStyle(greeting)"
			:data-season-scene="!$slots.default && greetingScene ? greetingScene : undefined"
		>
			<!-- 旗鯖fork: Hatask 統合の段階①b。PC の統合ホームでは1枚目に Hatask の日付カードを差し込む（キャンバス MergedPC）。 -->
			<slot v-if="$slots.default"/>
			<template v-else>
				<!-- 旗鯖fork(2026-11-27 利用者の指示): 季節の木（既定）のときは、明るいテーマなら草原と日替わり。草原の日は白い文字のためにベールを必ず敷く -->
				<!-- 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 季節テーマ（クリスマス・お正月）では、季節の木のかわりに季節の景色。
				景色は明るく、字はテーマの濃い色で載るので、ぼかし・ベールは敷かない。字が右寄りなら景色を左右反転して、山や小屋を字の反対側に置く -->
				<HataSeasonScene v-if="greetingScene" :class="$style.tree" :season="greetingScene" :animated="motion" :mirrored="greeting.pos === 'right'"/>
				<MkSeasonalTree v-else-if="greetingBackdrop === 'tree'" :class="$style.tree" fit="cover" :animated="motion" :showCaption="false"/>
				<HataTodayMeadow v-else-if="greetingBackdrop === 'meadow'" :class="$style.tree" :animated="motion"/>
				<img v-else-if="greeting.bg === 'image' && greeting.image" :class="$style.cover" :src="greeting.image" alt="" decoding="async" data-kyu-dim>
				<div v-if="greeting.blur > 0 && !greetingScene" :class="$style.blurLayer" data-today-blur :style="blurStyle(greeting.blur)" aria-hidden="true"></div>
				<div v-if="greetingBackdrop === 'meadow'" :class="$style.meadowShade" :data-pos="greeting.pos" aria-hidden="true" data-meadow-shade></div>
				<div v-if="(greeting.blur > 0 && !greetingScene) || greetingBackdrop === 'meadow'" :class="$style.veil" :data-pos="greeting.pos" :data-backdrop="greetingBackdrop ?? undefined" aria-hidden="true"></div>
				<!-- 旗鯖fork(2026-12-13 見直しで見つかった): 中央寄せや長い名前では、字が富士や木の濃い色に重なる。景色の枚には、字の側に紙の色の薄いベールを敷く -->
				<div v-if="greetingScene" :class="$style.sceneVeil" :data-pos="greeting.pos" aria-hidden="true" data-scene-veil></div>
				<div :class="$style.greeting" :data-pos="greeting.pos">
					<p :class="$style.date">{{ dateLabel }}</p>
					<h1 :class="$style.hello"><span v-for="line in greetingLines" :key="line">{{ line }}</span></h1>
					<p v-if="message" :class="$style.message">{{ message }}</p>
				</div>
				<div v-if="greeting.mascot && $slots.mascot" :class="$style.mascot" :data-pos="greeting.pos"><slot name="mascot"/></div>
				<!-- 旗鯖fork(2026-12-02): ハタキュテーマのスマホでは、あいさつの右下で手を振るハタキュ（夜は星を見る）。マスコットを出しているとき・文字が右寄りのときは重なるので出さない -->
				<HataKyuArt v-else-if="layout === 'mobile' && greeting.pos === 'left'" name="waving" night="stargazing" spot="hero" size="138px" bottom="14px" right="6px"/>
			</template>
		</div>
		<div
			v-for="(slide, index) in showing"
			:key="slide.id"
			:class="$style.slide"
			:aria-roledescription="windowCopy.slide"
			:aria-label="`${index + 2} / ${count}`"
			:data-today-slide="slide.kind"
			:data-current="String(current === index + 1)"
			:inert="fade && current !== index + 1"
			:style="backgroundStyle(slide)"
			:data-season-scene="slide.bg === 'tree' && season ? season : undefined"
		>
			<!-- 旗鯖fork(2026-12-13): 季節テーマでは、管理者が季節の木を選んだ枚だけを季節の景色にする（画像・単色の枚はそのまま） -->
			<HataSeasonScene v-if="slide.bg === 'tree' && season" :class="$style.tree" :season="season" :animated="motion" :mirrored="slide.pos === 'right'"/>
			<MkSeasonalTree v-else-if="slide.bg === 'tree'" :class="$style.tree" fit="cover" :animated="motion" :showCaption="false"/>
			<img v-else-if="slide.bg === 'image' && slide.image" :class="$style.cover" :src="slide.image" alt="" loading="lazy" decoding="async" data-kyu-dim>
			<div v-if="slide.blur > 0 && !(slide.bg === 'tree' && season)" :class="$style.blurLayer" data-today-blur :style="blurStyle(slide.blur)" aria-hidden="true"></div>
			<div v-if="slide.blur > 0 && !(slide.bg === 'tree' && season)" :class="$style.veil" :data-pos="slide.pos" aria-hidden="true"></div>
			<div v-if="slide.bg === 'tree' && season" :class="$style.sceneVeil" :data-pos="slide.pos" aria-hidden="true" data-scene-veil></div>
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
		<!-- 旗鯖fork(2026-11-26 利用者の指示): 最後から1枚目へも前へ進み続ける（巻き戻さない）ための、1枚目の写し。押せず、読み上げない -->
		<div v-if="wrapping" ref="ghostEl" :class="$style.slide" data-today-ghost aria-hidden="true" inert></div>
	</div>
	<template v-if="count > 1 && layout === 'desktop' && settings.arrows">
		<!-- 旗鯖fork(2026-11-26 利用者の指示): 矢印は普段は隠す。マウスはカルーセルの上にあるとき、タブレット（指）はカルーセルをタップしたときだけ出す -->
		<button type="button" :class="[$style.arrow, $style.prev]" :aria-label="windowCopy.previous" :disabled="!settings.loop && current === 0" @click="goTo(current - 1)"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
		<button type="button" :class="[$style.arrow, $style.next]" :aria-label="windowCopy.next" :disabled="!settings.loop && current === count - 1" @click="goTo(current + 1)"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
	</template>
	<div v-if="count > 1 && settings.dots" :class="$style.dots" role="group" :aria-label="windowCopy.chooseSlide">
		<button
			v-for="i in count"
			:key="i"
			type="button"
			:class="$style.dot"
			:data-current="i - 1 === current ? 'true' : undefined"
			:aria-label="windowCopyX.slide2({ i })"
			:aria-current="i - 1 === current ? 'true' : undefined"
			@click="goTo(i - 1)"
		></button>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useSlots, watch } from 'vue';
import type { HataLookInput, HataTodayWindowLayout } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 組み込みの id のほか、当てているテーマの配色も受け取る
import type { HataCarousel, HataCarouselLook, HataTodaySlide } from '@/utility/hata-carousel.js';
import MkSeasonalTree from '@/components/MkSeasonalTree.vue';
import HataTodayMeadow from '@/components/hatagoes/HataTodayMeadow.vue';
import HataSeasonScene from '@/components/hataseason/HataSeasonScene.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { prefer } from '@/preferences.js';
import { hataLookSeason, hataTodayWindowMask, isLightHataLook } from '@/utility/hata-look.js';
import { hataTodayBackdrop, hataTodayGreeting, hataTodayDateLabel, splitJapaneseLines } from '@/utility/hata-today-window.js';
import { defaultHataCarousel, hataCarouselHasButton, hataCarouselShowing } from '@/utility/hata-carousel.js';
import { i18n } from '@/i18n.js';
const windowCopy = i18n.ts._hata._hatask._todayWindow;
const windowCopyX = i18n.tsx._hata._hatask._todayWindow;

const props = withDefaults(defineProps<{
	theme: HataLookInput;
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
const ghostEl = shallowRef<HTMLElement | null>(null);
const current = ref(0);
const hovered = ref(false);
const focused = ref(false);
/** 指（タブレット）でカルーセルをタップしてから、矢印を出しておく間 */
const TOUCH_ACTIVE_MS = 3500;
const touchActive = ref(false);
let touchActiveTimer: number | undefined;

/** 指・ペンでタップしたら矢印を出し、最後のタップから少したったら隠す（マウスは乗せている間だけ CSS で出す） */
function onPointerDown(event: PointerEvent): void {
	if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
	touchActive.value = true;
	window.clearTimeout(touchActiveTimer);
	touchActiveTimer = window.setTimeout(() => { touchActive.value = false; }, TOUCH_ACTIVE_MS);
}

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
/** 前へ進み続ける（最後の次は1枚目・1枚目の前は最後。巻き戻さない）。滑る送り方でループするときだけ */
const wrapping = computed(() => settings.value.loop && count.value > 1 && !fade.value);
// 季節の木はアニメーションがオフでも表示する。止めるのは動きだけ。
const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const trackStyle = computed(() => {
	const mask = hataTodayWindowMask(props.theme, props.layout);
	return { maskImage: mask, WebkitMaskImage: mask };
});
// 旗鯖fork(2026-12-13): 季節テーマ（クリスマス・お正月）なら、その季節。ほかのテーマは null
const season = computed(() => hataLookSeason(props.theme));
/** あいさつの背景。管理者が季節の木（既定）を選んでいるときだけ日替わりにする（画像・単色はそのまま＝null） */
const greetingBackdrop = computed(() => greeting.value.bg === 'tree' ? hataTodayBackdrop(props.now ?? clock.value, isLightHataLook(props.theme), season.value) : null);
/** 旗鯖fork(2026-12-13): あいさつの枚に季節の景色を出すときの季節（季節テーマで、管理者が季節の木を選んでいるときだけ） */
const greetingScene = computed(() => greetingBackdrop.value === 'holly' || greetingBackdrop.value === 'shogatsu' ? greetingBackdrop.value : null);
const slots = useSlots();
/**
 * 旗鯖fork(2026-12-13 利用者の指摘・前からあったこと): 今の枚が、1 枚目に差し込まれた Hatask の日付カード（PC）か。
 * 点が Next Task の紙の箱の字に重なっていたので、この間は点を右上の空き（空の上）へ上げる
 */
const slotCurrent = computed(() => current.value === 0 && slots.default != null && props.layout === 'desktop');
/** 旗鯖fork(2026-12-13 見直しで見つかった): 今の枚が季節の景色か。景色は明るく、白い点・白い輪・白いボタンが溶けるので、テーマの色にする */
// 日付カードの右上の空も、明るいテーマでは草原の空で白い点が溶けるので同じにする（--hl-text は暗いテーマでは明るい色）
const sceneCurrent = computed(() => current.value === 0
	? slots.default ? slotCurrent.value : greetingScene.value != null
	: showing.value[current.value - 1]?.bg === 'tree' && season.value != null);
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

function blurStyle(blur: number): Record<string, string> {
	return { '--hg-veil-blur': `${blur}px` };
}

function onMediaChange() { systemReduced.value = media?.matches ?? false; }

function onScroll() {
	const el = trackEl.value;
	if (fade.value || !el || el.clientWidth === 0) return;
	const position = el.scrollLeft / el.clientWidth;
	// 1枚目の写しまで来たら、見えない一瞬で本物の1枚目へ戻る（手で送ったときも同じ）
	if (wrapping.value && position >= count.value - 0.01) {
		el.scrollTo?.({ left: 0, behavior: 'auto' });
		current.value = 0;
		return;
	}
	current.value = Math.min(count.value - 1, Math.max(0, Math.round(position)));
}

/** 1枚目の写しを今の1枚目からつくり直す（あいさつの時刻・Hatask の日付カードの中身が変わるので、送る直前に写す） */
function refreshGhost(): void {
	const ghost = ghostEl.value, first = trackEl.value?.firstElementChild as HTMLElement | null;
	if (!ghost || !first || first === ghost) return;
	ghost.replaceChildren(...[...first.childNodes].map(node => node.cloneNode(true)));
	ghost.style.cssText = first.style.cssText;
}

function goTo(index: number) {
	const n = count.value;
	const el = trackEl.value;
	const smooth = motion.value ? 'smooth' : 'auto';
	if (wrapping.value && el && index >= n) {
		// 最後の次：1枚目の写しへ前に進む（着いたら onScroll が本物の1枚目へ戻す）
		refreshGhost();
		current.value = 0;
		el.scrollTo?.({ left: n * el.clientWidth, behavior: smooth });
		return;
	}
	if (wrapping.value && el && index < 0) {
		// 1枚目の前：見えない一瞬で写しへ移ってから、最後へ戻る向きに進む
		refreshGhost();
		el.scrollTo?.({ left: n * el.clientWidth, behavior: 'auto' });
		current.value = n - 1;
		el.scrollTo?.({ left: (n - 1) * el.clientWidth, behavior: smooth });
		return;
	}
	const next = settings.value.loop ? (index + n) % n : Math.min(n - 1, Math.max(0, index));
	current.value = next;
	if (fade.value || !el) return;
	el.scrollTo?.({ left: next * el.clientWidth, behavior: smooth });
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
	window.clearTimeout(touchActiveTimer);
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
	// 旗鯖fork(2026-12-13): 小さな窓（PC の 5 列のホーム）で、お知らせの字を詰める（下の @container hgt-window）
	container: hgt-window / inline-size;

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

// 旗鯖fork(2026-11-27): 草原は空が明るく、ベールのふちにかかる白い文字が読めなくなるので、
// 文字の側から薄れていく影を足す（映像の今日の窓 film/scenes/mobile.ts と同じ考え方）。反対側の草原はそのまま見せる。
.meadowShade {
	position: absolute;
	inset: 0;
	// 2026-11-27 利用者の指示：灰色だと草原がくすんで見えるので、丘の色に寄せた深い緑にする。
	// 濃さは文字の箱の中の最悪の画素で測って決めた（スマホの日付11px が 4.5:1 以上、あいさつの太字が 3:1 以上）
	background: linear-gradient(to right, rgba(10, 34, 24, 0.66) 0%, rgba(10, 34, 24, 0.56) 45%, transparent 75%);
	pointer-events: none;

	&[data-pos='right'] { background: linear-gradient(to left, rgba(10, 34, 24, 0.66) 0%, rgba(10, 34, 24, 0.56) 45%, transparent 75%); }
	&[data-pos='center'] { background: linear-gradient(to top, rgba(10, 34, 24, 0.66) 0%, rgba(10, 34, 24, 0.56) 50%, transparent 85%); }
}

// Hataskey fork(2026-11-30 利用者の裁定「全体を同じ強さで」): ぼかしはスライドの絵の全体に同じ強さでかける（強さはスライドごと 0〜24px）。
// 以前は文字の側の膜（.veil）だけをぼかして上へ消していたので、下半分だけぼかしが強く見えて不自然だった（スマホで特に）。
.blurLayer {
	position: absolute;
	inset: 0;
	// 「UIにぼかし効果を使用」に従う。オフのときは、代わりに .veil を濃くする
	-webkit-backdrop-filter: var(--MI-blur, blur(var(--hg-veil-blur, 14px)));
	backdrop-filter: var(--MI-blur, blur(var(--hg-veil-blur, 14px)));
	pointer-events: none;
}

// 文字の後ろだけを暗くして読みやすくする（ぼかしは .blurLayer が全体に）。
.veil {
	position: absolute;
	bottom: 0;
	width: 70%;
	height: 82%;
	background: color-mix(in srgb, rgba(8, 10, 16, 0.72) var(--hata-no-blur-opacity, 0%), rgba(8, 10, 16, 0.5));
	pointer-events: none;

	// 旗鯖fork(2026-11-27): 草原の日は、文字の側の影（.meadowShade）と同じ深い緑に
	&[data-backdrop='meadow'] { background: color-mix(in srgb, rgba(10, 34, 24, 0.72) var(--hata-no-blur-opacity, 0%), rgba(10, 34, 24, 0.56)); }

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

// 旗鯖fork(2026-12-13): 季節の景色（HataSeasonScene）は明るいので、字は白ではなくテーマの濃い色にし、影も付けない
.slide[data-season-scene] {
	.greeting, .notice { color: var(--hl-text); text-shadow: none; }
	.date, .message, .kicker { color: var(--hl-sub); }
	// 見直しで見つかった：お知らせの字は幅いっぱいに伸び、長い題が富士・木・小屋に重なった。左右寄せのときは、広い窓では景色の空いた側に収める。
	// 狭い窓（PC の 5 列のホームで幅 200〜300px）では半分にすると題が上にはみ出すので、240px までは今までの幅のまま（画面で確かめた）
	.notice[data-pos='left'] { right: auto; max-width: min(calc(100% - 56px), max(52%, 240px)); }
	.notice[data-pos='right'] { left: auto; max-width: min(calc(100% - 56px), max(52%, 240px)); }

	.root[data-layout='mobile'] & .notice:is([data-pos='left'], [data-pos='right']) { max-width: min(calc(100% - 40px), max(52%, 240px)); }
	// 白いボタンは雪や明るい空に溶けるので、テーマの色で塗る
	.cta { background: var(--hl-accent); color: var(--hl-on-accent); }
	.cta:focus-visible { outline-color: var(--hl-accent); }
}

// 景色の枚の字の側に敷く、紙の色の薄いベール（暗くはしない）。景色は字の反対側に残る。
// 狭い窓では字が幅いっぱいになるので、半分より少し先まで敷く（富士は薄くなるが、日の丸・松・木は残る。画面で確かめた）
.sceneVeil {
	position: absolute;
	inset: 0;
	background: color-mix(in srgb, var(--hl-bg) 80%, transparent);
	pointer-events: none;

	&[data-pos='left'] {
		mask-image: linear-gradient(to right, #000 0%, #000 56%, transparent 86%);
		-webkit-mask-image: linear-gradient(to right, #000 0%, #000 56%, transparent 86%);
	}

	&[data-pos='right'] {
		mask-image: linear-gradient(to left, #000 0%, #000 56%, transparent 86%);
		-webkit-mask-image: linear-gradient(to left, #000 0%, #000 56%, transparent 86%);
	}

	&[data-pos='center'] {
		mask-image: linear-gradient(to top, #000 0%, #000 34%, transparent 72%);
		-webkit-mask-image: linear-gradient(to top, #000 0%, #000 34%, transparent 72%);
	}
}

// お正月のあいさつは、太い明朝で
.slide[data-season-scene='shogatsu'] .hello {
	font-family: 'Shippori Mincho B1', serif;
	font-weight: 800;
	letter-spacing: 0.01em;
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
	background: color-mix(in srgb, rgba(10, 12, 18, 0.72) var(--hata-no-blur-opacity, 0%), rgba(10, 12, 18, 0.45));
	color: #FFFFFF;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18px;
	cursor: pointer;
	-webkit-backdrop-filter: var(--MI-blur, blur(6px));
	backdrop-filter: var(--MI-blur, blur(6px));

	&:disabled { opacity: 0.35; cursor: default; }
	&:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
}

/*
旗鯖fork(2026-11-26 利用者の指示): 矢印は普段は隠す。
・マウスで使う PC：カルーセルの上にマウスがあるとき・キーボードで中にいるとき
・指で使うタブレット：カルーセルをタップしたとき（data-touch-active。最後のタップから 3.5 秒）
・どの端末でも、キーボードで矢印に移ったとき（:focus-visible）
*/
.arrow { opacity: 0; pointer-events: none; transition: opacity .25s ease; }
.root[data-touch-active] .arrow,
.root:has(.arrow:focus-visible) .arrow { opacity: 1; pointer-events: auto; }
@media (hover: hover) and (pointer: fine) {
	.root:is(:hover, :focus-within) .arrow { opacity: 1; pointer-events: auto; }
}
.root:is([data-touch-active], :has(.arrow:focus-visible)) .arrow:disabled { opacity: 0.35; }
@media (hover: hover) and (pointer: fine) {
	.root:is(:hover, :focus-within) .arrow:disabled { opacity: 0.35; }
}
@media (prefers-reduced-motion: reduce) {
	.arrow { transition: none; }
}

.prev { left: 10px; }
.next { right: 10px; }

// 旗鯖fork(2026-12-13 利用者の指摘・前からあったこと): PC の 5 列のホームでは窓が小さい（幅 210〜285px・高さ 116〜145px）。
// お知らせの題がどのテーマでも上にはみ出していたので、見出しの上の小さな字を省き、題は 2 行まで、ボタンは小さくして、点（下から 14〜22px）の上に収める
@container hgt-window (max-width: 300px) {
	.notice { left: 14px; right: 14px; bottom: 30px; gap: 5px; }
	.kicker { display: none; }
	.noticeTitle { font-size: 15px; line-height: 1.3; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
	.cta { height: 26px; margin-top: 0; padding: 0 12px; font-size: 12px; }
}

// 旗鯖fork(2026-12-13 利用者の指摘・前からあったこと): 長い題は、中くらいの窓（PC の 2 段組み。幅 415px ほど・高さ 270px ほど）でも上にはみ出していた。
// 下（48px）と上の余白の間に入る 3 行までにする。季節テーマの左右寄せは幅を絞るので、行が増えやすい
@container hgt-window (min-width: 301px) and (max-width: 480px) {
	.noticeTitle { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
}

// スマホの窓は、お知らせの下の端が 92px 上で、上には点（26〜34px）がある。その間に入る 2 行までにする
.root[data-layout='mobile'] .noticeTitle { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }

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

// 旗鯖fork(2026-12-13 利用者の指摘・前からあったこと): 日付カードの間は、Next Task の紙の箱に重ならないよう右上の空きへ。
// 日付カードの側が --hgt-slot-dots-* で、マスコットの丸などをよけて置き場を決める
.root[data-slot-current] .dots {
	top: var(--hgt-slot-dots-top, 12px);
	right: var(--hgt-slot-dots-right, 14px);
	left: auto;
	bottom: auto;
	transform: none;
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

// 旗鯖fork(2026-12-13 見直しで見つかった): 今の枚が季節の景色のときは、白い点と白いフォーカスの輪が雪や空に溶けるので、テーマの色にする
.root[data-scene-current] {
	.dot { background: color-mix(in srgb, var(--hl-text) 28%, transparent); }
	.dot[data-current] { background: var(--hl-text); }
	.dot:focus-visible, .arrow:focus-visible { outline-color: var(--hl-accent); }
}
</style>
