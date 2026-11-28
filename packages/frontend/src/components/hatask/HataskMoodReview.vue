<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<section ref="review" class="review" :aria-label="copy.review" :data-motion="motion">
	<header class="reviewToolbar">
		<div v-if="$slots.back" class="toolbarBack"><slot name="back"></slot></div>
		<div v-if="$slots.title" class="toolbarTitle"><slot name="title"></slot></div>
		<div v-if="available" class="range">
			<button type="button" :aria-label="copy.previous" :disabled="!canPrevious" @click="anchor = previousStart"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
			<label class="periodSelect">
				<i class="ti ti-calendar" aria-hidden="true"></i>
				<strong aria-live="polite" :title="rangeLabel.full">
					<span :class="{ fullWeek: period === 'week' }">{{ rangeLabel.full }}</span>
					<span v-if="period === 'week'" class="shortWeek">{{ rangeLabel.short }}</span>
				</strong>
				<i class="ti ti-chevron-down" aria-hidden="true"></i>
				<select :value="period" :aria-label="copy.period + ' · ' + rangeLabel.full" @change="setPeriod(($event.target as HTMLSelectElement).value as MoodPeriod)">
					<option v-for="unit in periods" :key="unit" :value="unit">{{ copy[unit] }}</option>
				</select>
			</label>
			<button type="button" :aria-label="copy.next" :disabled="!canNext" @click="anchor = end"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		</div>
		<nav v-show="available && rows.length > 0" ref="viewNav" class="reviewTabs views" :aria-label="copy.review" :data-positioned="indicator.style.value.opacity === '1'">
			<span class="tabIndicator" aria-hidden="true" :data-animate="indicator.animate.value" :style="indicator.style.value"></span>
			<button v-for="item in visibleViews" :key="item" type="button" :data-view="item" :aria-pressed="displayView === item" @click="selectView(item)">
				<i :class="['ti', viewIcons[item]]" aria-hidden="true"></i>{{ copy[item] }}
			</button>
		</nav>
		<div v-if="$slots.settings" class="toolbarSettings"><slot name="settings"></slot></div>
	</header>
	<slot name="status"></slot>
	<div v-if="available && !rows.length" class="empty">
		<i class="ti ti-mood-neutral" aria-hidden="true"></i>
		<h4>{{ copy.empty }}</h4>
		<button type="button" @click="emit('record')">{{ copy.record }}</button>
	</div>
	<div v-else-if="available" :key="period + start" class="layout" :data-wide="wide" :data-slide="slide">
		<section v-if="wide || view === 'summary'" class="summary" :aria-label="copy.summary">
			<div class="summaryOverview">
				<h4 class="headline">{{ copy.summaryTitle }}</h4>
				<p class="meta summaryMeta">{{ tx.meta({ count: rows.length, days: stats.days }) }}</p>
				<HataskMoodBand class="mainBand" :dist="stats.total"/>
				<ul class="legend" :aria-label="copy.distribution">
					<li v-for="level in [5, 4, 3, 2, 1]" :key="level" :style="levelStyle(level)">
						<i :class="['face', 'ti', icons[level - 1]]" aria-hidden="true"></i>
						<span>{{ levels[level - 1] }}</span>
						<span class="track" aria-hidden="true"><span :style="{ width: percent(level) + '%' }"></span></span>
						<small>{{ tx.count({ count: stats.total.counts[level - 1] }) }} · {{ percent(level) }}%</small>
					</li>
				</ul>
				<div v-if="comparison" class="comparison">
					<i class="ti ti-chart-dots-2" aria-hidden="true"></i>
					<div><p>{{ comparison }}</p><small>{{ tx.comparisonSample({ count: stats.previous.total }) }}</small></div>
				</div>
				<p v-if="showScores && rows.length >= 5" class="score" data-mood-average><span>{{ copy.average }} <b>{{ stats.total.mean.toFixed(1) }}</b> / 5</span><template v-if="softLabel"> · {{ softLabel }}</template></p>
			</div>
			<div class="summaryInsights">
				<h4>{{ copy.insights }}</h4>
				<ul v-if="insights.length" class="observations">
					<li v-for="insight in insights" :key="insight.text">
						<button type="button" @click="openInsight(insight.view, insight.when)">
							{{ insight.text }} <span class="insightAction">{{ copy[insight.view] }} · {{ tx.count({ count: insight.count }) }} <i class="ti ti-arrow-right" aria-hidden="true"></i></span>
						</button>
					</li>
				</ul>
				<p v-else class="hint">{{ rows.length < 5 ? copy.few : copy.noInsights }}</p>
			</div>
		</section>

		<section v-if="displayView !== 'summary'" :key="displayView" class="panel" :aria-label="copy[displayView]">
			<HataskMoodTrend v-if="displayView === 'trend'" :entries="rows" :entryHistory="entries" :today="today" :start="start" :period="period" :showScores="showScores" :weekStart="weekStart" @month="openMonth"/>
			<template v-else-if="displayView === 'when'">
				<label class="timeSelect">
					<select v-model="when" :aria-label="copy.timeDisplay">
						<option v-for="item in timeViews" :key="item" :value="item">{{ copy[item] }}</option>
					</select>
					<i class="ti ti-chevron-down" aria-hidden="true"></i>
				</label>
				<template v-if="when === 'slot' || when === 'weekday'">
					<div v-for="row in timeRows" :key="row.label" class="distRow">
						<div><strong>{{ row.label }}</strong><small>{{ row.range }}</small></div>
						<HataskMoodBand v-if="row.dist.total >= 5" :dist="row.dist"/>
						<small v-else>{{ copy.insufficient }}</small>
						<small>{{ tx.count({ count: row.dist.total }) }}</small>
					</div>
					<p v-if="timeRows.some(row => row.dist.total < 5)" class="hint">{{ copy.few }}</p>
				</template>
				<template v-else-if="when === 'heat'">
					<div v-if="period === 'week'" class="heatPeriods">
						<h4>{{ copy.weekday }} × {{ copy.slot }}</h4>
						<button type="button" @click="setPeriod('month')">{{ copy.viewMonth }} <i class="ti ti-arrow-right" aria-hidden="true"></i></button>
						<button type="button" @click="setPeriod('year')">{{ copy.viewYear }} <i class="ti ti-arrow-right" aria-hidden="true"></i></button>
					</div>
					<table v-else class="heat">
						<caption>{{ copy.weekday }} × {{ copy.slot }} <span class="sparseKey"><i aria-hidden="true"></i>{{ copy.fewerThanThree }}</span></caption>
						<thead><tr><th scope="col">{{ copy.weekday }}</th><th v-for="slot in slots" :key="slot" scope="col">{{ slot }}</th></tr></thead>
						<tbody>
							<tr v-for="day in dayOrder" :key="day">
								<th scope="row">{{ dayLabel(day) }}</th>
								<td v-for="(cell, i) in stats.heat[day]" :key="i" :data-sparse="cell.total < 3" :style="cell.total >= 3 ? levelStyle(Math.round(cell.mean)) : {}">
									<span :title="heatLabel(cell)"><i :class="['ti', cell.total < 3 ? 'ti-minus' : icons[Math.round(cell.mean) - 1]]" aria-hidden="true"></i><span class="sr">{{ heatLabel(cell) }}</span><small aria-hidden="true">{{ cell.total }}</small></span>
								</td>
							</tr>
						</tbody>
					</table>
				</template>
				<template v-else>
					<p class="meta">{{ tx.swingSample({ count: swingDays }) }}</p>
					<div v-for="(count, i) in stats.swings" :key="i" class="distRow">
						<span>{{ swingLabels[i] }}</span>
						<span class="track swing" aria-hidden="true"><span :style="{ width: (count / Math.max(1, ...stats.swings)) * 100 + '%' }"></span></span>
						<small>{{ tx.days({ count }) }}</small>
					</div>
				</template>
			</template>
			<template v-else>
				<h4>{{ copy.tagTitle }}</h4>
				<div class="tagRow">
					<div><strong>{{ copy.tagBaseline }}</strong><small>{{ tx.count({ count: stats.baseline.total }) }}</small></div>
					<HataskMoodBand v-if="stats.baseline.total >= 5" :dist="stats.baseline"/>
					<small v-else>{{ copy.insufficient }}</small>
				</div>
				<div class="tagList">
					<div v-for="group in stats.tags" :key="group.tag.id" class="tagRow">
						<div>
							<strong><i :class="['ti', group.tag.icon]" aria-hidden="true"></i> {{ group.tag.label }}</strong>
							<small>{{ tx.count({ count: group.dist.total }) }}</small>
							<span v-if="stats.previous.total >= 5 && group.change" role="img" :aria-label="group.change > 0 ? copy.up : copy.down" :title="group.change > 0 ? copy.up : copy.down">{{ group.change > 0 ? '↑' : '↓' }}</span>
							<small v-if="showScores && group.dist.total >= 5" class="verdict">{{ group.difference >= 0.3 ? copy.higher : group.difference <= -0.3 ? copy.lower : copy.near }}</small>
						</div>
						<HataskMoodBand v-if="group.dist.total >= 5" :dist="group.dist"/>
						<small v-else>{{ copy.insufficient }}</small>
					</div>
				</div>
				<p class="meta">{{ tx.untagged({ count: stats.untagged }) }} · {{ copy.tagExplanation }}</p>
			</template>
			<div v-if="displayView === 'tags' || (displayView === 'when' && when !== 'swing' && !(when === 'heat' && period === 'week'))" class="key">
				<span v-for="(name, i) in levels" :key="name" :style="levelStyle(i + 1)"><i :class="['face', 'ti', icons[i]]" aria-hidden="true"></i>{{ name }}</span>
			</div>
		</section>
	</div>
	<footer v-if="available">{{ main.moodShortDisclaimer }}</footer>
