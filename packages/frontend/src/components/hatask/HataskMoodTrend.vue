<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<div class="trend">
	<template v-if="period === 'week'">
		<header><h3>{{ copy.dailyRecords }}</h3><small>{{ countLabel }}</small></header>
		<div class="scroll">
			<div class="week" data-mood-week role="group" :aria-label="copy.dailyRecords" :aria-describedby="uid + '-week-help'">
				<section v-for="day in days" :key="day.date" :data-mood-day="day.date" :data-today="day.date === today">
					<time :datetime="day.date" :title="fullDate(day.date)"><small>{{ weekdays[day.weekday] }}</small><b>{{ day.day }}</b></time>
					<button
						v-for="entry in day.rows" :id="uid + '-' + entry.id" :key="entry.id" type="button" class="face"
						:data-mood-entry="entry.id" :aria-label="[fullDate(day.date), entry.time, label(entry.level)].join(' · ')"
						:aria-expanded="selectedId === entry.id" :aria-controls="selectedId === entry.id ? uid + '-detail' : undefined"
						@click="select($event, day.date, entry.id)"
					>
						<i :class="['ti', icons[Number(entry.level) - 1]]" :style="palette(Number(entry.level))" aria-hidden="true"></i>
					</button>
					<span v-if="!day.rows.length" class="noFace" role="img" :aria-label="main.noRecordsYet"></span>
				</section>
				<div v-if="entries.length >= 5" class="weekKey"><span class="swatch connected" aria-hidden="true"></span>{{ copy.dailyAverage }}</div>
				<svg v-if="entries.length >= 5" class="weekLine" viewBox="0 0 700 44" preserveAspectRatio="none" role="img" :aria-label="copy.weekLine">
					<path :d="weeklyPath" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
					<template v-for="(day, index) in days" :key="day.date">
						<circle v-if="day.average !== null" :cx="index * 100 + 50" :cy="weekY(day.average)" r="3" fill="currentColor"/>
					</template>
				</svg>
				<div v-if="entries.length >= 5" class="weekAxis" aria-hidden="true"><small v-for="day in days" :key="day.date">{{ weekdays[day.weekday] }}</small></div>
			</div>
		</div>
		<p :id="uid + '-week-help'" class="srOnly">{{ copy.weekHint }}</p>
		<p v-if="entries.length < 5" class="hint">{{ copy.fewRecords }}</p>
	</template>

	<div v-else-if="period === 'month'" class="monthGrid">
		<section>
			<header><h3>{{ copy.calendar }}</h3><small>{{ countLabel }}</small></header>
			<div class="scroll">
				<div class="calendar" role="group" :aria-label="copy.calendar" :aria-describedby="uid + '-day-help'">
					<small v-for="(weekday, index) in orderedWeekdays" :key="index" class="weekday">{{ weekday }}</small>
					<span v-for="n in leading(days[0].weekday)" :key="'pre-' + n" class="lead" aria-hidden="true"></span>
					<button
						v-for="day in days" :key="day.date" type="button" :data-today="day.date === today" :disabled="!day.rows.length"
						:style="day.average === null ? undefined : palette(Math.round(day.average))" :aria-label="dayDescription(day)"
						:aria-expanded="day.date === selectedDate" :aria-controls="day.date === selectedDate ? uid + '-detail' : undefined" @click="select($event, day.date)"
					>
						<span>{{ day.day }}<small class="compactWeekday"> {{ weekdays[day.weekday] }}</small></span>
						<i v-if="day.average !== null" :class="['ti', icons[Math.round(day.average) - 1]]" aria-hidden="true"></i>
					</button>
				</div>
			</div>
			<p :id="uid + '-day-help'" class="srOnly">{{ copy.dayHint }}</p>
		</section>

		<section>
			<header><h3>{{ copy.flow }}</h3><small>{{ countLabel }}</small></header>
			<ul class="flowLegend" :aria-label="copy.chartLegend">
				<li><span class="swatch dot" aria-hidden="true"></span>{{ copy.dailyAverage }}</li>
				<li v-if="hasRolling"><span class="swatch line" aria-hidden="true"></span>{{ copy.rollingAverage }}</li>
			</ul>
			<div class="flowPlot">
				<div class="flowAxis" aria-hidden="true">
					<i v-for="level in 5" :key="level" :class="['axisFace', 'ti', icons[level - 1]]" :style="{ ...palette(level), top: (100 * monthY(level) / 154) + '%' }" :title="label(level)"></i>
				</div>
				<svg class="flow" viewBox="16 0 310 154" role="img" :aria-label="[copy.flow, hasRolling ? copy.lineHint : copy.dailyAverage].join(' · ')">
					<line v-for="level in 5" :key="level" x1="22" x2="320" :y1="monthY(level)" :y2="monthY(level)" stroke="var(--rule)"/>
					<template v-for="(day, index) in days" :key="day.date">
						<circle v-if="day.average !== null" :cx="monthX(index)" :cy="monthY(day.average)" r="3" fill="var(--fg-2)" opacity=".68"/>
						<circle v-if="hasRolling && day.rolling !== null && days[index - 1]?.rolling == null && days[index + 1]?.rolling == null" :cx="monthX(index)" :cy="monthY(day.rolling)" r="2" fill="var(--accent-ink, var(--accent))"/>
						<text v-if="index % 7 === 0" :x="monthX(index)" y="149" text-anchor="middle">{{ day.day }}</text>
					</template>
					<path v-if="hasRolling" :d="rollingPath" fill="none" stroke="var(--accent-ink, var(--accent))" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
			</div>
			<p v-if="!hasRolling" class="hint">{{ copy.fewRecords }}</p>
		</section>
	</div>

	<template v-else>
		<header><h3>{{ copy.yearColors }}</h3><small>{{ countLabel }}</small></header>
		<div class="months" role="group" :aria-label="copy.yearColors" :aria-describedby="uid + '-month-help'">
			<button v-for="month in months" :key="month.start" type="button" class="miniMonth" :aria-label="month.label + ' · ' + tx.records({ count: month.count })" @click="emit('month', month.start)">
				<span class="monthHeading"><strong>{{ month.label }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></span>
				<span class="miniCalendar" aria-hidden="true">
					<span v-for="n in leading(month.days[0].weekday)" :key="'pre-' + n"></span>
					<span v-for="day in month.days" :key="day.date" class="cell" :style="day.average === null ? undefined : palette(Math.round(day.average))"></span>
				</span>
			</button>
		</div>
		<p :id="uid + '-month-help'" class="srOnly">{{ copy.monthHint }}</p>
		<header><h3>{{ copy.monthShares }}</h3><small>{{ countLabel }}</small></header>
		<div class="bars" role="img" :aria-label="copy.monthShares">
			<div v-for="(month, index) in months" :key="month.start" aria-hidden="true">
				<div class="bar" :data-sparse="month.count > 0 && month.count < 5">
					<template v-if="month.count >= 5">
						<span v-for="(count, level) in month.levelCounts" :key="level" :style="{ flexGrow: count, background: 'var(--mood-' + (level + 1) + ')' }"></span>
					</template>
				</div>
				<small>{{ index + 1 }}</small>
			</div>
		</div>
		<p v-if="months.some(month => month.count > 0 && month.count < 5)" class="hint">{{ copy.fewRecords }}</p>
	</template>

	<section v-if="selectedDay && period !== 'year'" :id="uid + '-detail'" ref="detailPanel" class="dayDetail" tabindex="-1" :aria-label="fullDate(selectedDay.date)" @keydown.esc="closeDetail">
		<header><h4>{{ fullDate(selectedDay.date) }}</h4><button type="button" class="close" :aria-label="i18n.ts.close" @click="closeDetail"><i class="ti ti-x" aria-hidden="true"></i></button></header>
		<article v-for="entry in selectedRows" :key="entry.id" :aria-labelledby="selectedId ? uid + '-' + entry.id : undefined" :data-mood-detail="entry.id">
			<i class="detailFace ti" :class="icons[Number(entry.level) - 1]" :style="palette(Number(entry.level))" aria-hidden="true"></i>
			<div>
				<strong>{{ label(entry.level) }}</strong> <time :datetime="entry.date + 'T' + entry.time">{{ entry.time }}</time>
				<HataskEmoji v-if="entry.emoji" :emoji="entry.emoji"/>
				<p v-if="entry.note && entry.note !== '（ひとことなし）'">{{ entry.note }}</p>
				<div v-if="moodTags(entry.tags).length" class="tags">
					<span v-for="tag in MOOD_TAGS.filter(t => moodTags(entry.tags).includes(t.id))" :key="tag.id"><i :class="['ti', tag.icon]" aria-hidden="true"></i>{{ tag.label }}</span>
				</div>
			</div>
		</article>
	</section>

	<details class="tables">
		<summary>{{ copy.table }}</summary>
		<div v-if="period === 'year'" class="scroll">
			<table>
				<caption>{{ copy.monthShares }}</caption>
				<thead><tr><th scope="col">{{ copy.month }}</th><th scope="col">{{ copy.count }}</th><th v-for="name in labels" :key="name" scope="col">{{ name }}</th></tr></thead>
				<tbody>
					<tr v-for="month in months" :key="month.start">
						<th scope="row">{{ month.label }}</th><td>{{ month.count }}</td>
						<td v-for="(count, lv) in month.levelCounts" :key="lv">{{ month.count < 5 ? '—' : Math.round(count / month.count * 100) + '%' }}</td>
					</tr>
				</tbody>
			</table>
		</div>
		<table>
			<caption>{{ copy.dailyRecords }}</caption>
			<thead><tr><th scope="col">{{ copy.day }}</th><th scope="col">{{ copy.count }}</th><th scope="col">{{ copy.dailyAverage }}</th><th v-if="period === 'month'" scope="col">{{ copy.rollingAverage }}</th></tr></thead>
			<tbody>
				<tr v-for="day in days" :key="day.date">
					<th scope="row">{{ shortDate(day.date) }}</th><td>{{ day.rows.length }}</td><td>{{ describeAverage(day.average) }}</td>
					<td v-if="period === 'month'">{{ day.rolling === null || entries.length < 5 ? '—' : describeAverage(day.rolling) }}</td>
				</tr>
			</tbody>
		</table>
	</details>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { buildMoodTrendDays, moodLinePath } from './hatask-mood-trend.js';
import type { MoodPeriod, MoodTrendDay } from './hatask-mood-trend.js';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';
import HataskEmoji from '@/components/HataskEmoji.vue';
import { i18n } from '@/i18n.js';
import { journalLocalDateTime } from '@/utility/hatask-journal.js';
import { MOOD_TAGS, moodTags } from '@/utility/hatask-mood-tags.js';
import { versatileLang } from '@/utility/intl-const.js';

const props = defineProps<{
	period: MoodPeriod;
	start: string;
	entries: readonly HataskJournalEntry[];
	entryHistory: readonly HataskJournalEntry[];
	weekStart: 'mon' | 'sun';
	showScores: boolean;
	today?: string;
}>();
const emit = defineEmits<{ month: [date: string] }>();
const uid = useId();
const copy = i18n.ts._hata._hatask._moodTrend;
const tx = i18n.tsx._hata._hatask._moodTrend;
const main = i18n.ts._hata._hatask._main;
const labels = [main.moodLevelHard, main.moodLevelUneasy, main.moodLevelNeutral, main.moodLevelGood, main.moodLevelGreat];
const icons = ['ti-mood-cry', 'ti-mood-sad', 'ti-mood-neutral', 'ti-mood-smile', 'ti-mood-heart'];
const today = computed(() => props.today ?? journalLocalDateTime().date);
const days = computed(() => buildMoodTrendDays(props.start, props.period, props.entries, props.entryHistory, today.value));
const countLabel = computed(() => tx.records({ count: props.entries.length }));
const weekdayFormat = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', weekday: 'narrow' });
const monthFormat = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', month: 'short' });
const dayFormat = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const fullFormat = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', dateStyle: 'full' });
const weekdays = Array.from({ length: 7 }, (_, i) => weekdayFormat.format(Date.UTC(2026, 10, 1 + i)));
const orderedWeekdays = computed(() => props.weekStart === 'sun' ? weekdays : [...weekdays.slice(1), weekdays[0]]);
const leading = (weekday: number) => (weekday + (props.weekStart === 'sun' ? 0 : 6)) % 7;
const fullDate = (date: string) => fullFormat.format(new Date(date + 'T00:00:00Z'));
const shortDate = (date: string) => dayFormat.format(new Date(date + 'T00:00:00Z'));
const label = (level: number | string) => labels[Number(level) - 1];
const palette = (level: number) => ({ background: 'var(--mood-' + level + ')', color: 'var(--mood-ink-' + level + ')' });

function describeAverage(value: number | null): string {
	if (value === null) return copy.noEntry;
	const stage = tx.near({ level: label(Math.round(value)) });
	return props.showScores ? stage + ' (' + value.toFixed(1) + ')' : stage;
}

function dayDescription(day: MoodTrendDay): string {
	return [fullDate(day.date), describeAverage(day.average), tx.records({ count: day.rows.length })].join(' · ');
}

const weekY = (value: number) => 39 - (value - 1) * 8.5;
const monthX = (index: number) => 24 + index * (294 / (days.value.length - 1));
const monthY = (value: number) => 127 - (value - 1) * 29;
const weeklyPath = computed(() => moodLinePath(days.value.map(day => day.average), index => index * 100 + 50, weekY));
const hasRolling = computed(() => props.entries.length >= 5 && days.value.some(day => day.rolling !== null));
const rollingPath = computed(() => moodLinePath(days.value.map(day => day.rolling), monthX, monthY));

const months = computed(() => Array.from({ length: 12 }, (_, index) => {
	const start = props.start.slice(0, 4) + '-' + String(index + 1).padStart(2, '0') + '-01';
	const monthDays = days.value.filter(day => day.date.slice(0, 7) === start.slice(0, 7));
	const levelCounts = [0, 0, 0, 0, 0];
	for (const day of monthDays) for (const entry of day.rows) levelCounts[Number(entry.level) - 1]++;
	const count = levelCounts.reduce((total, number) => total + number, 0);
	return { start, label: monthFormat.format(new Date(start + 'T00:00:00Z')), days: monthDays, count, levelCounts };
}));

const selectedDate = ref('');
const selectedId = ref('');
const selectedDay = computed(() => days.value.find(day => day.date === selectedDate.value && day.rows.length > 0));
const selectedRows = computed(() => selectedDay.value?.rows.filter(entry => !selectedId.value || entry.id === selectedId.value) ?? []);
const detailPanel = ref<HTMLElement>();
let opener: HTMLElement | null = null;

function closeDetail(): void {
	selectedDate.value = '';
	selectedId.value = '';
	opener?.focus();
}

async function select(event: MouseEvent, date: string, entryId = ''): Promise<void> {
	opener = event.currentTarget as HTMLElement;
	const shouldClose = selectedDate.value === date && selectedId.value === entryId;
	selectedDate.value = shouldClose ? '' : date;
	selectedId.value = shouldClose ? '' : entryId;
	if (!shouldClose) {
		await nextTick();
		detailPanel.value?.focus();
	}
}

watch([() => props.period, () => props.start], () => {
	selectedDate.value = '';
	selectedId.value = '';
});
</script>

<style scoped>
.trend { min-width: 0; container-type: inline-size; color: var(--fg); }
header { display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; margin: 0 0 10px; }
h3, h4 { margin: 0; font: 700 1.08rem/1.5 var(--htk-font-head, inherit); color: var(--fg); }
small, .hint, .dayDetail time { font-size: .88rem; color: var(--fg-3); }
.hint { margin: 10px 0 18px; line-height: 1.6; }
.srOnly { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible, summary:focus-visible { outline: 2px solid var(--accent-ink, var(--accent)); outline-offset: -2px; }
.scroll { overflow-x: auto; }
.week, .calendar { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); min-width: 0; }
.week { grid-template-rows: auto auto; }
.weekAxis { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-column: 1 / -1; text-align: center; }
.compactWeekday { display: none; }
.week section { display: flex; align-items: center; flex-direction: column; gap: 3px; border-radius: var(--control-radius, 5px); padding-block: 4px; }
.week section[data-today='true'] { background: var(--fill); }
.week time { text-align: center; display: grid; }
.weekLine { width: 100%; height: 40px; grid-column: 1 / -1; color: var(--accent-ink, var(--accent)); }
.weekKey { grid-column: 1 / -1; gap: 7px; margin: 12px 0 4px; }
.weekKey, .flowLegend li { display: flex; align-items: center; font-size: .85rem; color: var(--fg-2); }
.face { display: grid; place-items: center; min-width: 44px; min-height: 44px; padding: 0; background: var(--surface); border: 1px solid var(--rule); border-radius: var(--control-radius, 7px); }
.face:hover, .calendar button:enabled:hover, .miniMonth:hover { border-color: var(--accent-ink); }
.face[aria-expanded='true'], .calendar button[aria-expanded='true'] { outline: 2px solid var(--fg); outline-offset: -2px; }
.face i, .detailFace { display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; font-size: 21px; }
.noFace { width: 28px; height: 28px; margin: 7px; border: 1px dashed var(--rule); border-radius: 50%; }
.monthGrid { display: grid; gap: 20px 22px; }
.monthGrid section { min-width: 0; }
.calendar { gap: 1px; min-width: 0; text-align: center; }
.calendar small { padding-block: 3px; }
.calendar button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; min-height: 44px; min-block-size: clamp(46px, 13cqi, 62px); border: 1px solid var(--rule); border-radius: var(--control-radius, 5px); background: transparent; font-size: .96rem; font-variant-numeric: tabular-nums; }
.calendar button:enabled span { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: .14em; }
.calendar button:disabled { cursor: default; color: var(--fg-3); border-color: transparent; }
.calendar button[data-today='true'] { box-shadow: inset 0 0 0 2px currentColor; }
.calendar button i { font-size: .96rem; }
.flowLegend { display: flex; flex-wrap: wrap; gap: 4px 16px; list-style: none; padding: 0; margin: 0 0 8px; }
.flowLegend li { gap: 6px; }
.swatch { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 12px; }
.swatch.dot::after, .swatch.connected::after { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.swatch.line, .swatch.connected { color: var(--accent-ink, var(--accent)); }
.swatch.line::before, .swatch.connected::before { content: ''; position: absolute; inset-inline: 0; height: 2px; border-radius: 2px; background: currentColor; }
.flowPlot { display: grid; grid-template-columns: 20px minmax(0,1fr); gap: 3px; max-width: 480px; }
.flowAxis { position: relative; }
.axisFace { position: absolute; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; font-size: 16px; transform: translateY(-50%); }
.flow { display: block; width: 100%; height: auto; }
.flow text { fill: var(--fg-3); font-family: inherit; font-size: 12px; }
.months { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 20px; }
.miniMonth { display: flex; flex-direction: column; gap: 6px; min-width: 44px; min-height: 44px; text-align: start; background: var(--surface); border: 1px solid var(--rule); padding: 7px; border-radius: min(12px, var(--card-radius, 12px)); }
.miniMonth:hover { background: var(--fill); }
.monthHeading { display: flex; justify-content: space-between; align-items: center; gap: 4px; width: 100%; }
.monthHeading i { font-size: .82rem; color: var(--fg-2); }
.miniMonth strong { color: var(--fg-2); font-size: .88rem; }
.miniCalendar { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; width: 100%; }
.cell { aspect-ratio: 1; border-radius: 2px; background: var(--fill); }
.bars { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 4px; text-align: center; }
.bar { display: flex; height: 110px; flex-direction: column-reverse; border-radius: 3px; background: var(--fill); overflow: hidden; }
.bar[data-sparse='true'] { background: repeating-linear-gradient(135deg, transparent 0 3px, var(--rule) 3px 4px); }
.dayDetail {
	position: relative;
	box-sizing: border-box;
	margin-block: 14px;
	padding: 8px 16px 16px;
	border: 1px solid var(--rule);
	border-radius: min(18px, var(--card-radius, 12px));
	background: var(--surface);
	box-shadow: 0 3px 10px color-mix(in srgb, var(--fg) 8%, transparent);
}
.dayDetail::before { content: ''; display: block; width: 32px; height: 3px; margin: 0 auto 2px; border-radius: 2px; background: var(--rule); }
.dayDetail header { align-items: center; background: var(--surface); margin: 0; }
.close { display: grid; place-items: center; min-width: 44px; min-height: 44px; padding: 0; border: 0; background: var(--fill); border-radius: var(--control-radius, 5px); }
.dayDetail article { display: flex; align-items: flex-start; gap: 10px; padding-top: 10px; overflow-wrap: anywhere; }
.detailFace { flex-shrink: 0; }
.dayDetail p { margin: 4px 0; white-space: pre-line; }
.tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.tags span { display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 18px; background: var(--fill); color: var(--fg-2); font-size: .88rem; }
.tables { margin-top: 8px; border-top: 1px solid var(--rule); }
.tables summary { padding-block: 12px; min-height: 44px; box-sizing: border-box; color: var(--fg-2); cursor: pointer; font-size: .92rem; }
.tables table { width: 100%; border-collapse: collapse; text-align: start; font-size: .88rem; }
.tables caption { padding: 8px 0; font-weight: bold; text-align: start; }
.tables th, .tables td { padding: 6px 4px; border-bottom: 1px solid var(--rule); text-align: start; }
@container (max-width: 314px) {
	.week { grid-template-columns: 1fr; }
	.week section { flex-direction: row; flex-wrap: wrap; justify-content: flex-start; padding-block: 3px; border-bottom: 1px solid var(--rule); }
	.week time { align-items: center; justify-content: center; width: 46px; font-size: .95rem; }
	.calendar { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
	.calendar .weekday, .calendar .lead { display: none; }
	.compactWeekday { display: inline; color: inherit; font-size: .8rem; }
	.calendar button { min-height: 48px; }
	.months { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.tables table { font-size: .85rem; }
}
@container (min-width: 680px) {
	.monthGrid { grid-template-columns: 1fr 1fr; }
	.months { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container mood-review (min-width: 700px) {
	.monthGrid { gap: 12px 18px; }
	.calendar button { min-block-size: 44px; }
	.flowPlot { max-inline-size: 330px; }
	.months { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 12px; }
	.miniCalendar { max-inline-size: 76px; }
	.bar { height: 72px; }
	.trend:has(> .dayDetail) { display: grid; }
	.dayDetail { grid-row: 1; margin-block: 0 12px; }
	@container (min-width: 585px) {
		.monthGrid { grid-template-columns: minmax(314px, 1.1fr) minmax(0, 1fr); }
		.flow text { font-size: 16px; }
	}
	@container (max-width: 584.99px) {
		.monthGrid section:nth-child(2) { display: grid; grid-template-columns: auto 1fr; align-items: baseline; gap: 4px 12px; }
		.monthGrid section:nth-child(2) header, .flowLegend { margin: 0; }
		.monthGrid section:nth-child(2) header small { display: none; }
		.flowPlot, .monthGrid .hint { grid-column: 1 / -1; }
		.flowPlot { max-inline-size: 310px; }
	}
}
</style>
