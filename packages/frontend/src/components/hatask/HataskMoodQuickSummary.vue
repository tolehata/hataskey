<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<section class="quick-summary" :aria-labelledby="headingId">
	<header class="period"><h3 :id="headingId">{{ copy.quickSevenDays }}</h3><span>{{ dateRange }}</span></header>
	<div class="cards">
		<article data-quick-card="distribution">
			<h4><i class="ti ti-mood-smile" aria-hidden="true"></i>{{ copy.distribution }}</h4>
			<HataskMoodBand v-if="rows.length" :dist="stats.total" class="distribution"/>
			<p v-if="!rows.length" class="empty">{{ trend.noEntry }}</p>
			<template v-else>
				<ul class="leaders">
					<li v-for="(name, index) in names" :key="index">
						<i :class="['ti', faces[index]]" :style="faceStyle(index + 1)" aria-hidden="true"></i>
						<span>{{ name }}</span><strong>{{ tx.count({ count: stats.total.counts[index] }) }}</strong>
					</li>
				</ul>
				<small>{{ i18n.tsx._hata._hatask._journal.recordCount({ count: rows.length }) }}</small>
			</template>
		</article>

		<article data-quick-card="days">
			<h4><i class="ti ti-chart-line" aria-hidden="true"></i>{{ copy.quickDailyChanges }}</h4>
			<div class="dayChart" role="img" :aria-label="dailyDescription">
				<div class="moodAxis" aria-hidden="true">
					<i v-for="level in [5, 3, 1]" :key="level" :class="['ti', faces[level - 1]]" :style="{ ...faceStyle(level), top: y(level) + '%' }" :title="names[level - 1]"></i>
				</div>
				<div class="plot" aria-hidden="true">
					<svg viewBox="0 0 168 100" preserveAspectRatio="none">
						<line v-for="level in [5, 3, 1]" :key="level" x1="0" x2="168" :y1="y(level)" :y2="y(level)" stroke="var(--rule)" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/>
						<path v-if="rows.length >= 5" :d="dailyLine" fill="none" stroke="var(--accent-ink, var(--accent))" stroke-width="1.7" vector-effect="non-scaling-stroke"/>
					</svg>
					<div v-for="day in days" :key="day.date" class="dayColumn">
						<template v-if="rows.length < 5 && day.rows.length">
							<span v-for="(entry, j) in day.rows" :key="entry.id" class="point raw" :style="{ top: y(Number(entry.level)) + '%', marginLeft: (j - (day.rows.length - 1) / 2) * 4 + 'px', background: 'var(--mood-' + entry.level + ')' }"></span>
						</template>
						<span v-else-if="day.average !== null" class="point mean" :style="{ top: y(day.average) + '%', background: 'var(--mood-' + Math.round(day.average) + ')' }"></span>
						<span v-else class="absent"></span>
					</div>
				</div>
				<div class="weekdays" aria-hidden="true"><span v-for="d in days" :key="d.date">{{ weekdays[d.weekday] }}</span></div>
			</div>
			<div v-if="rows.length" class="plotKey">
				<span v-if="rows.length >= 5"><i class="keyMean" aria-hidden="true"></i>{{ trend.dailyAverage }}</span>
				<span v-else><i class="keyRaw" aria-hidden="true"></i>{{ copy.quickEntry }}</span>
				<span v-if="stats.days < 7"><i class="keyAbsent" aria-hidden="true"></i>{{ trend.noEntry }}</span>
			</div>
			<small v-if="stats.days">{{ tx.quickRecordedDays({ count: stats.days }) }}</small>
			<small v-else>{{ journal.noRecentRecords }}</small>
		</article>

		<article data-quick-card="slots">
			<h4><i class="ti ti-clock" aria-hidden="true"></i>{{ copy.slot }}</h4>
			<ul class="slots">
				<li v-for="(slot, i) in stats.slots" :key="slots[i]">
					<span>{{ slots[i] }}</span><span class="track" aria-hidden="true"><span :style="{ width: 100 * slot.total / maxSlot + '%' }"></span></span><span>{{ tx.count({ count: slot.total }) }}</span>
				</li>
			</ul>
			<small v-if="unknownTime">{{ tx.quickUntimed({ count: unknownTime }) }}</small>
		</article>

		<article data-quick-card="tags">
			<h4><i class="ti ti-tags" aria-hidden="true"></i>{{ journal.moodTags }}</h4>
			<p v-if="!rows.length" class="empty">{{ trend.noEntry }}</p>
			<template v-else>
				<p v-if="leadingTags.length" class="caption">{{ copy.quickTopTags }}</p>
				<ul v-if="leadingTags.length" class="leaders tag-leaders">
					<li v-for="group in leadingTags" :key="group.tag.id"><i :class="['ti', group.tag.icon]" aria-hidden="true"></i><span>{{ group.tag.label }}</span><strong>{{ tx.count({ count: group.dist.total }) }}</strong></li>
				</ul>
				<small>{{ tx.untagged({ count: stats.untagged }) }}</small>
			</template>
		</article>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import HataskMoodBand from './HataskMoodBand.vue';
