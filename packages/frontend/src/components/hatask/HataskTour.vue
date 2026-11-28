<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 新デザインの Hatask チュートリアル（キャンバス「Hatask チュートリアル（新規・移行時）」）。
はじめての人は Welcome → ToDo → きもち → おはな → アプリ → You're All Set、前のバージョンから来た人は NEW LOOK → You're All Set。
テーマは HataGoes 全体で共有していて、HataGoes を開いたときのテーマ選択で先に選んでいるので、キャンバスのテーマの段は外した（利用者の裁定）。
見せるだけの部品で、「見た」の記録は親（pages/hatask.vue）が Hatask の設定に保存する。
-->
<template>
<div ref="rootEl" :class="$style.root" class="hg-new-home" :data-motion="String(motion)" :style="rootStyle" role="dialog" aria-modal="true" :aria-labelledby="titleId" @keydown.tab="trapFocus">
	<div :class="$style.column">
		<header :class="$style.head"><span :class="$style.word">Hatask</span><span :class="$style.step">{{ index + 1 }} / {{ steps.length }}</span></header>

		<main :key="current" :class="[$style.body, $style.rise]">
			<section v-if="current === 'welcome'" :class="$style.center">
				<div :class="[$style.logoTile, $style.wave]"><HataAppMark app="hatask" :size="74" cut="var(--hl-bg)"/></div>
				<h1 :id="titleId" :class="$style.display"><span>Welcome to</span><span :class="$style.accent">Hatask</span></h1>
				<p :class="$style.mincho"><span>毎日を、</span><span>すこしずつ整える場所。</span></p>
			</section>

			<section v-else-if="current === 'newlook'" :class="$style.center">
				<span :class="$style.badge">NEW LOOK</span>
				<h1 :id="titleId" :class="$style.minchoTitle"><span>Hataskが、</span><span>新しくなりました。</span></h1>
				<p :class="$style.lead"><span>これまでのテーマは終わり、</span><span>新しい20のテーマに</span><span>生まれ変わりました。</span></p>
				<p :class="$style.note"><span>ToDoや記録は、</span><span>そのまま引き継がれています。</span></p>
			</section>

			<section v-else-if="current === 'ready'" :class="$style.center">
				<div :class="[$style.check, $style.wave]"><svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg></div>
				<h1 :id="titleId" :class="$style.display">You're All Set</h1>
				<p :class="$style.mincho"><span>さあ、</span><span>はじめよう。</span></p>
			</section>

			<section v-else :class="$style.feature">
				<div :class="$style.demo" aria-hidden="true">
					<template v-if="current === 'todo'">
						<div v-for="(todo, i) in DEMO_TODOS" :key="todo.title" :class="[$style.demoTodo, $style.rise]" :style="{ animationDelay: `${0.1 + i * 0.12}s` }"><span :class="$style.demoBox" :data-done="todo.done"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span><span :class="$style.demoText" :data-done="todo.done">{{ todo.title }}</span></div>
					</template>
					<template v-else-if="current === 'feeling'">
						<div :class="$style.demoMoods">
							<span v-for="(mood, i) in HATA_MOODS" :key="mood.level" :class="[$style.demoMood, $style.rise]" :data-on="mood.level === 4" :style="{ animationDelay: `${0.08 + i * 0.06}s` }"><svg width="26" height="26" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="14" cy="14" r="11"/><circle cx="10" cy="11.5" r="0.9" fill="currentColor"/><circle cx="18" cy="11.5" r="0.9" fill="currentColor"/><path :d="mood.mouth"/></svg></span>
						</div>
						<div :class="$style.demoWeek">
							<span v-for="(color, i) in DEMO_WEEK" :key="i" :class="[$style.demoBar, $style.rise]" :data-empty="!color" :style="{ animationDelay: `${0.3 + i * 0.05}s`, background: color ?? undefined }"></span>
						</div>
					</template>
					<div v-else-if="current === 'garden'" :class="$style.demoGarden">
						<svg :class="$style.wave" width="150" height="150" viewBox="0 0 74 74" fill="none"><circle cx="37" cy="37" r="32" stroke="var(--hl-line)" stroke-width="5"/><circle cx="37" cy="37" r="32" stroke="var(--hl-accent)" stroke-width="5" stroke-linecap="round" stroke-dasharray="201" stroke-dashoffset="60" transform="rotate(-90 37 37)"/><path d="M37 52V28M37 38c-4-3-7-9-6-14M37 33c4-3 7-8 6-13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
						<span :class="$style.water"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>Water</span>
					</div>
					<div v-else-if="current === 'apps'" :class="$style.demoApps">
						<span v-for="(app, i) in DEMO_APPS" :key="app.feature" :class="[$style.demoApp, $style.rise]" :style="{ animationDelay: `${0.06 + i * 0.05}s` }"><HataFeatureIcon :feature="app.feature" :size="52" mode="theme"/><span>{{ app.label }}</span></span>
					</div>
				</div>
				<div :class="$style.featureCopy">
					<h1 :id="titleId" :class="$style.featureTitle">{{ feature?.title }}</h1>
					<p :class="$style.featureLead"><span>{{ feature?.line1 }}</span><span>{{ feature?.line2 }}</span></p>
				</div>
			</section>
		</main>

		<footer :class="$style.foot">
			<div role="group" aria-label="すすみ具合" :class="$style.dots">
				<span v-for="(step, i) in steps" :key="step" :class="$style.dot" :data-on="i === index" :aria-label="`${i + 1} / ${steps.length}`" :aria-current="i === index ? 'step' : undefined"></span>
			</div>
			<div :class="$style.buttons">
				<button v-if="index > 0" type="button" :class="[$style.back, $style.press]" aria-label="もどる" @click="index--"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button>
				<button ref="nextEl" type="button" :class="[$style.next, $style.press]" @click="next">{{ last ? 'Start' : 'Next' }}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
			</div>
		</footer>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
