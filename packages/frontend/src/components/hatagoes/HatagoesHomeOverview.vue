<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<div :class="$style.overview" :data-density="layout.density" :data-desktop="layout.desktop" :data-narrow="width < 640" :data-tight="width < 340" :data-halloween="halloween" :data-daily="!!daily" :data-workspace="layout.workspace" :style="{ '--hgo-gap': `${layout.gap}px`, '--hgo-rows': layout.rows, '--hgo-launcher': `${layout.launcher}px`, minHeight: `${layout.minimumHeight}px` }">
	<div :class="$style.sections">
		<template v-for="row in rows" :key="row.id">
			<section v-if="row.daily && daily" :class="$style.daily" :aria-label="daily ? 'きょうの記録' : '記録'" :aria-busy="daily?.status === 'loading'">
				<header v-if="daily" :class="$style.dailyHeader">
					<div :class="$style.intro">
						<p :class="$style.date">{{ daily.date }}<span v-if="daily.time"> {{ daily.time }}</span><span v-if="daily.streak > 0" :class="$style.streak"> · {{ daily.streak }}日連続</span></p>
						<h2 :title="daily.greeting">{{ daily.greeting }}</h2>
					</div>
					<strong :ref="setDailyCounter" :class="$style.count" :aria-label="daily.known ? `きょうの記録 ${daily.count ?? 0}/5` : 'きょうの記録は未集計'"><i v-if="halloween" class="ti ti-pumpkin-scary" aria-hidden="true"></i>{{ daily.known ? daily.count ?? 0 : '—' }}<small>/5</small></strong>
					<button v-if="daily.status === 'error'" type="button" :class="$style.retry" aria-label="きょうの記録を再読み込み" title="記録を再読み込み" @click="emit('retry', 'daily')"><i class="ti ti-refresh" aria-hidden="true"></i></button>
				</header>
				<div v-if="daily" :class="$style.dailyStatus">
					<span v-if="halloween" :class="$style.season"><i class="ti ti-ghost-2" aria-hidden="true"></i>{{ seasonLabel || 'Trick or Treat' }}</span>
					<span v-if="daily.status === 'loading'" role="status">読み込み中</span>
					<div v-else :class="$style.progress" aria-hidden="true"><span v-for="index in 5" :key="index" :data-done="daily.known && index <= (daily.count ?? 0)"></span></div>
				</div>
				<div :class="$style.rituals" aria-label="記録する項目" :style="{ '--hgo-ritual-columns': Math.max(1, rituals.length) }">
					<button v-for="ritual in rituals" :key="ritual.id" type="button" :class="$style.ritual" :data-done="ritual.done" :title="`${ritual.label} · ${ritual.summary}`" :data-ritual="ritual.id" :aria-label="`${ritual.label}の操作。${ritual.summary}`" :aria-pressed="displayedRituals.some(item => item.id === ritual.id)" @click="selectRitual(ritual.id)"><span :class="$style.ritualIcon"><i :class="ritual.icon" aria-hidden="true"></i><i v-if="ritual.done" class="ti ti-circle-check-filled" :class="$style.done" aria-hidden="true"></i></span><span :class="$style.ritualCopy"><strong>{{ ritual.label }}</strong><small>{{ ritual.summary }}</small></span></button>
				</div>
				<div v-if="displayedRituals.length" :class="$style.recordPanel">
					<div :class="$style.recordGrid" :data-single="displayedRituals.length === 1">
						<section v-for="ritual in displayedRituals" :key="ritual.id" :class="$style.record" :data-selected-ritual="ritual.id" :aria-label="`${ritual.label}の操作`"><h3>{{ ritual.label }}</h3><slot name="record" :ritual="ritual"><button type="button" @click="emit('navigate', ritual.path)">{{ ritual.label }}を開く <i class="ti ti-arrow-right" aria-hidden="true"></i></button></slot></section>
					</div>
				</div>
			</section>
			<div v-else :class="$style.summaryRow" :data-single="row.cards.length === 1">
				<section v-for="card in row.cards" :key="card.id" :class="$style.summary" :data-card="card.id">
					<button type="button" :class="$style.summaryLink" :disabled="card.unavailable" :title="[card.label, card.summary, card.detail].filter(Boolean).join(' · ')" :aria-pressed="cardRitual(card) ? displayedRituals.some(ritual => ritual.id === card.id) : undefined" :aria-label="card.unavailable ? `${card.label}。${card.summary}` : `${card.label}${cardRitual(card) ? 'の操作' : 'を開く'}。${card.summary}`" @click="chooseCard(card)"><span :class="$style.summaryLabel"><i :class="card.icon" aria-hidden="true"></i><span :class="$style.summaryTitle">{{ card.label }}</span><i v-if="!card.unavailable" class="ti ti-chevron-right" :class="$style.arrow" aria-hidden="true"></i></span><strong>{{ card.status === 'loading' ? '読み込み中' : card.summary }}</strong><small v-if="card.detail">{{ card.detail }}</small></button>
					<button v-if="card.status === 'error'" type="button" :class="$style.cardRetry" :aria-label="`${card.label}を再読み込み`" title="再読み込み" @click="emit('retry', card.id)"><i class="ti ti-refresh" aria-hidden="true"></i></button>
				</section>
			</div>
		</template>
		<div v-if="!daily && displayedRituals.length" :class="$style.separateRecord">
			<div :class="$style.recordGrid" :data-single="displayedRituals.length === 1">
				<section v-for="ritual in displayedRituals" :key="ritual.id" :class="$style.record" :data-selected-ritual="ritual.id" :aria-label="`${ritual.label}の操作`"><h3>{{ ritual.label }}</h3><slot name="record" :ritual="ritual"><button type="button" @click="emit('navigate', ritual.path)">{{ ritual.label }}を開く</button></slot></section>
			</div>
		</div>
	</div>
	<div v-show="layout.workspace" :class="$style.workspace" data-home-workspace :aria-hidden="!layout.workspace" :inert="!layout.workspace"><slot name="workspace" :compact="layout.workspaceCompact" :visible="layout.workspace"></slot></div>
	<section :class="$style.launcher" aria-label="Favorite App">
		<header :class="$style.launcherHeader"><h2><i class="ti ti-apps" aria-hidden="true"></i>Favorite App</h2><button v-if="layout.desktop" type="button" :class="$style.allApps" @click="emit('allApps')">すべての App <i class="ti ti-layout-grid" aria-hidden="true"></i></button></header>
		<div :class="$style.apps" :style="{ '--hgo-app-columns': layout.desktop ? Math.max(1, apps.length) : 4 }">
			<button v-for="app in apps" :key="app.id" type="button" :class="$style.app" :title="app.label" :aria-label="app.label" @click="emit('openApp', app.id)"><span :class="$style.appIcon"><HataFeatureIcon v-if="hataFeatureForScreen(app.id)" :feature="hataFeatureForScreen(app.id)!" :size="layout.density === 'short' ? 24 : layout.density === 'compact' ? 28 : 36" :mode="monochrome ? 'mono-dark' : 'color'"/><i v-else :class="app.icon" aria-hidden="true"></i></span><span :class="$style.appLabel">{{ app.label.replaceAll(' ', '\n') }}</span></button>
			<button v-if="!layout.desktop" type="button" :class="$style.app" aria-label="すべての App" @click="emit('allApps')"><span :class="[$style.appIcon, $style.allIcon]"><i class="ti ti-layout-grid" aria-hidden="true"></i></span><span :class="$style.appLabel">すべて</span></button>
		</div>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import type { HatagoesRitual } from '@/utility/hatagoes-home-v3.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HatagoesHomeOverviewCard, HatagoesHomeOverviewDaily, HatagoesHomeOverviewRitual } from '@/utility/hatagoes-home-layout.js';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';
