<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- おみくじ。1 日 1 回、綱を引いて旗を揚げる。引いた旗は暦に残る -->
<template>
<section :class="$style.root" :data-hatask-theme="theme" :data-hatask-mode="mode" :data-omikuji-motion="animations ? 'on' : 'off'" :aria-label="copy.title" data-hatask-omikuji>
	<div :class="$style.layout">
		<div :class="$style.stage">
			<HataskOmikujiFlag ref="flagView" :flag="flag" :raised="flagUp" :tied="shownTied" :ready="ready" :animations="animations" @draw="draw" @raised="raised = true">
				<img v-if="hatakyu" :key="hatakyu" :class="$style.hatakyu" :src="hatakyu" alt="" draggable="false">
				<button v-if="loadFailed" type="button" :class="$style.reload" :aria-label="copy.reload" :title="copy.reload" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
			</HataskOmikujiFlag>
		</div>

		<article v-if="slip && flagUp" :key="shownDay" :class="[$style.card, $style.result]" aria-live="polite" data-omikuji-result>
			<header>
				<p :class="$style.meta"><time :datetime="shownDay">{{ dayLabel }}</time><b>{{ copy._luck[slip.luck] }}</b><span>{{ tx.number({ n: slip.no }) }}</span></p>
				<h2>{{ reading.title }}</h2>
				<p :class="$style.reading">{{ reading.text }}</p>
			</header>
			<dl :class="$style.lines">
				<div v-for="line in lines" :key="line.label"><dt :title="line.label"><i :class="line.icon" aria-hidden="true"></i><span :class="$style.hidden">{{ line.label }}</span></dt><dd>{{ line.text }}</dd></div>
			</dl>
			<div :class="$style.pair">
				<div :class="$style.item" :aria-label="copy.task" role="group">
					<i class="ti ti-checkbox" aria-hidden="true"></i>
					<span>{{ task }}</span>
					<button v-if="isToday && (addTodo || entry?.todo)" type="button" :class="$style.round" :data-done="entry?.todo === true" :disabled="entry?.todo || adding" :aria-label="entry?.todo ? copy.todoAdded : copy.addTodo" :title="entry?.todo ? copy.todoAdded : copy.addTodo" @click="addTask"><i :class="entry?.todo ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i></button>
				</div>
				<div v-if="flower" :class="$style.item" :aria-label="copy.flower" role="group">
					<HataskFlowerImage :class="$style.flower" :flower="flower"/>
					<span>{{ tx.flowerMeaning({ name: localizeFloraName(flower.name), meaning: localizeHanakotoba(flower.hanakotoba) }) }}</span>
				</div>
			</div>
			<div :class="$style.actions" role="group" :aria-label="tx.flag({ luck: copy._luck[slip.luck] })">
				<button v-if="isToday" type="button" :disabled="exporting" :aria-label="copy.write" :title="copy.write" @click="share('post')"><i class="ti ti-pencil" aria-hidden="true"></i></button>
				<button type="button" :disabled="exporting" :aria-label="copy.save" :title="copy.save" @click="share('save')"><i class="ti ti-photo-down" aria-hidden="true"></i></button>
				<button v-if="isToday && slip.luck === 'kyo'" type="button" :aria-pressed="shownTied" :aria-label="shownTied ? copy.untie : copy.tie" :title="shownTied ? copy.untie : copy.tie" @click="toggleTie"><i :class="shownTied ? 'ti ti-flag' : 'ti ti-ribbon-health'" aria-hidden="true"></i></button>
				<button v-if="!isToday" type="button" :aria-label="copy.today" :title="copy.today" @click="picked = null"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>
				<button v-if="unsaved" type="button" :class="$style.unsaved" :disabled="saving" :aria-label="copy.saveAgain" :title="copy.saveAgain" @click="save"><i class="ti ti-cloud-up" aria-hidden="true"></i></button>
			</div>
		</article>

		<section :class="[$style.card, $style.calendar]" :aria-label="copy.calendar">
			<header>
				<h2>{{ monthLabel }}</h2>
				<div>
					<button type="button" :disabled="!hasPrevious" :aria-label="copy.previousMonth" :title="copy.previousMonth" @click="moveMonth(-1)"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
					<button type="button" :disabled="!hasNext" :aria-label="copy.nextMonth" :title="copy.nextMonth" @click="moveMonth(1)"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</div>
			</header>
			<div :class="$style.weekdays" aria-hidden="true"><span v-for="name in weekdays" :key="name">{{ name }}</span></div>
			<div v-for="(week, row) in weeks" :key="row" :class="$style.week">
				<svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 1 Q50 23 100 1"/></svg>
				<div v-for="(cell, column) in week" :key="column" :class="$style.cell" :style="{ '--sag': SAG[column] }">
					<template v-if="cell">
						<button v-if="hungDay(cell.day)" type="button" :class="$style.hung" :data-day="cell.day" :data-rolled="days[cell.day].tied === true" :data-new="cell.day === today && raisedNow" :style="flagStyle(cell.day)" :aria-pressed="shownDay === cell.day" :aria-label="`${dateLabel(cell.day)} ${copy._luck[lucks[cell.day]]}`" :title="copy._luck[lucks[cell.day]]" @click="pick(cell.day)"><span>{{ cell.date }}</span></button>
						<button v-else-if="cell.day === today" type="button" :class="$style.todayMark" :aria-label="copy.today" :title="copy.today" @click="pick(cell.day)">{{ cell.date }}</button>
						<span v-else :class="$style.blank" :data-future="cell.day > today">{{ cell.date }}</span>
					</template>
				</div>
			</div>
			<ul :class="$style.counts"><li v-for="item in counts" :key="item.luck" :data-none="item.count === 0"><i :style="{ background: OMIKUJI_DYE[item.luck].cloth }" aria-hidden="true"></i>{{ copy._luck[item.luck] }}<b>{{ item.count }}</b></li></ul>
		</section>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import HataskFlowerImage from './HataskFlowerImage.vue';
