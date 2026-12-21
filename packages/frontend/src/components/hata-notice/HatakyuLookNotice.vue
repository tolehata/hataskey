<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<HataNoticeFrame ref="frame" :layout="layout" :label="notice.title" :theme="pick" :width="540" @dismiss="choose('later')" @closed="emit('closed')">
	<div :class="$style.body">
		<div :class="$style.brand"><HataAppWordmark app="hatask" inheritColor/></div>
		<h2 :class="$style.title">{{ notice.title }}</h2>
		<div
			:class="$style.preview"
			:data-kyu="kyuLook ?? undefined"
			:data-season="season ?? undefined"
			:style="season ? hataSeasonVars(season) : undefined"
			aria-hidden="true"
			inert
		>
			<HataKyuLayer v-if="kyuLook && !shellKyu"/>
			<HataskTutorialShell layout="mobile" view="home" themePreview :onDark="!isLightHataLook(pick)">
				<HatagoesTodayWindow
					:key="pick"
					:class="[$style.today, prefer.r.animation.value && $style.animate]"
					:theme="pick"
					layout="mobile"
					:now="previewDate"
					:userName="notice.sampleName"
				/>
			</HataskTutorialShell>
		</div>
		<div :class="$style.choices" role="radiogroup" :aria-label="i18n.ts.theme" @keydown="onChoiceKey">
			<HataSlidingPill :selected="group" :activeClass="$style.active"/>
			<button
				v-for="id in groups" :key="id" type="button" role="radio"
				:class="[$style.choice, group === id && $style.active]"
				:aria-checked="group === id" :tabindex="group === id ? 0 : -1"
				:disabled="busy" @click="group = id"
			>{{ id === 'hatakyu' ? i18n.ts._hata._look._families.hatakyu : hataLookLocalName(id) }}</button>
		</div>
		<div v-if="!season" :class="[$style.choices, $style.variants]" role="radiogroup" :aria-label="copy.chooseLabel" @keydown="onChoiceKey">
			<HataSlidingPill :selected="variant" :activeClass="$style.active"/>
			<button
				v-for="id in HATA_KYU_LOOKS" :key="id" type="button" role="radio"
				:class="[$style.choice, variant === id && $style.active]"
				:aria-checked="variant === id" :tabindex="variant === id ? 0 : -1"
				:disabled="busy" @click="variant = id"
			>{{ hataLookLocalName(id) }}</button>
		</div>
		<p v-else :class="$style.caption">{{ notice[season] }}</p>
		<p v-if="failed" :class="$style.error" role="alert">{{ copy.saveError }}</p>
		<div :class="$style.actions">
			<button type="button" class="hn-press" :class="$style.later" :disabled="busy" @click="choose('later')">{{ copy.later }}</button>
			<button type="button" class="hn-press" :class="$style.primary" :disabled="busy" :aria-busy="busy" @click="applyPick">
				<i v-if="busy" class="ti ti-loader-2" :class="$style.spin" aria-hidden="true"></i>
				<span>{{ busy ? copy.saving : copyX.apply({ name: pickName }) }}</span>
			</button>
		</div>
	</div>