import { hatagoesHomeOverviewLayout, hatagoesHomeOverviewRows } from '@/utility/hatagoes-home-layout.js';

const props = withDefaults(defineProps<{
	daily?: HatagoesHomeOverviewDaily;
	dailyOrder?: number;
	rituals: readonly HatagoesHomeOverviewRitual[];
	featuredRitualIds?: readonly HatagoesRitual[];
	active?: boolean;
	summaryCards: readonly HatagoesHomeOverviewCard[];
	launcherApps: readonly HatagoesCatalogEntry[];
	width: number;
	height: number;
	monochrome?: boolean;
	halloween?: boolean;
	seasonLabel?: string;
}>(), { daily: undefined, dailyOrder: 0, featuredRitualIds: () => ['water', 'mood'], active: true, monochrome: false, halloween: false, seasonLabel: '' });
const slots = defineSlots<{ record?: (props: { ritual: HatagoesHomeOverviewRitual }) => unknown; workspace?: (props: { compact: boolean; visible: boolean }) => unknown }>();
const emit = defineEmits<{ navigate: [path: string]; openApp: [id: string]; allApps: []; retry: [id: string] }>();
const dailyCounter = ref<HTMLElement | null>(null);

function setDailyCounter(element: Element | ComponentPublicInstance | null) { dailyCounter.value = element instanceof HTMLElement ? element : null; }