import HataskOmikujiFlag from './HataskOmikujiFlag.vue';
import type { CSSProperties } from 'vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { uploadFile } from '@/utility/drive.js';
import { hatakyuAssetUrl, useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import { localizeFloraName, localizeHanakotoba } from '@/utility/hatask-flora.js';
import { OMIKUJI_DYE, pictureOmikuji } from '@/utility/hatask-omikuji-flag.js';
import { drawOmikuji, OMIKUJI_LUCKS, omikujiDayKey, omikujiFlower, omikujiMonth, omikujiSlip, packOmikujiDays, readOmikujiDays } from '@/utility/hatask-omikuji.js';
import type { OmikujiDay, OmikujiDays, OmikujiLuck } from '@/utility/hatask-omikuji.js';
import { versatileLang } from '@/utility/intl-const.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{
	theme: string;
	mode: 'light' | 'dark';
	animations: boolean;
	weekStart: 'sun' | 'mon';
	/** ToDo を足せないとき（読み込み前・読み取り専用）は null */
	addTodo: ((text: string) => Promise<void>) | null;
}>();

const SCOPE = ['client', 'hatask'], KEY = 'omikuji';
// 暦の旗をつるす紐のたるみ（列ごとの下がり具合。1 が真ん中）
const SAG = [0.27, 0.67, 0.92, 1, 0.92, 0.67, 0.27];
const copy = i18n.ts._hata._hatask._omikuji;
const tx = i18n.tsx._hata._hatask._omikuji;

const days = ref<OmikujiDays>({});
const loaded = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const unsaved = ref(false);
const adding = ref(false);
const exporting = ref(false);
const today = ref(omikujiDayKey(new Date()));
/** 今日の旗が上まで揚がったか。raisedNow は、この画面で揚げた（暦の旗を弾ませる） */
const raised = ref(false);
const raisedNow = ref(false);
const picked = ref<string | null>(null);
const month = ref(firstOf(today.value));
const flagView = shallowRef<InstanceType<typeof HataskOmikujiFlag> | null>(null);