import { buildMoodTrendDays, moodLinePath, shiftMoodDate } from './hatask-mood-trend.js';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';
import { i18n } from '@/i18n.js';
import { summarizeMoods } from '@/utility/hatask-mood-review.js';
import { versatileLang } from '@/utility/intl-const.js';

const props = defineProps<{ entries: readonly HataskJournalEntry[]; today: string }>();
const headingId = useId();
const { _main: main, _moodReview: copy, _moodTrend: trend, _journal: journal } = i18n.ts._hata._hatask;
const tx = i18n.tsx._hata._hatask._moodReview;
const firstDay = computed(() => shiftMoodDate(props.today, -6));
const rows = computed(() => props.entries.filter(row => row.date >= firstDay.value && row.date <= props.today));
const stats = computed(() => summarizeMoods(rows.value, []));
const days = computed(() => buildMoodTrendDays(firstDay.value, 'week', rows.value, [], props.today));
const names = [main.moodLevelHard, main.moodLevelUneasy, main.moodLevelNeutral, main.moodLevelGood, main.moodLevelGreat];
const faces = ['ti-mood-cry', 'ti-mood-sad', 'ti-mood-neutral', 'ti-mood-smile', 'ti-mood-heart'];
const weekdayFormat = new Intl.DateTimeFormat(versatileLang, { weekday: 'narrow', timeZone: 'UTC' });
const weekdays = Array.from({ length: 7 }, (_, day) => weekdayFormat.format(Date.UTC(2023, 0, day + 1)));
const slots = [copy.am, copy.midday, copy.pm, copy.late];
const leadingTags = computed(() => stats.value.tags.filter(group => group.dist.total === stats.value.tags[0]?.dist.total));
const unknownTime = computed(() => rows.value.length - stats.value.slots.reduce((n, slot) => n + slot.total, 0));
const maxSlot = computed(() => Math.max(1, ...stats.value.slots.map(slot => slot.total)));
const dateFormat = new Intl.DateTimeFormat(versatileLang, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
const atMidnight = (date: string) => new Date(date + 'T00:00:00Z');
const dateRange = computed(() => dateFormat.formatRange(atMidnight(firstDay.value), atMidnight(props.today)));
const faceStyle = (level: number) => ({ background: 'var(--mood-' + level + ')', color: 'var(--mood-ink-' + level + ')' });
const x = (i: number) => 12 + i * 24;
const y = (v: number) => 86 - (v - 1) * 18;
const dailyLine = computed(() => moodLinePath(days.value.map(day => day.average), x, y));
const dailyDescription = computed(() => days.value.map(day => {
	const date = dateFormat.format(atMidnight(day.date));
	if (day.average === null) return [date, trend.noEntry].join(' · ');
	if (rows.value.length < 5) return [date, ...day.rows.map(entry => names[Number(entry.level) - 1])].join(' · ');
	const near = i18n.tsx._hata._hatask._moodTrend.near({ level: names[Math.round(day.average) - 1] });
	return [date, trend.dailyAverage, near, tx.count({ count: day.rows.length })].join(' · ');
}).join(' / '));
</script>

<style scoped>
.quick-summary { container-type: inline-size; min-width: 0; color: var(--fg); }
.period { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 16px; flex-wrap: wrap; margin-bottom: 9px; }
.period h3 { margin: 0; font: 700 1rem/1.5 var(--htk-font-head, serif); }
.period > span, small { color: var(--fg-2); font-size: .83rem; line-height: 1.5; }
.cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: stretch; }
article { display: flex; flex-direction: column; align-items: stretch; gap: 8px; padding: 13px; min-width: 0; border: 1px solid var(--rule); border-radius: min(16px, var(--card-radius, 12px)); background: var(--surface); }
article h4 { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0 0 2px; color: var(--fg); font-size: .96rem; line-height: 1.45; }
article h4 i { color: var(--accent-ink, var(--accent)); }
article small { display: block; margin-top: auto; }
ul { margin: 0; padding: 0; list-style: none; }
.distribution { height: 12px; }
.leaders, .slots { display: grid; gap: 4px; }
.leaders li { display: grid; grid-template-columns: 23px minmax(0, 1fr) auto; overflow-wrap: anywhere; gap: 5px; align-items: center; font-size: .9rem; }
.leaders i { display: grid; place-items: center; width: 23px; height: 23px; border-radius: 50%; }
.tag-leaders i { background: var(--fill); color: var(--accent-ink, var(--accent)); }
.leaders strong { font-weight: 600; }
.dayChart { display: grid; grid-template-columns: 21px minmax(0, 1fr); grid-template-rows: 76px auto; align-items: stretch; column-gap: 3px; row-gap: 2px; }
.moodAxis { position: relative; }
.moodAxis i { position: absolute; left: 0; display: grid; width: 21px; height: 21px; place-items: center; border-radius: 50%; transform: translateY(-50%); font-size: 17px; line-height: 1; }
.plot, .weekdays { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-column: 2; }
.plot, .dayColumn { position: relative; }
.plot svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.point, .absent { position: absolute; left: 50%; box-sizing: border-box; }
.point { width: 7px; height: 7px; border: 1px solid var(--fg); transform: translate(-50%, -50%); }
.point.mean, .keyMean { border-radius: 50%; }
.point.raw { width: 6px; height: 6px; transform: translate(-50%, -50%) rotate(45deg); }
.absent, .keyAbsent { width: 6px; height: 2px; background: var(--fg-3); }
.absent { top: 97%; transform: translateX(-50%); }
.weekdays { text-align: center; font-size: .8rem; line-height: 1.5; color: var(--fg-2); }
.plotKey { display: flex; gap: 2px 10px; flex-wrap: wrap; color: var(--fg-2); font-size: .82rem; }
.plotKey > span { display: inline-flex; gap: 5px; align-items: center; }
.keyMean, .keyRaw { box-sizing: border-box; width: 7px; height: 7px; background: var(--accent-ink, var(--accent)); }
.keyRaw { width: 6px; height: 6px; transform: rotate(45deg); }
.slots { grid-template-columns: fit-content(40%) minmax(10px, 1fr) auto; column-gap: 5px; }
.slots li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; gap: 5px; font-size: .85rem; line-height: 1.45; }
.track { display: block; height: 5px; border-radius: 4px; overflow: hidden; background: var(--fill-2); }
.track span { display: block; height: 100%; background: var(--accent-ink, var(--accent)); }
.caption { margin: 0; color: var(--fg-2); font-size: .86rem; line-height: 1.6; }
.empty { margin: 2px 0; color: var(--fg-2); font-size: .88rem; }
@container (max-width: 324px) {
	.cards { grid-template-columns: 1fr; }
}
@container (min-width: 760px) {
	.cards { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