const temporaryRitualId = ref<HatagoesRitual | null>(null);
const automaticRituals = computed(() => {
	const choices = [...props.featuredRitualIds, 'water', 'mood', ...props.rituals.map(ritual => ritual.id)];
	const unique = [...new Set(choices)];
	return unique.flatMap(id => props.rituals.filter(ritual => ritual.id === id).slice(0, 1)).slice(0, 2);
});
const displayedRituals = computed(() => {
	const first = automaticRituals.value[0];
	const temporary = props.rituals.find(ritual => ritual.id === temporaryRitualId.value && ritual.id !== first?.id);
	return first && temporary ? [first, temporary] : automaticRituals.value;
});

function selectRitual(id: HatagoesRitual): void {
	if (displayedRituals.value.some(ritual => ritual.id === id)) return;
	temporaryRitualId.value = id;
}

watch(() => props.active, (active, previous) => {
	if (active && !previous) temporaryRitualId.value = null;
});

function cardRitual(card: HatagoesHomeOverviewCard) { return props.rituals.find(ritual => ritual.id === card.id); }

function chooseCard(card: HatagoesHomeOverviewCard): void {
	const ritual = cardRitual(card);
	if (ritual) selectRitual(ritual.id);
	else emit('navigate', card.path);
}

const rows = computed(() => hatagoesHomeOverviewRows(!!props.daily, props.dailyOrder, props.rituals, props.summaryCards));
const layout = computed(() => hatagoesHomeOverviewLayout(props.width, props.height, rows.value, displayedRituals.value.length, !!slots.workspace));
const apps = computed(() => props.launcherApps.slice(0, layout.value.launcherLimit));
const workspaceVisible = computed(() => layout.value.workspace);
defineExpose({ dailyCounter, workspaceVisible });
</script>