const ready = computed(() => loaded.value && !loadFailed.value);
const shownDay = computed(() => picked.value ?? today.value);
const isToday = computed(() => shownDay.value === today.value);
const entry = computed<OmikujiDay | undefined>(() => days.value[shownDay.value]);
const slip = computed(() => entry.value ? omikujiSlip(entry.value.no) : null);
const flag = computed(() => slip.value ? { key: `${shownDay.value}:${slip.value.no}`, luck: slip.value.luck, no: slip.value.no } : null);
const flagUp = computed(() => flag.value !== null && (!isToday.value || raised.value));
const shownTied = computed(() => entry.value?.tied === true);
const flower = computed(() => slip.value ? omikujiFlower(slip.value.no, shownDay.value) : null);
const reading = computed(() => {
	const key = `${slip.value?.luck}${slip.value?.reading}` as keyof typeof copy._title;
	return { title: copy._title[key], text: copy._text[key] };
});
const task = computed(() => slip.value ? copy._task[`task${slip.value.task}` as keyof typeof copy._task] : '');
const hatakyu = computed(() => slip.value && flagUp.value && useHatakyuBranding() ? hatakyuAssetUrl(slip.value.luck === 'kyo' ? 'heartHug' : slip.value.tone === 'good' ? 'heartHands' : 'waving') : null);
const lines = computed(() => {
	const s = slip.value;
	if (!s) return [];
	return [
		{ icon: 'ti ti-star', label: copy.wish, text: copy._wish[`${s.tone}${s.wish}` as keyof typeof copy._wish] },
		{ icon: 'ti ti-briefcase', label: copy.work, text: copy._work[`${s.tone}${s.work}` as keyof typeof copy._work] },
		{ icon: 'ti ti-user-heart', label: copy.person, text: copy._person[`${s.tone}${s.person}` as keyof typeof copy._person] },
		{ icon: 'ti ti-heartbeat', label: copy.health, text: copy._health[`${s.tone}${s.health}` as keyof typeof copy._health] },
	];
});

// #region 暦
const lucks = computed(() => Object.fromEntries(Object.entries(days.value).map(([day, value]) => [day, omikujiSlip(value.no).luck])) as Record<string, OmikujiLuck>);
const weeks = computed(() => omikujiMonth(month.value.getFullYear(), month.value.getMonth(), props.weekStart));
const weekdays = computed(() => {
	const format = new Intl.DateTimeFormat(versatileLang, { weekday: 'short' });
	// 2024-01-07 は日曜日
	return Array.from({ length: 7 }, (_, index) => format.format(new Date(2024, 0, 7 + index + (props.weekStart === 'mon' ? 1 : 0))));
});
const monthLabel = computed(() => new Intl.DateTimeFormat(versatileLang, { year: 'numeric', month: 'long' }).format(month.value));
const monthPrefix = computed(() => omikujiDayKey(month.value).slice(0, 8));
const hasPrevious = computed(() => Object.keys(days.value).some(day => day < monthPrefix.value));
const hasNext = computed(() => month.value < firstOf(today.value));
const counts = computed(() => OMIKUJI_LUCKS.map(luck => ({ luck, count: Object.keys(days.value).filter(day => day.startsWith(monthPrefix.value) && hungDay(day) && lucks.value[day] === luck).length })));
const dayLabel = computed(() => dateLabel(shownDay.value));

function dateOf(day: string): Date {
	const [year, monthNumber, date] = day.split('-').map(Number);
	return new Date(year, monthNumber - 1, date);
}

function firstOf(day: string): Date {
	const date = dateOf(day);
	return new Date(date.getFullYear(), date.getMonth(), 1);
}

function dateLabel(day: string): string {
	return new Intl.DateTimeFormat(versatileLang, { month: 'long', day: 'numeric', weekday: 'short' }).format(dateOf(day));
}

/** 暦に旗が下がっているか。今日の旗は、揚げ終わるまで暦に出さない */
function hungDay(day: string): boolean {
	return Object.hasOwn(days.value, day) && (day !== today.value || raised.value);
}