</section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import HataskMoodBand from './HataskMoodBand.vue';
import HataskMoodTrend from './HataskMoodTrend.vue';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';
import type { MoodDistribution, MoodPeriod } from '@/utility/hatask-mood-review.js';
import { periodStart, shiftPeriod, summarizeMoods } from '@/utility/hatask-mood-review.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
import { useSlidingIndicator } from '@/utility/sliding-indicator.js';

const props = withDefaults(defineProps<{ entries: HataskJournalEntry[]; today: string; initialDate?: string; weekStart: 'mon' | 'sun'; showScores: boolean; motion?: boolean; available?: boolean }>(), { initialDate: undefined, motion: true, available: true });
const emit = defineEmits<{ record: [] }>();
const copy = i18n.ts._hata._hatask._moodReview;
const tx = i18n.tsx._hata._hatask._moodReview;
const main = i18n.ts._hata._hatask._main;
const periods = ['week', 'month', 'year'] as const;
const views = ['summary', 'trend', 'when', 'tags'] as const;
type View = typeof views[number];
const viewIcons = { summary: 'ti-layout-dashboard', trend: 'ti-chart-line', when: 'ti-clock', tags: 'ti-tags' };
const timeViews = ['slot', 'weekday', 'heat', 'swing'] as const;
type TimeView = typeof timeViews[number];
const slots = [copy.am, copy.midday, copy.pm, copy.late];
const slotRanges = ['06–11', '11–17', '17–22', '22–06'];
const levels = [main.moodLevelHard, main.moodLevelUneasy, main.moodLevelNeutral, main.moodLevelGood, main.moodLevelGreat];
const icons = ['ti-mood-cry', 'ti-mood-sad', 'ti-mood-neutral', 'ti-mood-smile', 'ti-mood-heart'];
const swingLabels = [copy.stable, copy.oneStep, copy.twoSteps, copy.threeSteps];
const review = ref<HTMLElement>();
const viewNav = ref<HTMLElement | null>(null);
const wide = ref(false);
const visibleViews = computed(() => wide.value ? views.slice(1) : views);
let observer: ResizeObserver | undefined;
onMounted(() => {
	if (!review.value || typeof ResizeObserver === 'undefined') return;
	observer = new ResizeObserver(async ([entry]) => {
		const twoColumns = entry.contentRect.width >= 820;
		if (wide.value === twoColumns || !review.value) return;
		const focused = review.value.ownerDocument.activeElement;
		const restoreFocus = focused && review.value.contains(focused);
		wide.value = twoColumns;
		await nextTick();
		if (restoreFocus && !focused.isConnected && focused.ownerDocument.activeElement === focused.ownerDocument.body) {
			viewNav.value?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
		}
	});
	observer.observe(review.value);
});
onUnmounted(() => observer?.disconnect());
const period = ref<MoodPeriod>('month');
const anchor = ref<string | null>(null);
const view = ref<View>('summary');
const slide = ref<'forward' | 'backward'>();
const when = ref<TimeView>('slot');

