<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-11-26 キャンバス HatadyTimelineUIS* / HatadyTimelineUI*・版 192): Hataskey UI S・Hataskey UI の
Hatady タイムラインの絞り込みを、上のナビの2段目にまとめる。
範囲（選んだところにピルが滑る）→ 活動の種類（札のボタン。押すと下に札の一覧）→ 期間（カレンダーのボタン）→（UI S の PC は）更新。
layout='band' は UI S の PC：タイムラインの上の帯（2026-11-26 利用者の指摘で Hatady の名前と説明の行は外した）。'row' はタブの帯の下にくっつける2段目だけ。
-->
<template>
<div ref="rootEl" :class="$style.root" :data-variant="variant" :data-layout="layout" :data-tone="tone" :data-motion="motion" data-hatady-filter-bar @keydown.esc="open = null">
	<div :class="$style.row" role="toolbar" :aria-label="tlFilterCopy.hatadyFilters">
		<div :class="$style.seg" role="radiogroup" :aria-label="tlFilterCopy.recordScope">
			<span :class="$style.pill" :style="{ transform: `translateX(${scopeIndex * 100}%)` }" aria-hidden="true"></span>
			<button v-for="option in scopes" :key="option.value" type="button" role="radio" :class="$style.segButton" :aria-checked="option.value === filter.scope" :aria-label="option.label" :title="option.label" @click="pickScope(option.value)">
				<!-- スマホ（短い名前）は幅が足りず名前が切れるので、札の絵は出さない -->
				<i v-if="labels === 'full'" :class="option.icon" aria-hidden="true"></i><span>{{ labels === 'full' ? option.label : option.short }}</span>
			</button>
		</div>
		<button type="button" :class="$style.kind" :data-on="filter.kind !== 'all' || undefined" :data-open="open === 'kind' || undefined" aria-haspopup="dialog" :aria-expanded="open === 'kind'" :aria-label="tlFilterCopyX.kindWith({ label: kind.label })" :title="tlFilterCopyX.kindWith({ label: kind.label })" @click="toggle('kind')">
			<i :class="kind.icon" aria-hidden="true"></i><span v-if="labels === 'full'">{{ kind.label }}</span><i class="ti ti-chevron-down" :class="$style.chevron" aria-hidden="true"></i>
		</button>
		<button type="button" :class="$style.icon" :data-on="filter.period.preset !== 'all' || open === 'period' || undefined" aria-haspopup="dialog" :aria-expanded="open === 'period'" :aria-label="tlFilterCopyX.periodWith({ periodLabel })" :title="tlFilterCopyX.periodWith({ periodLabel })" @click="toggle('period')"><i class="ti ti-calendar" aria-hidden="true"></i></button>
		<button v-if="refresh" type="button" :class="$style.icon" :aria-label="tlFilterCopy.refreshTimeline" :title="tlFilterCopy.refreshTimeline" @click="emit('refresh')"><i class="ti ti-refresh" aria-hidden="true"></i></button>
	</div>
	<div v-if="open === 'kind'" :class="$style.pop" role="dialog" :aria-label="tlFilterCopy.activityType">
		<p :class="$style.popTitle">{{ tlFilterCopy.activityType }}</p>
		<div :class="$style.chips">
			<button v-for="option in kinds" :key="option.value" type="button" :class="$style.chip" :aria-pressed="option.value === filter.kind" @click="pickKind(option.value)"><i :class="option.icon" aria-hidden="true"></i>{{ option.label }}</button>
		</div>
	</div>
	<div v-if="open === 'period'" :class="$style.pop" role="dialog" :aria-label="tlFilterCopy.period">
		<p :class="$style.popTitle">{{ tlFilterCopy.period }}</p>
		<div :class="$style.chips">
			<button v-for="preset in presets" :key="preset" type="button" :class="$style.chip" :aria-pressed="filter.period.preset === preset" @click="pickPreset(preset)">{{ hatadyTimelinePresetLabel(preset) }}</button>
		</div>
		<form :class="$style.custom" @submit.prevent="applyCustom">
			<label><span>{{ tlFilterCopy.startDate }}</span><input v-model="sinceDraft" type="date" :aria-label="tlFilterCopy.startDate"></label>
			<label><span>{{ tlFilterCopy.endDate }}</span><input v-model="untilDraft" type="date" :aria-label="tlFilterCopy.endDate"></label>
			<button type="submit" :class="$style.apply" :disabled="!customValid">{{ tlFilterCopy.viewPeriod }}</button>
		</form>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { HATADY_ACTIVITY_CHOICES } from '@/utility/hatady-ui.js';