function flagStyle(day: string): CSSProperties {
	const dye = OMIKUJI_DYE[lucks.value[day]];
	return { background: dye.cloth, color: dye.ink };
}

function moveMonth(step: -1 | 1): void {
	month.value = new Date(month.value.getFullYear(), month.value.getMonth() + step, 1);
}

function pick(day: string): void {
	raisedNow.value = false;
	picked.value = day === today.value || day === picked.value ? null : day;
}
// #endregion

// #region 保存。書く直前に読み直し、ほかの端末で引いた結果を消さない
const dirty = new Set<string>();

async function fetchDays(): Promise<OmikujiDays> {
	try {
		return readOmikujiDays(await misskeyApi('i/registry/get', { scope: SCOPE, key: KEY }));
	} catch (error) {
		if ((error as { code?: string } | null)?.code === 'NO_SUCH_KEY') return {};
		throw error;
	}
}

async function load(): Promise<void> {
	loadFailed.value = false;
	try {
		days.value = await fetchDays();
		raised.value = Object.hasOwn(days.value, today.value);
		loaded.value = true;
	} catch {
		loadFailed.value = true;
	}
}

async function save(): Promise<void> {
	if (saving.value) return;
	saving.value = true;
	try {
		while (dirty.size > 0) {
			const stored = await fetchDays();
			const writing = [...dirty];
			const next = { ...stored };
			for (const day of writing) {
				const mine = days.value[day];
				// 今日の 1 回は、先に引いた端末の結果を採る
				if (!stored[day] || stored[day].no === mine.no) next[day] = { ...mine };
			}
			dirty.clear();
			try {
				await misskeyApi('i/registry/set', { scope: SCOPE, key: KEY, value: packOmikujiDays(next) });
			} catch (error) {
				for (const day of writing) dirty.add(day);
				throw error;
			}
			// 書いているあいだに変えた日は、手元の値を残して次の回で書く
			for (const day of dirty) if (next[day]?.no === days.value[day].no) next[day] = days.value[day];
			days.value = next;
		}
		unsaved.value = false;
	} catch {
		unsaved.value = true;
	} finally {
		saving.value = false;
	}
}

function change(day: string, value: OmikujiDay): void {
	days.value = { ...days.value, [day]: value };
	dirty.add(day);
	void save();
}
// #endregion

function draw(): void {
	if (!ready.value || entry.value || !isToday.value) return;
	raised.value = false;
	raisedNow.value = true;
	month.value = firstOf(today.value);
	change(today.value, { no: drawOmikuji() });
}

function toggleTie(): void {
	const { tied, ...rest } = days.value[today.value];
	change(today.value, tied ? rest : { ...rest, tied: true });
}

async function addTask(): Promise<void> {
	if (!props.addTodo || adding.value || entry.value?.todo) return;
	const day = today.value;
	adding.value = true;
	try {
		await props.addTodo(task.value);
		if (days.value[day]) change(day, { ...days.value[day], todo: true });
	} catch {
		// 失敗の知らせは、ToDo を書く側が出す
	} finally {
		adding.value = false;
	}
}

async function share(to: 'post' | 'save'): Promise<void> {
	const shared = slip.value, colors = flagView.value?.colors();
	const text = shared ? tx.post({ luck: copy._luck[shared.luck], reading: reading.value.title }) : '';
	if (!shared || !colors || exporting.value) return;
	const name = `omikuji-${shownDay.value}.png`;
	exporting.value = true;
	try {
		const picture = await pictureOmikuji(shared.luck, shared.no, colors).catch(() => null);
		if (!picture) {
			void os.alert({ type: 'error', text: i18n.ts.somethingHappened });
			return;
		}
		if (to === 'save') {
			const url = URL.createObjectURL(picture);
			const link = window.document.createElement('a');
			link.href = url;
			link.download = name;
			link.click();
			window.setTimeout(() => URL.revokeObjectURL(url), 1000);
			return;
		}
		const file = await uploadFile(picture, { name, folderId: prefer.s.uploadFolder }).filePromise;
		if (disposed) return;
		void os.post({ initialText: text, initialFiles: [file], instant: true });
	} catch {
		// アップロードの失敗は uploadFile が知らせる
	} finally {
		exporting.value = false;
	}
}