<style lang="scss" module>
.overview {
	--hgo-fg: var(--fg, var(--MI_THEME-fg));
	--hgo-muted: var(--fg-2, var(--MI_THEME-fg));
	--hgo-accent: var(--accent, var(--MI_THEME-accent));
	--hgo-rule: var(--rule, var(--MI_THEME-divider));
	--hgo-surface: var(--surface, var(--MI_THEME-panel));
	--hgo-faint: color-mix(in srgb, var(--hgo-accent) 9%, var(--hgo-surface));
	display: grid;
	grid-template-rows: max-content max-content;
	align-content: start;
	gap: var(--hgo-gap);
	box-sizing: border-box;
	block-size: 100%;
	min-inline-size: 0;
	color: var(--hgo-fg);
	font-size: 14px;
	line-height: 1.35;
}
.overview > :where(:not([data-home-workspace])) button { box-sizing: border-box; min-block-size: 44px; min-inline-size: 44px; margin: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.overview > :where(:not([data-home-workspace])) button:focus-visible { outline: 2px solid var(--hgo-accent); outline-offset: -3px; }
.overview > :where(:not([data-home-workspace])) button:hover:not(:disabled) { background: var(--hgo-faint); }
.overview > :where(:not([data-home-workspace])) button:disabled { cursor: default; }
.overview[data-workspace='true'] { grid-template-rows: max-content max-content max-content; }
.workspace { min-inline-size: 0; align-self: start; }
.sections { display: grid; align-content: start; grid-template-rows: var(--hgo-rows); gap: var(--hgo-gap); min-block-size: 0; min-inline-size: 0; }
.daily, .summary, .launcher, .separateRecord { box-sizing: border-box; min-inline-size: 0; border: 1px solid var(--hgo-rule); border-radius: var(--card-radius, 20px); background: var(--hgo-surface); }
.daily { display: grid; grid-auto-rows: max-content; align-content: start; gap: 8px; padding: 12px 16px; }
.dailyHeader { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-inline-size: 0; }
.intro { flex: 1; min-inline-size: 0; }
.date { margin: 0 0 4px; color: var(--hgo-muted); font-size: 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.intro h2 { margin: 0; font-family: var(--htk-font-head, sans-serif); font-size: clamp(18px, 2.2cqw, 26px); line-height: 1.25; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.count { display: flex; align-items: baseline; flex: none; gap: 2px; font: 800 34px/1 Archivo, sans-serif; font-variant-numeric: tabular-nums; }
.count small { color: var(--hgo-muted); font: 700 16px/1 sans-serif; }
.count > i { align-self: center; margin-right: 4px; color: var(--hgo-accent); font-size: 22px; }
.dailyStatus { display: flex; align-items: center; gap: 10px; min-block-size: 6px; color: var(--hgo-muted); font-size: 12px; }
.progress { display: grid; flex: 1; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; }
.progress > span { block-size: 6px; border-radius: 999px; background: var(--hgo-rule); }
.progress > span[data-done='true'] { background: var(--hgo-accent); }
.season { display: inline-flex; align-items: center; gap: 5px; color: var(--hgo-accent); font-size: 12px; }
.retry { flex: 0 0 44px; border-radius: 50%; }
.rituals { display: grid; grid-template-columns: repeat(var(--hgo-ritual-columns, 5), minmax(44px, 1fr)); align-items: start; gap: 4px; min-block-size: 0; }
.ritual { display: flex; align-items: center; justify-content: flex-start; gap: 6px; min-inline-size: 44px !important; padding: 2px 4px; border-radius: min(var(--control-radius, 14px), 14px); text-align: left; }
.ritualIcon { position: relative; display: block; flex: none; color: var(--hgo-accent); font-size: 22px; line-height: 1; }
.ritualCopy { display: flex; flex-direction: column; gap: 2px; min-inline-size: 0; max-inline-size: 100%; }
.done { position: absolute; right: -7px; bottom: -3px; border-radius: 50%; background: var(--hgo-surface); font-size: 13px; }
.ritual strong { font-size: 14px; white-space: nowrap; }
.ritual small { max-inline-size: 100%; color: var(--hgo-muted); font-size: 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ritual[aria-pressed='true'] { background: var(--hgo-faint); box-shadow: inset 0 0 0 1px var(--hgo-accent); }
.overview[data-narrow='true'] .ritual { flex-direction: column; justify-content: center; gap: 2px; padding: 2px; text-align: center; }
.overview[data-narrow='true'] .ritualIcon { font-size: 18px; }
.overview[data-narrow='true'] .ritual small { display: none; }
.separateRecord { padding: 8px 10px; }
.recordPanel { min-inline-size: 0; border-top: 1px solid var(--hgo-rule); }
.recordGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 4px 12px; }
.overview[data-narrow='true'] .recordGrid, .recordGrid[data-single='true'] { grid-template-columns: minmax(0, 1fr); }
.record { min-inline-size: 0; }
.record h3 { margin: 0; font-size: 12px; font-weight: 700; line-height: 16px; color: var(--hgo-muted); }
.summaryRow { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--hgo-gap); min-block-size: 0; }
.overview[data-narrow='true'][data-daily='true'] .summaryRow, .summaryRow[data-single='true'] { grid-template-columns: minmax(0, 1fr); }
.summary { display: flex; min-block-size: 44px; }
.summaryLink { display: flex; flex: 1; flex-direction: row; align-items: center; gap: 8px; min-inline-size: 0 !important; padding: 4px 12px; border-radius: inherit; text-align: left; }
.summaryLabel { display: flex; align-items: center; gap: 7px; flex: none; color: var(--hgo-muted); font-size: 12px; font-weight: 700; }
.summaryLabel > i { flex: none; line-height: 1; }
.summaryTitle { min-inline-size: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.summaryLabel > i:first-child { color: var(--hgo-accent); font-size: 17px; }
.arrow { display: none; }
.summaryLink > strong { display: block; flex: 1; min-inline-size: 0; max-inline-size: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 14px; }
.summaryLink > small { display: block; flex: 0 1 28%; max-inline-size: 28%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--hgo-muted); font-size: 12px; }
.overview[data-narrow='true'] .summaryLink > small { display: none; }
.cardRetry { align-self: center; flex: 0 0 44px; border-radius: 50%; }
.launcher { display: flex; flex-direction: column; gap: 8px; padding: 10px 14px; }
.launcherHeader { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.launcherHeader h2 { display: flex; align-items: center; gap: 7px; margin: 0; font: 400 15px/20px Righteous, var(--htk-font-head, sans-serif); }
.launcherHeader h2 > i { font-size: 18px; line-height: 20px; }
.allApps { padding: 0 10px; border-radius: var(--control-radius, 999px); font-size: 12px !important; }
.apps { display: grid; align-items: start; grid-template-columns: repeat(var(--hgo-app-columns), minmax(0, 1fr)); gap: 6px 4px; min-block-size: 0; }
.app { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-inline-size: 0 !important; padding: 2px; border-radius: min(var(--control-radius, 14px), 14px); }
.appIcon { display: grid; flex: none; box-sizing: border-box; place-items: center; inline-size: 42px; block-size: 42px; border-radius: min(var(--control-radius, 14px), 14px); background: var(--hgo-faint); color: var(--hgo-accent); font-size: 24px; }
.allIcon { border: 1px dashed var(--hgo-rule); background: transparent; }
.appLabel { display: -webkit-box; max-inline-size: 100%; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: pre-line; overflow-wrap: anywhere; font-size: 12px; font-weight: 700; line-height: 1.25; }
.overview[data-density='compact'] .daily { gap: 6px; padding: 8px 10px; }
.overview[data-density='compact'] .intro h2 { font-size: 20px; }
.overview[data-density='compact'] .date { margin-block-end: 2px; }
.overview[data-density='compact'] .summaryLink { gap: 6px; padding: 2px 10px; }
.overview[data-density='compact'] .summaryLink > strong { font-size: 14px; }
.overview[data-density='compact'] .launcher { gap: 4px; padding: 6px 10px; }
.overview[data-density='compact'] .app { gap: 2px; }
.overview[data-density='compact'] .appIcon { inline-size: 30px; block-size: 30px; }
.overview[data-density='short'] .daily { gap: 6px; padding: 8px 10px; }
.overview[data-density='short'] .dailyStatus { display: none; }
.overview[data-density='short'] .intro h2 { font-size: 18px; }
.overview[data-density='short'] .date { margin-block-end: 2px; }
.overview[data-density='short'] .count { font-size: 26px; }
.overview[data-density='short'] .count > i { font-size: 18px; }
.overview[data-density='short'] .ritual { gap: 2px; padding: 2px; }
.overview[data-density='short'] .ritualIcon { font-size: 20px; }
.overview[data-density='short'] .ritual small { display: none; }
.overview[data-density='short'] .summaryLink { gap: 6px; padding: 0 10px; }
.overview[data-density='short'] .summaryLink > strong { font-size: 14px; }
.overview[data-density='short'] .summaryLink > small { display: none; }
.overview[data-density='short'] .summaryLabel > i:first-child { font-size: 14px; }
.overview[data-density='short'] .launcher { gap: 2px; padding: 4px 10px; }
.overview[data-density='short'] .launcherHeader h2 { font-size: 14px; }
.overview[data-density='short'] .app { gap: 2px; }
.overview[data-density='short'] .appIcon { inline-size: 24px; block-size: 24px; border-radius: 10px; font-size: 21px; }
.overview[data-tight='true'] .daily, .overview[data-tight='true'] .separateRecord { padding-inline: 4px; }
</style>