function selectView(target: View): void {
	if (target === displayView.value) return;
	slide.value = views.indexOf(target) > views.indexOf(displayView.value) ? 'forward' : 'backward';
	view.value = target;
}

async function openInsight(target: 'trend' | 'when' | 'tags', detail: TimeView): Promise<void> {
	selectView(target);
	when.value = detail;
	await nextTick();
	review.value?.querySelector<HTMLButtonElement>(`button[data-view="${target}"]`)?.focus();
}

const displayView = computed(() => wide.value && view.value === 'summary' ? 'trend' : view.value);
const start = computed(() => periodStart(anchor.value ?? props.initialDate ?? props.today, period.value, props.weekStart));
const end = computed(() => shiftPeriod(start.value, period.value, 1));
const previousStart = computed(() => shiftPeriod(start.value, period.value, -1));
const inRange = (from: string, until: string) => props.entries.filter(row => row.date >= from && row.date < until);
const rows = computed(() => inRange(start.value, end.value));
const indicator = useSlidingIndicator(viewNav, 'button[aria-pressed="true"]', () => [displayView.value, wide.value, rows.value.length > 0]);
const stats = computed(() => summarizeMoods(rows.value, inRange(previousStart.value, start.value)));
const canPrevious = computed(() => props.today < start.value || props.entries.some(row => row.date < start.value));
const canNext = computed(() => end.value <= props.today || props.entries.some(row => row.date >= end.value));
const dayOrder = computed(() => props.weekStart === 'mon' ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6]);
const weekday = new Intl.DateTimeFormat(versatileLang, { weekday: 'short' });