import {
	HATADY_TIMELINE_PERIOD_PRESETS,
	HATADY_TIMELINE_SCOPES,
	hatadyTimelineCustomValid,
	hatadyTimelinePeriodLabel,
	hatadyTimelinePresetLabel,
	updateHatadyTimelineFilter,
} from '@/utility/hatady-timeline-filter.js';
import type { HatadyTimelineFilter, HatadyTimelinePeriodPreset } from '@/utility/hatady-timeline-filter.js';
import type { HatadyTimelineKind, HatadyTimelineScope } from '@/utility/hatady-timeline.js';
const tlFilterCopy = i18n.ts._hata._hatady._timelineFilter;
const tlFilterCopyX = i18n.tsx._hata._hatady._timelineFilter;

const props = withDefaults(defineProps<{
	filter: HatadyTimelineFilter;
	variant: 'uis' | 'ui';
	layout?: 'band' | 'row';
	labels?: 'full' | 'short';
	tone?: 'light' | 'dark';
	refresh?: boolean;
}>(), { layout: 'row', labels: 'full', tone: 'light', refresh: false });

const emit = defineEmits<{ (ev: 'refresh'): void }>();

/** 文言を読む。読めないとき（文言の一部だけを用意した画面など）は日本語の既定の文言 */
function text(read: () => string | undefined, fallback: string): string {
	try { return read() || fallback; } catch { return fallback; }
}

const SCOPE_META: Record<HatadyTimelineScope, { icon: string; short: string; label: () => string }> = {
	mine: { icon: 'ti ti-user', short: tlFilterCopy.me, label: () => text(() => i18n.ts._hata._hatady._page.myRecords, tlFilterCopy.myRecords) },
	recent: { icon: 'ti ti-users', short: tlFilterCopy.everyone, label: () => text(() => i18n.ts._hata._hatady._page.everyone, tlFilterCopy.everyone) },
	following: { icon: 'ti ti-user-check', short: tlFilterCopy.following, label: () => text(() => i18n.ts._hata._hatady._home.tabFollowing, tlFilterCopy.followingLabel) },
};
const KIND_FALLBACK: Record<string, string> = { study: tlFilterCopy.studyReading, movie: tlFilterCopy.movies, game: tlFilterCopy.games, exercise: tlFilterCopy.exercise, work: tlFilterCopy.work, cooking: tlFilterCopy.cooking };

const rootEl = ref<HTMLElement | null>(null);
const open = ref<'kind' | 'period' | null>(null);
const motion = computed(() => prefer.r.animation.value);
const scopes = computed(() => HATADY_TIMELINE_SCOPES.map(value => ({ value, icon: SCOPE_META[value].icon, short: SCOPE_META[value].short, label: SCOPE_META[value].label() })));
const scopeIndex = computed(() => Math.max(0, HATADY_TIMELINE_SCOPES.indexOf(props.filter.scope)));
const kinds = computed(() => [
	{ value: 'all' as const, label: text(() => i18n.ts._hata._hatady._home.filterAll, tlFilterCopy.all), icon: 'ti ti-notebook' },
	...HATADY_ACTIVITY_CHOICES.map(choice => ({ value: choice.value, label: text(() => choice.label, KIND_FALLBACK[choice.value] ?? choice.value), icon: choice.icon })),
]);
const kind = computed(() => kinds.value.find(option => option.value === props.filter.kind) ?? kinds.value[0]);
const presets = HATADY_TIMELINE_PERIOD_PRESETS;
const periodLabel = computed(() => hatadyTimelinePeriodLabel(props.filter.period));
const sinceDraft = ref(props.filter.period.since ?? '');
const untilDraft = ref(props.filter.period.until ?? '');
const customValid = computed(() => hatadyTimelineCustomValid(sinceDraft.value, untilDraft.value));

function toggle(which: 'kind' | 'period'): void {
	open.value = open.value === which ? null : which;
	if (open.value === 'period') {
		sinceDraft.value = props.filter.period.since ?? '';
		untilDraft.value = props.filter.period.until ?? '';
	}
}

function pickScope(value: HatadyTimelineScope): void {
	open.value = null;
	if (value !== props.filter.scope) updateHatadyTimelineFilter(props.filter, { scope: value });
}

function pickKind(value: HatadyTimelineKind): void {
	open.value = null;
	if (value !== props.filter.kind) updateHatadyTimelineFilter(props.filter, { kind: value });
}