let timer: number | undefined, disposed = false;

/** 日付が変わったら、また引けるようにする */
function checkDay(): void {
	const now = omikujiDayKey(new Date());
	if (now === today.value) return;
	const followed = month.value.getTime() === firstOf(today.value).getTime();
	today.value = now;
	raised.value = Object.hasOwn(days.value, now);
	raisedNow.value = false;
	picked.value = null;
	if (followed) month.value = firstOf(now);
}

// ほかの端末の結果に替わったときに、揚がった旗のままにする
watch(() => days.value[today.value]?.no, (no, before) => { if (no !== undefined && before !== undefined && no !== before) raised.value = true; });

onMounted(() => {
	void load();
	timer = window.setInterval(checkDay, 30_000);
	window.document.addEventListener('visibilitychange', checkDay);
});
onBeforeUnmount(() => {
	disposed = true;
	window.clearInterval(timer);
	window.document.removeEventListener('visibilitychange', checkDay);
});
</script>

<style lang="scss" module>
.root {
	container: omikuji / inline-size;
	min-width: 0;
	color: var(--fg);
	font-family: var(--htk-font-body);
	word-break: auto-phrase;
	line-break: strict;

	button { font: inherit; color: inherit; cursor: pointer; }
	button:disabled { cursor: default; }
	button:focus-visible { outline: 2px solid var(--accent-ink, var(--accent)); outline-offset: 2px; }
}

.layout { display: grid; gap: 16px; }
.stage { position: relative; }

.hatakyu {
	position: absolute;
	right: 3%;
	bottom: 8.5%;
	width: 25%;
	pointer-events: none;
	animation: appear .52s ease-out both;
}

.reload {
	position: absolute;
	inset: 0;
	width: 56px;
	height: 56px;
	margin: auto;
	border: 1px solid var(--rule);
	border-radius: 50%;
	background: var(--bg);
	font-size: 24px;
}

.card {
	min-width: 0;
	padding: 18px;
	border: 1px solid var(--rule);
	border-radius: var(--card-radius, 22px);
	background: var(--surface);
}

.result {
	display: grid;
	gap: 16px;

	> * { animation: rise .5s cubic-bezier(.2, .8, .2, 1) both; }
	> :nth-child(2) { animation-delay: .1s; }
	> :nth-child(3) { animation-delay: .2s; }
	> :nth-child(4) { animation-delay: .3s; }

	h2 { margin: 6px 0 8px; font: 800 1.6rem/1.45 'Shippori Mincho B1', serif; text-wrap: balance; }
}

.meta { display: flex; flex-wrap: wrap; gap: 2px 12px; margin: 0; color: var(--fg-3); font-size: .82rem; b { color: var(--accent-ink, var(--accent)); } }
.reading { margin: 0; color: var(--fg-2); line-height: 1.8; text-wrap: pretty; }

.lines {
	display: grid;
	margin: 0;
	border-top: 1px solid var(--rule);

	> div { display: flex; align-items: center; gap: 12px; padding: 9px 2px; border-bottom: 1px solid var(--rule); }
	dt { flex: none; color: var(--accent-ink, var(--accent)); font-size: 20px; line-height: 1; }
	dd { margin: 0; min-width: 0; font-size: .9rem; }
}

.pair { display: grid; gap: 10px; }

.item {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 64px;
	padding: 10px 14px;
	border-radius: 16px;
	background: var(--fill);
	font-size: .88rem;

	> i { flex: none; width: 30px; color: var(--accent-ink, var(--accent)); font-size: 22px; text-align: center; }
	> span { flex: 1; min-width: 0; }
}

.flower { flex: none; width: 44px; height: 44px; }

.root .round {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 1.5px solid var(--rule);
	border-radius: 50%;
	background: none;
	font-size: 19px;

	&[data-done='true'] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
}