function dayLabel(index: number): string { return weekday.format(new Date(2023, 0, 1 + index)); }

const rangeLabel = computed(() => {
	const first = new Date(start.value + 'T12:00:00');
	if (period.value === 'week') {
		const last = new Date(end.value + 'T12:00:00');
		last.setDate(last.getDate() - 1);
		const dates = { month: 'numeric', day: 'numeric' } as const;
		const full = new Intl.DateTimeFormat(versatileLang, { ...dates, year: 'numeric' }).formatRange(first, last);
		const short = new Intl.DateTimeFormat(versatileLang, { ...dates, year: first.getFullYear() === last.getFullYear() ? undefined : '2-digit' }).formatRange(first, last);
		return { full, short };
	}
	const full = new Intl.DateTimeFormat(versatileLang, { year: 'numeric', month: period.value === 'month' ? 'long' : undefined }).format(first);
	return { full, short: full };
});

function setPeriod(unit: MoodPeriod): void { period.value = unit; anchor.value = null; }

function openMonth(date: string): void { period.value = 'month'; anchor.value = date; view.value = 'trend'; }

const comparison = computed(() => {
	const { total, previous } = stats.value;
	if (total.total < 5 || previous.total < 5) return '';
	const delta = total.high - previous.high;
	return delta >= 0.05 ? copy.moreHigh : delta <= -0.05 ? copy.lessHigh : copy.similar;
});
const softLabel = computed(() => {
	const counts = stats.value.total.counts;
	const peak = Math.max(...counts);
	if (counts.indexOf(peak) !== counts.lastIndexOf(peak)) return '';
	return [copy.soft1, copy.soft2, copy.soft3, copy.soft4, copy.soft5][counts.indexOf(peak)];
});
const percent = (level: number) => Math.round(100 * stats.value.total.counts[level - 1] / rows.value.length);
const levelStyle = (level: number) => ({ '--level': 'var(--mood-' + level + ')', '--ink': 'var(--mood-ink-' + level + ')' });
const timeRows = computed(() => when.value === 'slot' ? stats.value.slots.map((dist, i) => ({ label: slots[i], range: slotRanges[i], dist }))
	: dayOrder.value.map(i => ({ label: dayLabel(i), range: '', dist: stats.value.weekdays[i] })));