import type { HataFeature } from '@/utility/hata-feature-icon.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import { prefer } from '@/preferences.js';
import { HATA_MOODS } from '@/utility/hata-home-data.js';
import { hataLookVars } from '@/utility/hata-look.js';

type Step = 'welcome' | 'newlook' | 'todo' | 'feeling' | 'garden' | 'apps' | 'ready';
type FeatureStep = 'todo' | 'feeling' | 'garden' | 'apps';

const props = defineProps<{
	theme: HataLookTheme;
	/** 前のバージョンから来た人。true なら NEW LOOK → You're All Set だけ。 */
	migrating: boolean;
}>();

const emit = defineEmits<{ done: [] }>();

const FEATURES: Record<FeatureStep, { title: string; line1: string; line2: string }> = {
	todo: { title: 'Hatask ToDo', line1: 'やることを書いて、', line2: '終わったらチェック。' },
	feeling: { title: 'Now Feeling', line1: 'いまのきもちを、', line2: '1タップでのこせます。' },
	garden: { title: 'Flowers', line1: 'ToDoを終えると花しずく。', line2: '水をあげて、花を育てよう。' },
	apps: { title: 'Hatask App', line1: 'カレンダーやごはん、レシピも、', line2: 'ここからひらけます。' },
};
// 見本（キャンバスどおり）。本人の記録は使わない。
const DEMO_TODOS = [{ title: '年賀状の住所を確認する', done: true }, { title: '冬用タイヤの予約', done: false }, { title: '図書館に本を返す', done: false }] as const;
const DEMO_WEEK = ['#F0C48A', '#B9C0CC', null, '#7E9CC8', '#F0C48A', '#F29E5C', '#F0C48A'] as const;
const DEMO_APPS: readonly { feature: HataFeature; label: string }[] = [
	{ feature: 'cal', label: 'カレンダー' }, { feature: 'todo', label: 'ToDo' }, { feature: 'mood', label: 'きもち' }, { feature: 'meal', label: 'ごはん' },
	{ feature: 'recipe', label: 'レシピ' }, { feature: 'garden', label: 'おはな' }, { feature: 'ranking', label: 'ランキング' }, { feature: 'settings', label: '見た目' },
];