function pickPreset(preset: Exclude<HatadyTimelinePeriodPreset, 'custom'>): void {
	open.value = null;
	if (preset !== props.filter.period.preset) updateHatadyTimelineFilter(props.filter, { period: { preset } });
}

function applyCustom(): void {
	if (!customValid.value) return;
	open.value = null;
	updateHatadyTimelineFilter(props.filter, { period: { preset: 'custom', since: sinceDraft.value || undefined, until: untilDraft.value || undefined } });
}

/** 窓の外を押したら閉じる */
function onPointerDown(event: PointerEvent): void {
	if (rootEl.value && event.target instanceof Node && !rootEl.value.contains(event.target)) open.value = null;
}

watch(open, value => {
	if (value) window.document.addEventListener('pointerdown', onPointerDown, true);
	else window.document.removeEventListener('pointerdown', onPointerDown, true);
});

onBeforeUnmount(() => { window.document.removeEventListener('pointerdown', onPointerDown, true); });
</script>

<style lang="scss" module>
.root {
	--fb-ease: cubic-bezier(.2, .75, .2, 1);
	position: relative;
	box-sizing: border-box;
	min-width: 0;
	color: var(--fb-ink);
	font-size: 13px;
	pointer-events: auto;
	animation: fbIn .45s var(--fb-ease) both;
}