function heatLabel(cell: MoodDistribution): string {
	return (cell.total < 3 ? copy.insufficient : levels[Math.round(cell.mean) - 1]) + ' · ' + tx.count({ count: cell.total });
}

const swingDays = computed(() => stats.value.swings.reduce((sum, n) => sum + n, 0));

const insights = computed(() => {
	const data = stats.value;
	const result: { text: string; view: 'when' | 'tags' | 'trend'; when: TimeView; count: number }[] = [];
	const eligible = data.slots.map((dist, i) => ({ dist, label: slots[i] })).filter(slot => slot.dist.total >= 5).sort((a, b) => b.dist.high - a.dist.high);
	const best = eligible.at(0);
	const worst = eligible.at(-1);
	if (best && worst && best.dist.high - worst.dist.high >= 0.12) result.push({
		text: tx.slotInsight({ high: best.label, low: worst.label }), count: best.dist.total + worst.dist.total, view: 'when', when: 'slot',
	});
	const tag = data.tags.filter(item => item.dist.total >= 5 && item.difference >= 0.4).sort((a, b) => b.difference - a.difference).at(0);
	if (tag) result.push({ text: tx.tagInsight({ tag: tag.tag.label }), count: tag.dist.total, view: 'tags', when: 'slot' });
	if (period.value !== 'week' && data.total.total >= 5) {
		const lowShare = (d: MoodDistribution) => (d.counts[0] + d.counts[1]) / d.total;
		const cells = data.heat.flatMap((row, d) => row.map((dist, s) => ({ dist, d, s }))).filter(cell => cell.dist.total >= 5).sort((a, b) => lowShare(b.dist) - lowShare(a.dist));
		const cell = cells.at(0);
		if (cell && lowShare(cell.dist) - lowShare(data.total) >= 0.15) result.push({ text: tx.cellInsight({ day: dayLabel(cell.d), slot: slots[cell.s] }), count: cell.dist.total, view: 'when', when: 'heat' });
	}
	if (data.total.total >= 5 && data.previous.total >= 5 && data.days - data.previousDays >= 3) {
		result.push({ text: tx.daysInsight({ count: data.days - data.previousDays }), count: data.total.total + data.previous.total, view: 'trend', when: 'slot' });
	}
	return result.slice(0, 3);
});
</script>