const titleId = useId();
const rootEl = shallowRef<HTMLElement | null>(null);
const nextEl = shallowRef<HTMLButtonElement | null>(null);
const index = ref(0);
const systemReduced = ref(false);
let media: MediaQueryList | undefined;
let previousFocus: HTMLElement | null = null;

const steps = computed<Step[]>(() => props.migrating ? ['newlook', 'ready'] : ['welcome', 'todo', 'feeling', 'garden', 'apps', 'ready']);
const current = computed<Step>(() => steps.value[Math.min(index.value, steps.value.length - 1)]);
const feature = computed(() => (FEATURES as Partial<Record<Step, { title: string; line1: string; line2: string }>>)[current.value] ?? null);
const last = computed(() => index.value >= steps.value.length - 1);
const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const rootStyle = computed(() => hataLookVars(props.theme));

function next(): void {
	if (last.value) emit('done');
	else index.value++;
}

// 段が変わったら「次へ」にフォーカスを戻す（読み上げは見出しから）。
watch(index, () => { void nextTick(() => nextEl.value?.focus({ preventScroll: true })); });

function trapFocus(event: KeyboardEvent): void {
	const items = [...(rootEl.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
	if (!items.length) return;
	const first = items[0], end = items[items.length - 1];
	if (event.shiftKey && window.document.activeElement === first) { event.preventDefault(); end.focus(); } else if (!event.shiftKey && window.document.activeElement === end) { event.preventDefault(); first.focus(); }
}

function onMediaChange(): void { systemReduced.value = media?.matches ?? false; }

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	previousFocus = window.document.activeElement as HTMLElement | null;
	void nextTick(() => nextEl.value?.focus({ preventScroll: true }));
});

onBeforeUnmount(() => {
	media?.removeEventListener?.('change', onMediaChange);
	if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
});
</script>

<style lang="scss">
@use "./hatask-fonts.scss";
</style>

<style lang="scss" module>
// 寸法・色はキャンバス「Hatask チュートリアル」（390×844）。PC では同じ列を真ん中に置く。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	position: fixed;
	inset: 0;
	z-index: 9000;
	overflow-y: auto;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	// 段階⑤: オーロラ系統のにじみは画面に固定する（入れ子の面どうしで継ぎ目が出ない）
	background-attachment: fixed;
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	word-break: auto-phrase;
	line-break: strict;
	display: flex;
	justify-content: center;
	transition: background-color 0.6s, color 0.6s;

	button { font-family: inherit; }
	button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 3px; }
}

.column {
	box-sizing: border-box;
	width: 100%;
	max-width: 440px;
	min-height: 100%;
	display: flex;
	flex-direction: column;
}