</HataNoticeFrame>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import HataSlidingPill from '@/components/HataSlidingPill.vue';
import HatagoesTodayWindow from '@/components/hatagoes/HatagoesTodayWindow.vue';
import HataskTutorialShell from '@/components/hatask/tutorial/HataskTutorialShell.vue';
import HataNoticeFrame from '@/components/hata-notice/HataNoticeFrame.vue';
import HataKyuLayer from '@/components/hatakyu/HataKyuLayer.vue';
import { hataLookLocalName, hataLookSeason, hataLookSeasonPick, isLightHataLook } from '@/utility/hata-look.js';
import { hataSeasonVars } from '@/utility/hata-season-art.js';
import { HATA_KYU_LOOKS, provideHataKyuLook } from '@/utility/hata-kyu-look.js';
import type { HataKyuLook } from '@/utility/hata-kyu-look.js';
import type { HatakyuLookNoticeChoice, HataskNoticeTheme } from '@/utility/hatakyu-look-notice.js';
import { useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import { prefer } from '@/preferences.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

const notice = i18n.ts._hataskThemeNotice;
const copy = i18n.ts._hata._hatakyuLookNotice;
const copyX = i18n.tsx._hata._hatakyuLookNotice;

const props = defineProps<{
	layout: 'dialog' | 'sheet';
	/** はじめに選んでおくテーマ */
	initial: HataKyuLook;
	/** テーマを保存する。失敗したら例外 */
	apply: (theme: HataskNoticeTheme) => Promise<void>;
}>();

const emit = defineEmits<{
	(ev: 'done', choice: HatakyuLookNoticeChoice): void;
	(ev: 'closed'): void;
}>();

const frame = ref<InstanceType<typeof HataNoticeFrame> | null>(null);
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- はじめの選択だけを受け取り、あとは利用者が選ぶ
const variant = ref<HataKyuLook>(props.initial);
const groups = ['hatakyu', 'holly', 'shogatsu'] as const;
const group = ref<typeof groups[number]>(hataLookSeasonPick('holly') ? 'holly' : hataLookSeasonPick('shogatsu') ? 'shogatsu' : 'hatakyu');
const pick = computed(() => group.value === 'hatakyu' ? variant.value : group.value);
const pickName = computed(() => hataLookLocalName(pick.value));
const season = computed(() => hataLookSeason(pick.value));
const busy = ref(false);
const failed = ref(false);
let chosen = false;

// シェルがハタキュを表示中なら、手描き線の SVG フィルターを共用する。
const shellKyu = !!window.document.getElementById('hata-kyu-wobble');
const kyuLook = provideHataKyuLook(() => pick.value, { art: () => useHatakyuBranding(), motion: () => prefer.r.animation.value });
const previewDate = computed(() => {
	if (pick.value === 'holly') return new Date(2026, 11, 24, 19);
	if (pick.value === 'shogatsu') return new Date(2027, 0, 1, 8);
	return new Date(2026, 11, 21, pick.value === 'rakugaki' ? 12 : 20);
});

function onChoiceKey(event: KeyboardEvent): void {
	if (busy.value) return;
	const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
	if (step === 0) return;
	event.preventDefault();
	const radios = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
	const index = radios.findIndex(button => button.getAttribute('aria-checked') === 'true');
	const next = radios[(index + step + radios.length) % radios.length];
	next.click();
	next.focus();
}

async function applyPick(): Promise<void> {
	if (busy.value || chosen) return;
	busy.value = true;
	failed.value = false;
	const theme = pick.value;
	try {
		await props.apply(theme);
	} catch {
		// 保存できなかった。閉じずに、もう一度押せるようにする（あとで、でも閉じられる）
		failed.value = true;
		busy.value = false;
		return;
	}
	chosen = true;
	emit('done', theme);
	os.toast(copyX.applied({ name: hataLookLocalName(theme) }));
	void frame.value?.leave();
}

function choose(choice: 'later'): void {
	if (busy.value || chosen) return;
	chosen = true;
	emit('done', choice);
	void frame.value?.leave();
}
</script>

<style lang="scss" module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.brand {
	text-align: center;
	color: var(--hl-accent);
	font-size: 24px;
	line-height: 1;
}

.title {
	margin: 0;
	text-align: center;
	font-size: clamp(17px, 4.5vw, 21px);
	line-height: 1.4;
	text-wrap: balance;
}

.preview {
	position: relative;
	isolation: isolate;
	container-type: inline-size;
	height: clamp(270px, 43dvh, 380px);
	overflow: hidden;
	border: 1px solid var(--hl-line2);
	border-radius: 20px;
	pointer-events: none;
}

/* 低い画面でも、実際の「今日」のあいさつが枠の上に切れない高さを確保する。 */
@media (max-height: 780px), (max-width: 375px) {
	.preview > [data-theme-preview] { zoom: .8; }
}

@media (max-height: 650px) {
	.body { gap: 8px; }
}

.preview .today[data-layout='mobile'] {
	flex: 1;
	min-height: 0;
	aspect-ratio: auto;
	border-radius: 18px;
	margin: 6px 10px 10px;
}

@media (prefers-reduced-motion: no-preference) {
	.animate {
		animation: reveal .3s ease-out;
	}
}

@keyframes reveal {
	from { opacity: .45; translate: 0 4px; }
}

.choices {
	position: relative;
	isolation: isolate;
	display: flex;
	padding: 4px;
	border-radius: 999px;
	background: var(--hl-panel2);
}

.choices > [data-pill-indicator],
.choices:not([data-pill-ready]) > .active {
	background: var(--hl-accent);
}

.choice {
	flex: 1;
	min-width: 0;
	min-height: 38px;
	padding: 4px;
	border: none;
	border-radius: 999px;
	font: inherit;
	font-size: clamp(12px, 3.8vw, 14px);
	font-weight: 700;
	background: transparent;
	color: var(--choice-fg, var(--hl-sub));
	cursor: pointer;
}

.choice:hover:not(:disabled) { --choice-fg: var(--hl-text); }
.choice:disabled { cursor: default; }
.choice:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.choices > .choice.active { color: var(--hl-on-accent); }
.choices[data-pill-ready] > .choice {
	color: color-mix(in srgb, var(--hl-on-accent) calc(var(--hata-pill-cover, 0) * 100%), var(--choice-fg, var(--hl-sub)));
}

.variants {
	width: min(100%, 272px);
	box-sizing: border-box;
	align-self: center;
}

.caption {
	display: grid;
	place-items: center;
	min-height: 46px;
	margin: 0;
	font-size: 14px;
	color: var(--hl-sub);
	text-align: center;
	text-wrap: balance;
}

.error {
	margin: 0;
	font-size: 13px;
	font-weight: 700;
	color: var(--hl-text);
	padding-left: 10px;
	border-left: 3px solid #E5484D;
}

.actions {
	display: flex;
	gap: 10px;
}

.later,
.primary {
	flex: 1;
	min-width: 0;
	height: 48px;
	border-radius: 999px;
	font: inherit;
	font-size: 15px;
	cursor: pointer;
}

.later {
	border: 1px solid var(--hl-line2);
	background: transparent;
	color: var(--hl-text);
}

.primary {
	flex: 1.4;
	border: 0;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
	font-weight: 700;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
}

.later:disabled,
.primary:disabled {
	cursor: default;
	opacity: .7;
}

.spin {
	font-size: 18px;
}

@media (prefers-reduced-motion: no-preference) {
	.spin {
		animation: hnKyuSpin .9s linear infinite;
	}
}

@keyframes hnKyuSpin {
	to { rotate: 360deg; }
}

</style>