<style scoped>
.review { display: grid; gap: 0; container: mood-review / inline-size; min-width: 0; color: var(--fg); font-size: 1rem; line-height: 1.6; }
.review *, .review *::before { box-sizing: border-box; }
.reviewToolbar {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
	grid-template-areas: "back title settings" "range range range" "views views views";
	align-items: center;
	min-width: 0;
}
.toolbarBack { grid-area: back; justify-self: start; }
.toolbarTitle { grid-area: title; min-width: 0; text-align: center; }
.toolbarSettings { grid-area: settings; justify-self: end; }
.range { grid-area: range; min-width: 0; }
.views { grid-area: views; }
.reviewToolbar .range + .views { margin-top: 8px; }
.review button { min-width: 44px; min-height: 44px; border: 0; cursor: pointer; color: var(--fg); background: transparent; font: inherit; }
.review button:focus-visible { outline: 2px solid var(--accent-ink, var(--accent)); outline-offset: -2px; }
.review button:disabled { opacity: .4; cursor: default; }
.reviewTabs {
	--tab-radius: min(16px, var(--control-radius, 12px));
	position: relative;
	isolation: isolate;
	display: grid;
	grid-auto-flow: column;
	grid-auto-columns: minmax(0, 1fr);
	inline-size: min(100%, 28rem);
	margin-inline: auto;
	gap: 3px;
	padding: 3px;
	border: 1px solid var(--rule);
	border-radius: var(--tab-radius);
	background: var(--fill);
}
.tabIndicator {
	position: absolute;
	inset: 0 auto auto 0;
	border-radius: max(0px, calc(var(--tab-radius) - 4px));
	background: var(--accent);
	pointer-events: none;
}
.reviewTabs button {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	padding: 4px;
	border-radius: max(0px, calc(var(--tab-radius) - 4px));
	color: var(--fg-2);
	font-size: .94rem;
	line-height: 1.35;
	text-align: center;
}
.reviewTabs button:hover { background: var(--surface); color: var(--fg); }
.reviewTabs button[aria-pressed='true'] { background: var(--accent); color: var(--on-accent); font-weight: 700; }
.reviewTabs[data-positioned='true'] button[aria-pressed='true'] { background: transparent; }
.reviewTabs button:focus-visible { outline: 2px solid var(--fg); outline-offset: 1px; }
.range { display: grid; grid-template-columns: 44px minmax(0, auto) 44px; justify-content: center; align-items: center; }
.range strong { line-height: 1.35; font-variant-numeric: tabular-nums; text-align: center; font-family: var(--htk-font-head, inherit); }
.shortWeek { display: none; }
.range button { border-radius: var(--control-radius, 5px); color: var(--accent-ink, var(--accent)); }
.range button:hover:not(:disabled) { background: var(--fill); }
.periodSelect, .timeSelect { position: relative; display: inline-flex; align-items: center; min-height: 44px; border-radius: var(--control-radius, 8px); }
.periodSelect { justify-content: center; gap: 7px; padding: 0 8px; }
.periodSelect:hover, .timeSelect:hover { background: var(--fill); }
.periodSelect:focus-within { outline: 2px solid var(--accent-ink, var(--accent)); outline-offset: -2px; }
.periodSelect i, .timeSelect i { color: var(--fg-2); }
.periodSelect .ti-chevron-down, .timeSelect i { font-size: .8rem; }
.periodSelect select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.timeSelect { margin-bottom: 4px; }
.timeSelect select { appearance: none; min-height: 44px; padding: 4px 28px 4px 10px; border: 1px solid var(--rule); border-radius: inherit; background: transparent; color: var(--fg); font: inherit; cursor: pointer; }
.timeSelect i { position: absolute; inset-inline-end: 9px; pointer-events: none; }
.layout { display: grid; min-width: 0; align-items: start; }
.layout[data-wide='true'] { grid-template-columns: minmax(292px, .91fr) minmax(0, 1.2fr); column-gap: 20px; }
.layout[data-wide='true'] .summary { grid-column: 1; padding-inline-end: 18px; border-inline-end: 1px solid var(--rule); }
.layout[data-wide='true'] .panel { grid-column: 2; }
.layout[data-slide='forward'] { --slide-offset: 9px; }
.layout[data-slide='backward'] { --slide-offset: -9px; }
.layout[data-slide='forward']:dir(rtl) { --slide-offset: -9px; }
.layout[data-slide='backward']:dir(rtl) { --slide-offset: 9px; }
@keyframes mood-panel-in {
	from { opacity: .65; transform: translateX(var(--slide-offset)); }
	to { opacity: 1; transform: translateX(0); }
}
@media (prefers-reduced-motion: no-preference) {
	.review[data-motion='true'] .tabIndicator[data-animate='true'] {
		transition: transform 280ms cubic-bezier(.22, 1, .36, 1), width 280ms cubic-bezier(.22, 1, .36, 1);
	}
	.review[data-motion='true'] .reviewTabs button { transition: color 150ms ease; }
	.review[data-motion='true'] .layout[data-slide] > .panel,
	.review[data-motion='true'] .layout[data-slide][data-wide='false'] > .summary {
		animation: mood-panel-in 200ms cubic-bezier(.22, 1, .36, 1);
	}
}
.summary, .panel { min-width: 0; padding-block: 20px 8px; }
.review h4 { margin: 0 0 10px; font: 700 1.12rem/1.5 var(--htk-font-head, inherit); }
.review .headline { margin-bottom: 3px; font: 700 clamp(1.4rem, 4.5cqi, 1.8rem)/1.45 var(--htk-font-head, inherit); }
.review p { margin: 6px 0; line-height: 1.72; }
.meta, .hint, .review small, footer { color: var(--fg-2); }
.meta, .hint, .score { font-size: .94rem; }
.review small { font-size: .86rem; }
.summaryMeta { font-variant-numeric: tabular-nums; }
.mainBand { height: 24px; margin: 16px 0 12px; }
.legend, .observations { margin: 0; padding: 0; list-style: none; }
.legend { display: grid; gap: 6px; margin-bottom: 20px; }
.legend li { display: grid; grid-template-columns: 32px auto minmax(12px, 1fr) auto; align-items: center; gap: 10px; font-size: .98rem; }
.legend small { font-variant-numeric: tabular-nums; }
.face { display: inline-grid; place-items: center; width: 32px; height: 32px; font-size: 21px; border-radius: 50%; color: var(--ink); background: var(--level); }
.track { display: block; overflow: hidden; height: 8px; border-radius: var(--control-radius, 6px); background: var(--fill-2); }
.track span { display: block; height: 100%; background: var(--level); }
.comparison { display: flex; gap: 10px; padding-block: 14px; border-block-start: 1px solid var(--rule); }
.comparison > i { color: var(--accent-ink, var(--accent)); margin-top: 5px; }
.comparison p { margin: 0; }
.score { padding: 10px 12px; background: var(--fill); border-radius: var(--control-radius, 5px); }
.score b { font-variant-numeric: tabular-nums; }
.summaryInsights h4 { margin-top: 26px; }
.observations li { border-bottom: 1px solid var(--rule); }
.observations li button { display: block; inline-size: 100%; text-align: start; padding: 8px 2px; line-height: 1.55; }
.observations li button:hover { background: var(--fill); }
.insightAction { display: inline-block; margin-inline-start: .25em; color: var(--accent-ink, var(--accent)); font-size: .86rem; }
.distRow { display: grid; grid-template-columns: minmax(63px, .7fr) minmax(64px, 2fr) auto; align-items: center; gap: 10px; padding-block: 7px; min-height: 52px; }
.distRow > div:first-child { display: grid; }
.distRow small { font-variant-numeric: tabular-nums; }
.heat { table-layout: fixed; width: 100%; max-width: 560px; border-spacing: 4px; font-size: .94rem; }
.heatPeriods button { padding: 4px 12px; margin-inline-end: 6px; border: 1px solid var(--rule); border-radius: var(--control-radius); color: var(--accent-ink); }
.heatPeriods button:hover { background: var(--fill); }
.heat caption { text-align: start; margin: 8px 0; }
.sparseKey { display: inline-flex; align-items: center; gap: 5px; margin-inline-start: 8px; font-size: .86rem; color: var(--fg-2); }
.sparseKey i { width: 15px; height: 15px; border: 1px solid var(--rule); border-radius: 3px; }
.heat th { font-weight: 600; color: var(--fg-2); }
.heat td { height: 44px; text-align: center; background: var(--level); border-radius: var(--control-radius, 4px); color: var(--ink); }
.heat td > span { display: inline-flex; align-items: center; gap: 3px; }
.heat small { color: inherit; }
.heat td[data-sparse='true'], .sparseKey i { background: repeating-linear-gradient(135deg, var(--fill), var(--fill) 4px, var(--rule) 4px, var(--rule) 5px); color: var(--fg); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.swing { --level: var(--fg-2); }
.tagRow { padding: 14px 0; border-bottom: 1px solid var(--rule); }
.tagRow > div:first-child { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; font-size: 1rem; }
.verdict { margin-inline-start: auto; }
.key { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin: 20px 0 6px; }
.key span { display: inline-flex; align-items: center; gap: 6px; font-size: .87rem; }
.key .face { width: 24px; height: 24px; font-size: 17px; }
.empty { text-align: center; display: grid; justify-items: center; align-content: center; gap: 14px; min-height: 230px; border-block-start: 1px solid var(--rule); }
.empty > i { font-size: 2.5rem; color: var(--fg-2); }
.empty button { background: var(--accent); color: var(--on-accent); padding: 0 18px; border-radius: var(--control-radius, 6px); }
footer { margin-top: 20px; padding-block: 13px; border-block-start: 1px solid var(--rule); font-size: .87rem; line-height: 1.65; text-align: center; }
@container mood-review (min-width: 700px) {
	.reviewToolbar {
		grid-template-columns: auto auto minmax(0, 1fr) minmax(0, 1.12fr) auto;
		grid-template-areas: "back title range views settings";
		column-gap: 8px;
		padding-bottom: 6px;
		border-bottom: 1px solid var(--rule);
	}
	.reviewToolbar .views { inline-size: 100%; max-inline-size: 24rem; margin: 0; justify-self: center; }
	.reviewToolbar .range + .views { margin-top: 0; }
	.reviewToolbar .range strong { overflow-wrap: anywhere; }
}
@container mood-review (min-width: 700px) and (max-width: 959px) {
	.toolbarBack :deep(button > span) { display: none; }
	.reviewToolbar .periodSelect { gap: 4px; padding-inline: 3px; }
}
@container mood-review (min-width: 700px) {
	.summary { padding-block: 10px 2px; }
	.review .headline { font-size: 1.32rem; margin-bottom: 0; }
	.review .summaryMeta { margin: 0; }
	.mainBand { height: 14px; margin-block: 8px; }
	.legend { gap: 2px; margin-bottom: 8px; }
	.legend li { grid-template-columns: 26px auto minmax(12px, 1fr) auto; }
	.legend .face { width: 26px; height: 26px; font-size: 18px; }
	.comparison { gap: 6px; padding-block: 6px; font-size: .92rem; }
	.comparison p { display: inline; margin-inline-end: .5em; line-height: 1.45; }
	.score { padding: 5px 8px; }
	.summaryInsights h4 { margin: 10px 0 2px; font-size: 1.04rem; }
	.observations li button { font-size: .94rem; line-height: 1.45; padding-block: 5px; }
	.panel { padding-block: 10px 2px; }
	.tagList { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); column-gap: 16px; }
	.tagRow { padding-block: 8px; }
	footer { margin-top: 8px; padding-block: 6px; }
}
@container mood-review (700px <= width < 820px) {
	.reviewToolbar { grid-template-columns: auto auto minmax(0, 1fr) max-content auto; }
	.reviewToolbar .views { inline-size: max-content; grid-auto-columns: auto; }
	.views button { white-space: nowrap; }
	.views button i, .periodSelect > .ti-calendar { display: none; }
	.summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; column-gap: 20px; }
	.summaryInsights { padding-inline-start: 18px; border-inline-start: 1px solid var(--rule); }
	.summaryInsights h4 { margin-top: 0; }
}
@container mood-review (700px <= width < 1048px) {
	.periodSelect:has(.shortWeek) > .ti-calendar, .fullWeek { display: none; }
	.shortWeek { display: inline; white-space: nowrap; }
}
@container mood-review (820px <= width < 1048px) {
	.reviewToolbar:has(.shortWeek) { grid-template-columns: auto auto minmax(0, 1.2fr) minmax(0, 1fr) auto; }
	/* Leave room for the calendar and flow plot side by side while keeping the summary legible. */
	.layout[data-wide='true'] { grid-template-columns: max(292px, calc(100% - 605px)) minmax(0, 1fr); }
}
@container (max-width: 460px) {
	.legend li { gap: 7px; }
}
@container (max-width: 370px) {
	.views button i { display: none; }
}
@container (max-width: 350px) {
	.periodSelect > .ti-calendar { display: none; }
	.periodSelect { gap: 4px; padding-inline: 3px; }
}
</style>