.head {
	box-sizing: border-box;
	height: 50px;
	padding: 14px 18px 0;
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.word { font-family: 'Righteous', sans-serif; font-size: 18px; }
.step { font-family: 'Righteous', sans-serif; font-size: 13px; color: var(--hl-muted); }

.body {
	flex: 1;
	position: relative;
	padding: 18px 24px 0;
	display: flex;
	flex-direction: column;
}

.center {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 20px;
	padding-bottom: 40px;
	text-align: center;
}

.logoTile {
	width: 120px;
	height: 120px;
	border-radius: 36px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
}

.check {
	width: 108px;
	height: 108px;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	display: flex;
	align-items: center;
	justify-content: center;
}

.display {
	margin: 0;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 36px;
	line-height: 1.15;
	letter-spacing: 0.02em;

	span { display: block; }
}

.accent { color: var(--hl-accent); }

.mincho {
	margin: 0;
	font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif;
	font-size: 18px;
	line-height: 1.8;
	color: var(--hl-sub);

	span { display: block; }
}

.badge {
	padding: 5px 14px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 13px;
	letter-spacing: 0.1em;
}

.minchoTitle {
	margin: 0;
	font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif;
	font-weight: 700;
	font-size: 28px;
	line-height: 1.45;

	span { display: block; }
}

.lead {
	margin: 0;
	font-size: 15px;
	line-height: 1.85;
	color: var(--hl-sub);

	span { display: block; }
}

.note {
	margin: 0;
	font-size: 13px;
	line-height: 1.8;
	color: var(--hl-muted);

	span { display: block; }
}

.feature { flex: 1; display: flex; flex-direction: column; gap: 22px; }

.demo {
	box-sizing: border-box;
	height: 300px;
	padding: 18px;
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-radius: 26px;
	background: var(--hl-panel);
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 10px;
}

.demoTodo {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 12px 14px;
	border-radius: 14px;
	background: var(--hl-panel2);
}

.demoBox {
	flex: none;
	box-sizing: border-box;
	width: 22px;
	height: 22px;
	border: 2px solid var(--hl-line2);
	border-radius: 7px;
	color: transparent;
	display: flex;
	align-items: center;
	justify-content: center;

	&[data-done='true'] { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); }
}

.demoText {
	font-size: 14px;

	&[data-done='true'] { color: var(--hl-muted); text-decoration: line-through; }
}

.demoMoods { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }

.demoMood {
	height: 60px;
	border: 1px solid var(--hl-line);
	border-radius: 13px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;

	&[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-text); }
}

.demoWeek { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; margin-top: 10px; }

.demoBar {
	display: block;
	box-sizing: border-box;
	height: 22px;
	border-radius: 7px;

	&[data-empty='true'] { border: 1px dashed var(--hl-line2); }
}

.demoGarden { display: flex; flex-direction: column; align-items: center; gap: 12px; }

.water {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 16px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 15px;
}

.demoApps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 4px; }

.demoApp {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6px;
	font-size: 11px;
}

.featureCopy { display: flex; flex-direction: column; gap: 8px; }

.featureTitle {
	margin: 0;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 30px;
	letter-spacing: 0.02em;
}

.featureLead {
	margin: 0;
	font-size: 16px;
	line-height: 1.8;
	color: var(--hl-sub);

	span { display: block; }
}

.foot { padding: 16px 24px 30px; display: flex; flex-direction: column; gap: 16px; }

.dots { display: flex; justify-content: center; gap: 6px; }

.dot {
	display: block;
	width: 8px;
	height: 8px;
	border-radius: 999px;
	background: var(--hl-line2);
	transition: width 0.45s $ease, background-color 0.3s;

	&[data-on='true'] { width: 24px; background: var(--hl-accent); }
}

.buttons { display: flex; gap: 10px; }

.back {
	flex: none;
	width: 54px;
	height: 54px;
	padding: 0;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.next {
	flex: 1;
	height: 54px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-family: 'Righteous', sans-serif !important;
	font-size: 18px;
	letter-spacing: 0.04em;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	cursor: pointer;
	transition: background-color 0.6s, color 0.6s, transform 0.18s $ease;
}

.root[data-motion='true'] {
	.rise { animation: hgRise 0.72s $ease both; }
	.wave { animation: hgWelcome 1.5s $ease both; transform-origin: 50% 100%; }
	.press:active { transform: scale(0.95); }
}

.root[data-motion='false'] {
	transition: none;

	.dot, .next { transition: none; }
}

@keyframes hgRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes hgWelcome {
	0% { opacity: 0; transform: translateY(-8px) scale(0.9) rotate(0deg); }
	16% { opacity: 1; transform: translateY(0) scale(1.02) rotate(0deg); }
	30% { transform: scale(1) rotate(-2.4deg); }
	44% { transform: rotate(2deg); }
	58% { transform: rotate(-1.4deg); }
	72% { transform: rotate(0.8deg); }
	86%, 100% { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
	.rise, .wave { animation: none !important; }
	.root, .dot, .next { transition: none; }
}
</style>