/* Hataskey UI S の色（hk3 のトークン） */
.root[data-variant='uis'] {
	--fb-ink: var(--hk3-text, var(--MI_THEME-fg));
	--fb-sub: var(--hk3-neutral-700, color-mix(in srgb, var(--fb-ink) 76%, transparent));
	--fb-surface: color-mix(in srgb, var(--hk3-surface, var(--MI_THEME-panel)) var(--hk3-nav-alpha, 88%), transparent);
	--fb-panel2: color-mix(in srgb, var(--fb-ink) 5%, transparent);
	--fb-line: color-mix(in srgb, var(--fb-ink) 12%, transparent);
	--fb-accent: var(--hk3-accent, var(--MI_THEME-accent));
	--fb-accent-soft: var(--hk3-accent-100, color-mix(in srgb, var(--fb-accent) 14%, transparent));
	--fb-accent-ink: var(--hk3-accent-800, var(--fb-accent));
	--fb-on-accent: var(--hk3-on-accent, #FFFFFF);
}

/* Hataskey UI の色（タブのピルと同じすりガラス） */
.root[data-variant='ui'] {
	--fb-ink: var(--MI_THEME-fg);
	--fb-sub: color-mix(in srgb, var(--fb-ink) 72%, transparent);
	--fb-surface: rgba(245, 245, 245, .78);
	--fb-panel2: color-mix(in srgb, var(--fb-ink) 6%, transparent);
	--fb-line: color-mix(in srgb, var(--fb-ink) 10%, transparent);
	--fb-accent: var(--MI_THEME-accent);
	--fb-accent-soft: var(--MI_THEME-accentedBg, color-mix(in srgb, var(--fb-accent) 14%, transparent));
	--fb-accent-ink: var(--MI_THEME-accent);
	--fb-on-accent: var(--MI_THEME-fgOnAccent, #FFFFFF);
}

.root[data-variant='ui'][data-tone='dark'] {
	--fb-surface: rgba(30, 30, 30, .78);
}

.root[data-layout='band'] {
	border-radius: 24px;
	background: var(--fb-surface);
	box-shadow: 0 0 0 1px var(--fb-line) inset;
	-webkit-backdrop-filter: blur(24px) saturate(1.3);
	backdrop-filter: blur(24px) saturate(1.3);
}

.root[data-layout='row'] {
	border-radius: 22px;
	background: var(--fb-surface);
	box-shadow: 0 6px 20px rgba(0, 0, 0, .08), 0 0 0 1px var(--fb-line) inset;
	-webkit-backdrop-filter: blur(24px) saturate(1.3);
	backdrop-filter: blur(24px) saturate(1.3);
}

.row {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px;
}

.root[data-layout='band'] .row {
	padding: 8px;
}

.seg {
	position: relative;
	flex: 1;
	min-width: 0;
	display: flex;
	height: 40px;
	padding: 3px;
	box-sizing: border-box;
	border-radius: 999px;
	background: var(--fb-panel2);
	box-shadow: 0 0 0 1px var(--fb-line) inset;
}

.pill {
	position: absolute;
	top: 3px;
	bottom: 3px;
	left: 3px;
	width: calc((100% - 6px) / 3);
	border-radius: 999px;
	background: var(--fb-accent);
	box-shadow: 0 4px 12px color-mix(in srgb, var(--fb-accent) 32%, transparent);
	transition: transform .4s var(--fb-ease);
}

.segButton {
	position: relative;
	z-index: 1;
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding: 0 6px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--fb-sub);
	font: inherit;
	font-weight: 700;
	white-space: nowrap;
	cursor: pointer;
	transition: color .3s;

	> i { flex: none; font-size: 16px; }
	> span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	&[aria-checked='true'] { color: var(--fb-on-accent); }
}

.kind,
.icon {
	flex: none;
	height: 40px;
	box-sizing: border-box;
	border: 0;
	border-radius: 999px;
	background: var(--fb-panel2);
	box-shadow: 0 0 0 1px var(--fb-line) inset;
	color: var(--fb-ink);
	font: inherit;
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: background-color .25s, color .25s, transform .18s var(--fb-ease);

	&:active { transform: scale(.96); }
	&[data-on] { background: var(--fb-accent-soft); box-shadow: none; color: var(--fb-accent-ink); }
	> i { font-size: 17px; }
}

.kind {
	gap: 6px;
	padding: 0 10px 0 12px;
	font-weight: 700;
}

.icon {
	width: 40px;
	color: var(--fb-sub);
}

.chevron {
	font-size: 14px !important;
	transition: transform .35s var(--fb-ease);
}

.kind[data-open] .chevron { transform: rotate(180deg); }

.pop {
	position: absolute;
	top: calc(100% + 6px);
	right: 0;
	z-index: 10;
	box-sizing: border-box;
	width: min(400px, 100%);
	padding: 12px;
	border-radius: 20px;
	background: var(--fb-surface);
	box-shadow: 0 12px 32px rgba(0, 0, 0, .16), 0 0 0 1px var(--fb-line) inset;
	-webkit-backdrop-filter: blur(24px) saturate(1.3);
	backdrop-filter: blur(24px) saturate(1.3);
	animation: fbPop .3s var(--fb-ease) both;
}

.popTitle {
	margin: 0 0 8px;
	color: var(--fb-sub);
	font-size: 12px;
	font-weight: 700;
}

.chips {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.chip {
	height: 38px;
	padding: 0 12px 0 10px;
	border: 0;
	border-radius: 999px;
	background: var(--fb-panel2);
	box-shadow: 0 0 0 1px var(--fb-line) inset;
	color: var(--fb-ink);
	font: inherit;
	font-weight: 700;
	display: flex;
	align-items: center;
	gap: 6px;
	cursor: pointer;
	transition: transform .18s var(--fb-ease);

	&:active { transform: scale(.96); }
	&[aria-pressed='true'] { background: var(--fb-accent); box-shadow: none; color: var(--fb-on-accent); }
	> i { font-size: 16px; }
}

.custom {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: 8px;
	margin-top: 10px;
	padding-top: 10px;
	border-top: 1px solid var(--fb-line);

	label { display: flex; flex-direction: column; gap: 4px; flex: 1 1 130px; color: var(--fb-sub); font-size: 11px; font-weight: 700; }
	input { height: 36px; box-sizing: border-box; padding: 0 10px; border: 0; border-radius: 12px; background: var(--fb-panel2); box-shadow: 0 0 0 1px var(--fb-line) inset; color: var(--fb-ink); font: inherit; }
}

.apply {
	height: 36px;
	padding: 0 14px;
	border: 0;
	border-radius: 999px;
	background: var(--fb-accent);
	color: var(--fb-on-accent);
	font: inherit;
	font-weight: 700;
	cursor: pointer;

	&:disabled { opacity: .45; cursor: default; }
}

.root :is(button, input):focus-visible {
	outline: 2px solid var(--fb-accent);
	outline-offset: 2px;
}

@keyframes fbIn {
	from { opacity: 0; translate: 0 -8px; }
	to { opacity: 1; translate: none; }
}

@keyframes fbPop {
	from { opacity: 0; translate: 0 -6px; scale: .98; }
	to { opacity: 1; translate: none; scale: none; }
}

.root[data-motion='false'],
.root[data-motion='false'] * {
	animation: none !important;
	transition: none !important;
}

@media (prefers-reduced-motion: reduce) {
	.root,
	.root * {
		animation: none !important;
		transition: none !important;
	}
}
</style>