.actions {
	justify-self: start;
	display: flex;
	overflow: hidden;
	border: 1.5px solid var(--rule);
	border-radius: 999px;

	button { display: grid; place-items: center; width: 54px; height: 44px; padding: 0; border: 0; background: none; font-size: 20px; }
	button + button { border-left: 1px solid var(--rule); }
	button:hover:not(:disabled) { background: var(--fill-2); }
	button:focus-visible { outline-offset: -3px; }
	button:disabled { opacity: .45; }
}

.actions .unsaved { color: var(--accent-ink, var(--accent)); }

.calendar {
	> header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
	h2 { margin: 0; font-size: 1rem; font-weight: 700; }
	header button { width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--fg-3); font-size: 19px; }
	header button:disabled { opacity: .3; }
}

.weekdays { display: grid; grid-template-columns: repeat(7, 1fr); margin-bottom: 4px; color: var(--fg-3); font-size: .7rem; text-align: center; }

.week {
	position: relative;
	display: grid;
	grid-template-columns: repeat(7, 1fr);
	height: 62px;

	> svg { position: absolute; inset: 0 0 auto; width: 100%; height: 14px; overflow: visible; }
	path { fill: none; stroke: var(--rule); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
}

.cell { position: relative; display: flex; justify-content: center; align-items: flex-start; padding-top: calc(1px + 11px * var(--sag)); font-size: .84rem; font-variant-numeric: tabular-nums; }

.root .hung {
	width: 32px;
	height: 44px;
	padding: 0 0 8px;
	border: 0;
	clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
	font-weight: 700;
	transform-origin: 50% 0;
	transition: transform .2s;

	&:hover { transform: scaleY(1.12); }
	&[aria-pressed='true'] { transform: scale(1.18); }
	// 結んだ旗は、巻いて短くつるす
	&[data-rolled='true'] { height: 24px; padding: 0; border-radius: 3px 3px 9px 9px; clip-path: none; }
	&[data-new='true'] { animation: unfurl .7s .5s cubic-bezier(.3, 1.5, .5, 1) both; }
	// 布の形に切り抜いているので、外側の枠ではなく数字に印を付ける
	&:focus-visible { outline: none; span { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 3px; } }
}

.root .todayMark { width: 32px; height: 32px; margin-top: 3px; padding: 0; border: 2px solid var(--accent); border-radius: 50%; background: none; font-weight: 700; }
.blank { padding-top: 8px; color: var(--fg-3); &[data-future='true'] { opacity: .5; } }

.counts {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 14px;
	margin: 10px 0 0;
	padding: 0;
	color: var(--fg-2);
	font-size: .76rem;
	list-style: none;

	li { display: flex; align-items: center; gap: 5px; }
	li[data-none='true'] { opacity: .5; }
	i { width: 10px; height: 14px; clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 76%, 0 100%); }
	b { font-variant-numeric: tabular-nums; }
}

.hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

@container omikuji (min-width: 760px) {
	.layout { grid-template-columns: minmax(0, 46fr) minmax(0, 54fr); grid-template-rows: auto 1fr; gap: 16px 20px; align-items: start; }
	.stage { position: sticky; top: 0; grid-row: 1 / span 2; }
	.result, .calendar { grid-column: 2; }
	.card { padding: 24px; }
	.result h2 { font-size: 1.9rem; }
	.lines { grid-template-columns: 1fr 1fr; column-gap: 28px; }
	.pair { grid-template-columns: 1fr 1fr; }
}

@keyframes rise { from { opacity: 0; transform: translateY(8px); } }
@keyframes appear { from { opacity: 0; transform: translateY(40%); } 70% { opacity: 1; transform: translateY(-4%); } }
@keyframes unfurl { from { transform: scaleY(0); } }

.root[data-omikuji-motion='off'] :is(.hatakyu, .result > *, .hung) { animation: none; transition: none; }

@media (prefers-reduced-motion: reduce) {
	.hatakyu, .result > *, .root .hung { animation: none; transition: none; }
}
</style>
