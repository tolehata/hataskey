<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8b): Hatady の PC のホーム（キャンバス HatadyPC の isHome）。
左の列＝記録状況（1段に2枚・入りきらないときは「あと◯件」で伸ばす）→ やれること（6つ）＋軌跡（記録・本・目標）→ やったこと。右の列＝タイムライン（slot）。
寸法・色・動きはボードの値をそのまま写した。共通の動き（hfl-rise・hfl-can など）は HataFeed の hatafeed-look.css を使い回す。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.home" :data-layout="layout">
	<div :class="$style.left">
		<p v-if="error" role="alert" :class="$style.error">{{ error }}<button type="button" class="hfl-press" :disabled="loading" @click="load">{{ homeCopy.reload }}</button></p>
		<section class="hfl-rise" data-kyu-card="after" data-kyu-static :class="[$style.card,$style.todoCard]" :aria-labelledby="`${uid}-todo`" data-part="todo">
			<div :class="$style.headRow">
				<h2 :id="`${uid}-todo`" :class="$style.h2" data-kyu-heading><span :class="$style.h2Icon" data-kyu-mark><HatadyIcon name="calendar" :size="18" :stroke="2"/></span>{{ homeCopy.progress }}<span :class="$style.circ" data-kyu-count>{{ todos.length }}</span></h2>
				<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、記録状況に Hatady を使っているハタキュ、軌跡に音楽を聴くハタキュを貼る（data-kyu-* は hata-kyu-look.scss の印） -->
				<HataKyuArt name="usingHatady" spot="sticker" :size="mobile ? '62px' : '74px'" top="2px" :right="mobile ? '10px' : '16px'"/>
				<button v-if="todoMore" type="button" class="hfl-press" :class="$style.ghostButton" :aria-expanded="todoOpen" :aria-controls="`${uid}-todo-list`" @click="todoOpen = !todoOpen">{{ todoOpen ? homeCopy.collapse : homeCopyX.more({ p: todos.length - TODO_PER }) }}<svg :class="$style.chevron" :data-open="todoOpen" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
			</div>
			<div :id="`${uid}-todo-list`" :class="$style.todoWrap" :style="{ maxHeight: `${todoMaxHeight}px` }">
				<div v-for="(item, index) in todos" :key="item.key" :class="$style.todo" :data-hidden="!todoOpen && index >= TODO_PER">
					<span :class="$style.todoIcon"><HatadyIcon :name="item.icon" :size="22"/></span>
					<span :class="$style.todoText"><b class="hfl-ell">{{ item.title }}</b><span class="hfl-ell">{{ item.sub }}</span></span>
					<button type="button" class="hfl-press" :class="$style.todoAction" :aria-label="mobile ? `${item.title}：${item.action}` : undefined" :tabindex="!todoOpen && index >= TODO_PER ? -1 : undefined" @click="runTodo(item, $event)"><HatadyIcon name="plus" :size="15" :stroke="2.2"/>{{ mobile ? hatadyLookShortAction(item.action) : item.action }}</button>
				</div>
			</div>
		</section>

		<div :class="$style.mid">
			<div :class="$style.midLeft">
				<section class="hfl-rise" data-kyu-card="after" data-kyu-static :class="[$style.card,$style.canCard]" style="animation-delay: .06s" :aria-labelledby="`${uid}-can`" data-part="can">
					<h2 :id="`${uid}-can`" :class="$style.h2" data-kyu-heading><span :class="$style.h2Icon" data-kyu-mark><HatadyIcon name="sparkles" :size="18" :stroke="2"/></span>{{ homeCopy.whatCanDo }}</h2>
					<div :class="$style.canGrid">
						<button v-for="item in canItems" :key="item.id" type="button" class="hfl-press hfl-card hfl-can" :class="$style.can" @click="runCan(item.id, $event)">
							<span class="hfl-can-glow" :class="$style.canGlow" aria-hidden="true"></span>
							<span class="hfl-can-bg" :class="$style.canBg" aria-hidden="true"><HataKyuArt :name="hataKyuTileArt(item.en) ?? 'searching'" :when="hataKyuTileArt(item.en) != null" spot="tile" :size="mobile ? '84px' : '88px'"><span class="hfl-can-float"><HatadyIcon :name="item.icon" :size="150" :stroke="1.1"/></span></HataKyuArt></span>
							<span lang="en" :class="$style.canEn">{{ item.en }}</span>
							<span :class="$style.canLabel"><b>{{ item.label }}</b><span class="hfl-can-go" :class="$style.canGo" aria-hidden="true"><HatadyIcon name="arrow" :size="15" :stroke="2.4"/></span></span>
						</button>
					</div>
				</section>
				<section class="hfl-rise" data-kyu-card="after" data-kyu-static :class="[$style.card,$style.canCard]" style="animation-delay: .08s" :aria-labelledby="`${uid}-trail`" data-part="trail">
					<h2 :id="`${uid}-trail`" :class="$style.h2" data-kyu-heading><span :class="$style.h2Icon" data-kyu-mark><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4zM11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5"/></svg></span>{{ homeCopy.trail }}</h2>
					<HataKyuArt name="listeningMusic" spot="sticker" :size="mobile ? '56px' : '64px'" top="4px" :right="mobile ? '12px' : '14px'"/>
					<div :class="$style.trailList">
						<div v-for="row in trail" :key="row.label" :class="$style.trailRow">
							<div :class="$style.trailHead">
								<span :class="$style.trailLabel"><HatadyIcon :name="row.icon" :size="18" :stroke="2"/>{{ row.label }}</span>
								<dl :class="$style.trailStats">
									<div v-for="stat in row.stats" :key="stat.label"><dt class="hfl-ell">{{ stat.label }}</dt><dd><b>{{ stat.n }}</b><span>{{ stat.unit }}</span></dd></div>
								</dl>
							</div>
							<span role="img" :aria-label="row.barLabel" :class="$style.bar"><span v-for="(segment, index) in row.segments" :key="index" :data-tone="segment.tone" :style="{ width: `${segment.width}%` }"></span></span>
						</div>
						<div :class="[$style.trailRow, $style.goals]">
							<div :class="$style.goalHead">
								<h3><HatadyIcon name="target" :size="18" :stroke="2"/>{{ homeCopy.goals }}</h3>
								<button type="button" class="hfl-press" :class="$style.goalAdd" @click="emit('addGoal')"><HatadyIcon name="plus" :size="14" :stroke="2.2"/>{{ homeCopy.addGoal }}</button>
							</div>
							<!-- 旗鯖fork(2026-11-26 利用者の指示): たとえばの文言（「統計を10時間」「今月は本を2冊」）は出さない -->
							<p v-if="!goals.length" :class="$style.goalEmpty">{{ homeCopy.noGoalsYet }}</p>
							<div v-for="goal in goals" :key="goal.id" :class="$style.goal">
								<div :class="$style.goalRow"><span :class="$style.term" :data-term="goal.termType">{{ goal.termType === 'long' ? homeCopy.longTerm : homeCopy.shortTerm }}</span><b class="hfl-ell">{{ goal.title }}</b><span :class="$style.due" :data-achieved="goal.achieved">{{ goal.due }}</span></div>
								<div :class="$style.goalRow"><span role="img" :aria-label="goal.aria" :class="$style.goalBar"><span :data-achieved="goal.achieved" :style="{ width: `${goal.percent}%` }"></span></span><span :class="$style.goalProgress">{{ goal.progressText }}</span></div>
							</div>
						</div>
						<!-- 旗鯖fork(2026-11-28 利用者の指示): 記録の草。PC は軌跡の残りの高さを埋め（マスの大きさを空きに合わせる）、スマホは幅に合わせる -->
						<div :class="[$style.trailRow, $style.grassRow]" data-grass>
							<div :class="$style.goalHead">
								<h3><HatadyIcon name="flame" :size="18" :stroke="2"/>{{ homeCopy.recordGrass }}</h3>
								<span :class="$style.grassLegend" aria-hidden="true">{{ homeCopy.less }}<svg v-for="level in 5" :key="level" width="10" height="10" viewBox="0 0 10 10"><rect width="10" height="10" rx="2" :data-level="level - 1"/></svg>{{ homeCopy.more2 }}</span>
							</div>
							<div ref="grassBox" :class="$style.grassBox" :style="mobile ? { height: `${grassSize.height}px` } : undefined">
								<svg role="img" :aria-label="grass.label" :class="$style.grassSvg" :width="grassSize.width" :height="grassSize.height" :viewBox="`0 0 ${grassSize.width} ${grassSize.height}`">
									<text v-for="(label, row) in GRASS_DAYS" :key="`d${row}`" :x="0" :y="GRASS_MONTH_H + (row * 2 + 1) * (grassFit.cell + GRASS_GAP) + grassFit.cell / 2" dominant-baseline="central">{{ label }}</text>
									<g v-for="(week, column) in grass.weeks" :key="column" :transform="`translate(${GRASS_LABEL_W + column * (grassFit.cell + GRASS_GAP)} 0)`">
										<text v-if="week.month" :x="0" :y="GRASS_MONTH_H / 2" dominant-baseline="central">{{ week.month }}</text>
										<template v-for="(cell, row) in week.cells" :key="row">
											<rect v-if="cell" :y="GRASS_MONTH_H + row * (grassFit.cell + GRASS_GAP)" :width="grassFit.cell" :height="grassFit.cell" rx="2" :data-level="cell.level"><title>{{ cell.label }}</title></rect>
										</template>
									</g>
								</svg>
							</div>
						</div>
					</div>
				</section>
			</div>

			<section class="hfl-rise" data-kyu-card="after" data-kyu-static :class="[$style.card,$style.doneCard]" style="animation-delay: .1s" :aria-labelledby="`${uid}-done`" data-part="done">
				<div :class="$style.headRow">
					<h2 :id="`${uid}-done`" :class="$style.h2" data-kyu-heading><span :class="$style.h2Icon" data-kyu-mark><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8v4l2 2M3.05 11a9 9 0 1 1 .5 4M3 16v-5h5"/></svg></span>{{ homeCopy.whatYouveDone }}</h2>
					<button type="button" class="hfl-press" :class="$style.ghostButton" :aria-label="homeCopy.seeAllRecords" @click="emit('openMine')">{{ mobile ? homeCopy.seeAll : homeCopy.all }}<HatadyIcon name="chevronRight" :size="14" :stroke="2"/></button>
				</div>
				<div v-if="loaded && !error && !done.length" role="status" :class="$style.empty"><HataKyuArt name="dogRunning" spot="empty" :size="mobile ? '96px' : '116px'"><HatadyIcon name="ghost" :size="46" :stroke="1.5"/></HataKyuArt><span lang="en" :class="$style.emptyEn">Nothing here yet</span><span>{{ homeCopy.noActivityYet }}<br>{{ homeCopy.letsRecordFirstActivity }}</span></div>
				<div :class="$style.doneList">
					<button v-for="row in done" :key="row.id" type="button" class="hfl-press hfl-row" :class="$style.doneRow" @click="openDone(row.id)">
						<span :class="$style.pill"><HatadyIcon :name="row.kind.icon" :size="13" :stroke="2.2"/>{{ row.kind.label }}</span>
						<span :class="$style.doneText"><span class="hfl-ell">{{ row.title }}</span><span class="hfl-ell">{{ row.meta }}</span></span>
						<HatadyIcon v-if="mobile" :class="$style.doneChevron" name="chevronRight" :size="16" :stroke="2"/><span v-else :class="$style.doneCounts"><span><span role="img" :aria-label="homeCopy.replies" :class="$style.countIcon"><HatadyIcon name="message" :size="14" :stroke="2"/></span>{{ row.comments }}</span><span><span role="img" :aria-label="homeCopy.reactions" :class="$style.countIcon"><HatadyIcon name="heart" :size="14" :stroke="2"/></span>{{ row.reactions }}</span></span>
					</button>
				</div>
				<!-- 旗鯖fork(2026-11-26 利用者の指示): HataFeed のイシューと同じ ◁ 番号 ▷ のページ送り -->
				<div v-if="donePage > 0 || doneHasNext" :class="$style.pager">
					<button type="button" class="hfl-press" :class="$style.pageButton" :aria-label="homeCopy.previousPage" :disabled="doneLoading || donePage === 0" @click="showDonePage(donePage - 1)"><HatadyIcon name="chevronLeft" :size="16" :stroke="2"/></button>
					<span :class="$style.pageNo" aria-live="polite">{{ donePage + 1 }}</span>
					<button type="button" class="hfl-press" :class="$style.pageButton" :aria-label="homeCopy.nextPage" :disabled="doneLoading || !doneHasNext" @click="showDonePage(donePage + 1)"><HatadyIcon name="chevronRight" :size="16" :stroke="2"/></button>
				</div>
			</section>
		</div>
	</div>
	<slot name="timeline"/>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { hataKyuTileArt } from '@/utility/hata-kyu-look.js';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HatadyActivity, HatadyMediaWork } from '@/utility/hatady-media.js';
import { normalizeMediaWorks, requireHatadyActivityPage } from '@/utility/hatady-media.js';
import { collectWorkPages } from '@/utility/hatady-home.js';
import { forgetHatadyHome, hatadyWriteCount, recallHatadyHome, rememberHatadyHome } from '@/utility/hatady-home-cache.js';
import { HATADY_LOOK_GRASS_WEEKS, hatadyDoneRow, hatadyLookBookTrail, hatadyLookGrass, hatadyLookRecordTrail, hatadyLookShortAction, hatadyLookTodos } from '@/utility/hatady-look.js';
import type { HatadyLookBook, HatadyLookTodo } from '@/utility/hatady-look.js';
import { hatadyTzOffset } from '@/utility/hatady-prefs.js';
import { hatadyDuration } from '@/utility/hatady-ui.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import '@/components/hatafeed/hatafeed-look.css';
const homeCopy = i18n.ts._hata._hatady._lookHome;
const homeCopyX = i18n.tsx._hata._hatady._lookHome;

type Goal = { id: string; title: string; termType: 'short' | 'long'; targetDate: string | null; metricType: 'minutes' | 'logs' | 'books' | null; done: boolean; progress: { current: number; target: number | null; percent: number | null } };
type Stats = { streakDays?: number; recordedToday?: boolean; totalSeconds?: number; totalLogs?: number; totalBooks?: number; daily?: { date: string; count: number }[]; activityKinds?: { kind: string; count: number }[]; heatmap?: { date: string; count: number }[] };
export type HatadyLookCanAction = 'record' | 'collection' | 'task' | 'goal' | 'stats' | 'search';
/** 旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本。渡すと API を読まず、これを出す（やったことは1ページだけ） */
export type HatadyLookHomePreview = { stats: Stats; books: HatadyLookBook[]; works: HatadyMediaWork[]; goals: Goal[]; activities: HatadyActivity[] };

// 旗鯖fork(2026-11-27 段階8g): layout="mobile" はスマホの「記録」タブ（キャンバス HatadyMobile の isRecord）。並びは 記録状況 → やれること → やったこと → 軌跡（目標つき）
const props = withDefaults(defineProps<{ active: boolean; revision: number; layout?: 'desktop' | 'mobile'; preview?: HatadyLookHomePreview | null }>(), { layout: 'desktop', preview: null });
const emit = defineEmits<{
	record: [];
	recordBook: [bookId: string];
	recordWork: [work: HatadyMediaWork];
	recordMedia: [work: HatadyMediaWork];
	addCollection: [event: MouseEvent];
	addTask: [];
	addGoal: [];
	stats: [];
	search: [];
	activity: [activity: HatadyActivity];
	openMine: [];
	ready: [];
}>();

const uid = useId();
/** 記録状況は1段に2枚（ボードの per） */
const TODO_PER = 2;
/** やれること（ボードの HD_CAN）。スマホは上の4つ */
const CAN_DO: readonly { id: HatadyLookCanAction; en: string; label: string; icon: HatadyIconName }[] = [
	{ id: 'record', en: 'RECORD', label: homeCopy.recordActivity, icon: 'pencil' },
	{ id: 'collection', en: 'COLLECTION', label: homeCopy.addBookTitle, icon: 'bookPlus' },
	{ id: 'task', en: 'TASK', label: homeCopy.registerTask, icon: 'work' },
	{ id: 'goal', en: 'GOAL', label: homeCopy.setGoal, icon: 'target' },
	{ id: 'stats', en: 'STATS', label: homeCopy.seeStats, icon: 'chart' },
	{ id: 'search', en: 'SEARCH', label: homeCopy.findRecords, icon: 'search' },
];

const mobile = computed(() => props.layout === 'mobile');
/** スマホは上の4つ（統計・記録をさがすは、ほかの入口がある） */
const canItems = computed(() => mobile.value ? CAN_DO.slice(0, 4) : CAN_DO);

const stats = ref<Stats | null>(null);
const books = ref<HatadyLookBook[]>([]);
const works = ref<HatadyMediaWork[]>([]);
const goalRows = ref<Goal[]>([]);
const recent = ref<HatadyActivity[]>([]);
const loaded = ref(false);
const loading = ref(false);
/** 読み込みに失敗したとき（前に読めた中身はそのまま残す） */
const error = ref('');
const todoOpen = ref(false);
const now = ref(new Date());
let generation = 0;

const fresh = computed(() => loaded.value && !(stats.value?.totalLogs) && !books.value.length && !works.value.length);
const todos = computed<HatadyLookTodo[]>(() => loaded.value && !error.value ? hatadyLookTodos({ fresh: fresh.value, recordedToday: stats.value?.recordedToday === true, streakDays: stats.value?.streakDays ?? 0, books: books.value, works: works.value }, now.value) : []);
const todoMore = computed(() => todos.value.length > TODO_PER);
const todoRows = computed(() => Math.max(1, Math.ceil(todos.value.length / TODO_PER)));
/** 記録状況の高さ。PC は1段に2枚（76px・間 10px）で閉じると1段、スマホは1段に1枚（64px・間 8px）で閉じると2枚 */
const todoMaxHeight = computed(() => {
	if (!mobile.value) return todoOpen.value ? todoRows.value * 76 + (todoRows.value - 1) * 10 : 76;
	const shown = Math.max(1, todoOpen.value ? todos.value.length : Math.min(TODO_PER, todos.value.length));
	return shown * 64 + (shown - 1) * 8;
});
watch(todoMore, more => { if (!more) todoOpen.value = false; });

const trail = computed(() => [
	{ label: homeCopy.records, icon: 'pencil' as const, ...hatadyLookRecordTrail(stats.value, now.value) },
	{ label: homeCopy.books, icon: 'study' as const, ...hatadyLookBookTrail(books.value) },
]);

// 旗鯖fork(2026-11-28 利用者の指示): 軌跡の「記録の草」。PC は軌跡が窓や隣の列に合わせて伸びたぶんの空きを、マスを大きくして埋める（横は幅に入るだけ週を並べる）
const GRASS_DAYS = [homeCopy.mon, homeCopy.wed, homeCopy.fri] as const;
/** 左の曜日の幅・上の月の名前の高さ・マスの間（px） */
const GRASS_LABEL_W = 18;
const GRASS_MONTH_H = 14;
const GRASS_GAP = 3;
/** マスの大きさ。PC は残りの高さで 9〜20px、スマホは 12px */
const GRASS_CELL_MIN = 9;
const GRASS_CELL_MAX = 20;
const GRASS_CELL_MOBILE = 12;
const grassBox = ref<HTMLElement | null>(null);
/** 測る前（と jsdom）は20週・11px */
const grassFit = ref({ weeks: 20, cell: 11 });
const grass = computed(() => hatadyLookGrass(stats.value, grassFit.value.weeks, now.value));
const grassSize = computed(() => ({
	width: GRASS_LABEL_W + grass.value.weeks.length * (grassFit.value.cell + GRASS_GAP) - GRASS_GAP,
	height: GRASS_MONTH_H + 7 * (grassFit.value.cell + GRASS_GAP) - GRASS_GAP,
}));

/** マスの大きさは PC は残りの高さ（7段が入るいちばん大きいマス）、スマホは決まった大きさ。週は幅に入るだけ（最大1年）新しい週から並べる */
function fitGrass(): void {
	const box = grassBox.value;
	if (!box) return;
	const width = box.clientWidth;
	if (width <= 0) return;
	const byHeight = (box.clientHeight - GRASS_MONTH_H + GRASS_GAP) / 7 - GRASS_GAP;
	const cell = mobile.value ? GRASS_CELL_MOBILE : Math.floor(Math.max(GRASS_CELL_MIN, Math.min(GRASS_CELL_MAX, byHeight)));
	const weeks = Math.max(1, Math.min(HATADY_LOOK_GRASS_WEEKS, Math.floor((width - GRASS_LABEL_W + GRASS_GAP) / (cell + GRASS_GAP))));
	if (cell !== grassFit.value.cell || weeks !== grassFit.value.weeks) grassFit.value = { weeks, cell };
}

let grassObserver: ResizeObserver | null = null;
onMounted(() => {
	if (typeof ResizeObserver === 'undefined' || !grassBox.value) return;
	grassObserver = new ResizeObserver(() => fitGrass());
	grassObserver.observe(grassBox.value);
});
onBeforeUnmount(() => { grassObserver?.disconnect(); grassObserver = null; });
watch(mobile, () => fitGrass(), { flush: 'post' });

const goalCopy = i18n.ts._hata._hatady._goals;

function daysLeft(iso: string): number {
	const target = new Date(iso);
	target.setHours(23, 59, 59, 999);
	const today = new Date(now.value);
	today.setHours(0, 0, 0, 0);
	return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function metricText(metric: Goal['metricType'], value: number): string {
	if (metric === 'minutes') return hatadyDuration(Math.round(value * 60));
	if (metric === 'logs') return i18n.tsx._hata._hatady._goals.logCount({ count: String(value) });
	if (metric === 'books') return i18n.tsx._hata._hatady._goals.bookCount({ count: String(value) });
	return String(value);
}

/** 目標（今の Hatady の目標と同じ項目：短期／長期・指標・目標値・期限）。進み具合の帯、あと◯日・期限なし・達成 */
const goals = computed(() => goalRows.value.map(goal => {
	const achieved = goal.done;
	const measured = goal.metricType != null && goal.progress.target != null;
	const percent = achieved ? 100 : measured ? Math.max(0, Math.min(100, goal.progress.percent ?? 0)) : 0;
	const progressText = achieved ? homeCopy.achieved : measured ? `${metricText(goal.metricType, goal.progress.current)} / ${metricText(goal.metricType, goal.progress.target!)}` : homeCopy.notYetAchieved;
	let due = homeCopy.noDueDate;
	if (achieved) due = homeCopy.achieved;
	else if (goal.targetDate) {
		const left = daysLeft(goal.targetDate);
		due = left < 0 ? i18n.tsx._hata._hatady._goals.overdue({ days: String(-left) }) : left === 0 ? goalCopy.dueToday : homeCopyX.daysLeft({ left });
	}
	return { id: goal.id, title: goal.title, termType: goal.termType, achieved, percent, progressText, due, aria: homeCopyX.goalAria({ title: goal.title, status: achieved ? homeCopy.achieved : measured ? homeCopyX.progressPercent({ progress: progressText, percent }) : progressText }) };
}));

const done = computed(() => recent.value.map(activity => hatadyDoneRow(activity, now.value)));

function runTodo(item: HatadyLookTodo, event: MouseEvent): void {
	switch (item.type) {
		case 'today': case 'first': emit('record'); return;
		case 'add': emit('addCollection', event); return;
		case 'book': emit('recordBook', item.bookId); return;
		case 'work': emit('recordWork', item.work); return;
		case 'media': emit('recordMedia', item.work); return;
	}
}

function runCan(id: HatadyLookCanAction, event: MouseEvent): void {
	if (id === 'record') emit('record');
	else if (id === 'collection') emit('addCollection', event);
	else if (id === 'task') emit('addTask');
	else if (id === 'goal') emit('addGoal');
	else if (id === 'stats') emit('stats');
	else emit('search');
}

/** やったことの1ページの件数（2026-11-26 利用者の指示：HataFeed のイシューと同じ ◁▷ のページ送り） */
const DONE_PAGE = 8;
const donePage = ref(0);
/** そのページを読むときの続きの印（0ページ目は無し）。分かっているページの分だけ持つ */
const doneCursors = ref<(string | null)[]>([null]);
const doneHasNext = ref(false);
const doneLoading = ref(false);
let doneGeneration = 0;

function doneParams(cursor: string | null) {
	return { scope: 'mine', limit: DONE_PAGE, ...(cursor ? { cursor } : {}) };
}

function applyDonePage(index: number, page: { items: HatadyActivity[]; nextCursor: string | null; hasMore: boolean }): void {
	recent.value = page.items;
	donePage.value = index;
	doneHasNext.value = page.hasMore && !!page.nextCursor;
	doneCursors.value = [...doneCursors.value.slice(0, index + 1), ...(doneHasNext.value ? [page.nextCursor] : [])];
}

async function showDonePage(index: number): Promise<void> {
	const cursor = doneCursors.value[index];
	if (index < 0 || cursor === undefined || doneLoading.value) return;
	const request = ++doneGeneration;
	doneLoading.value = true;
	try {
		const page = requireHatadyActivityPage(await misskeyApi('hata/hatady/activities' as never, doneParams(cursor) as never));
		if (request === doneGeneration) applyDonePage(index, page);
	} catch {
		if (request === doneGeneration) error.value = i18n.ts._hata._hatady._homeDashboard.loadFailed;
	} finally {
		if (request === doneGeneration) doneLoading.value = false;
	}
}

function openDone(id: string): void {
	const activity = recent.value.find(row => row.id === id);
	if (activity) emit('activity', activity);
}

function applyPreview(preview: HatadyLookHomePreview): void {
	stats.value = preview.stats;
	books.value = preview.books;
	works.value = preview.works;
	goalRows.value = preview.goals;
	doneCursors.value = [null];
	applyDonePage(0, { items: preview.activities.slice(0, DONE_PAGE), nextCursor: null, hasMore: false });
	now.value = new Date();
	error.value = '';
	loading.value = false;
	loaded.value = true;
}

type HomeData = { stats: Stats; books: HatadyLookBook[]; works: HatadyMediaWork[]; goals: Goal[]; done: ReturnType<typeof requireHatadyActivityPage> };

/** いま出している内容。覚えた内容が別の画面で読み直した物かを見分ける */
let shown: HomeData | null = null;

function applyHome(data: HomeData): void {
	shown = data;
	stats.value = data.stats;
	books.value = data.books;
	works.value = data.works;
	goalRows.value = data.goals;
	doneCursors.value = [null];
	applyDonePage(0, data.done);
	now.value = new Date();
	error.value = '';
	loaded.value = true;
}

/** ホームを開いた・戻ったとき。少し前に読んだ内容（別の画面で読んだ物も）があれば先に出し、古いときだけ読み直す */
function resume(): void {
	const known = $i && !props.preview ? recallHatadyHome<HomeData>($i.id, props.revision) : null;
	if (known && known.data !== shown) {
		// 前に始めた読み込みが後から届いても、上書きさせない
		generation++;
		doneGeneration++;
		loading.value = false;
		doneLoading.value = false;
		applyHome(known.data);
	}
	if (known?.fresh) now.value = new Date();
	else void load();
}

async function load(): Promise<void> {
	if (props.preview) { applyPreview(props.preview); return; }
	const revision = props.revision, writes = hatadyWriteCount();
	forgetHatadyHome();
	const request = ++generation;
	doneGeneration++;
	doneLoading.value = false;
	loading.value = true;
	try {
		const [statsValue, bookRows, workRows, goalList, page] = await Promise.all([
			misskeyApi('hata/hatady/stats' as never, { tzOffset: hatadyTzOffset() } as never) as Promise<Stats>,
			collectWorkPages<HatadyLookBook>(async untilId => await misskeyApi('hata/hatady/books' as never, { scope: 'mine', limit: 100, ...(untilId ? { untilId } : {}) } as never) as HatadyLookBook[]),
			collectWorkPages<HatadyMediaWork>(async untilId => normalizeMediaWorks(await misskeyApi('hata/hatady/media/works/list' as never, { scope: 'mine', limit: 100, ...(untilId ? { untilId } : {}) } as never))),
			misskeyApi('hata/hatady/goals' as never, {} as never) as Promise<Goal[]>,
			misskeyApi('hata/hatady/activities' as never, doneParams(null) as never),
		]);
		if (request !== generation) return;
		const data: HomeData = { stats: statsValue, books: bookRows, works: workRows, goals: Array.isArray(goalList) ? goalList : [], done: requireHatadyActivityPage(page) };
		applyHome(data);
		if ($i) rememberHatadyHome($i.id, revision, writes, data);
	} catch {
		if (request !== generation) return;
		error.value = i18n.ts._hata._hatady._homeDashboard.loadFailed;
		loaded.value = true;
	} finally {
		if (request === generation) loading.value = false;
	}
}

watch(loaded, value => { if (value) emit('ready'); }, { flush: 'post' });
watch(() => props.revision, () => { void load(); });
watch(() => props.active, active => { if (active && loaded.value) resume(); });
onMounted(resume);
defineExpose({ reload: load });
</script>

<style module>
/* 旗鯖fork(2026-11-26 利用者の指示): 右の列（タイムライン）の下の端を、左の2列（やれること・軌跡／やったこと）の下の端にそろえる。
   ホームはひとつにスクロールし（本文の入れ物）、右の列は行の高さに合わせて中だけスクロールする。左が画面より短いときは軌跡とやったことが伸びて下まで埋める */
.home { flex: 1 0 auto; display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 14px; }
.error { flex: none; margin: 0; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 14px 18px; border: 1px dashed var(--hl-line2); border-radius: 18px; background: var(--hl-panel); color: var(--hl-muted); font-size: 13px; }
.error > button { flex: none; height: 36px; padding: 0 14px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }
.error > button:disabled { opacity: .6; cursor: default; }
.error > button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.left { min-width: 0; display: flex; flex-direction: column; gap: 14px; }
/* 旗鯖fork(2026-12-04): 左の列の幅で中の並べ方を変える（下の @container hatady-look-left）。スマホは左の列を display: contents で崩すので入れ物にしない */
.home[data-layout='desktop'] > .left { container: hatady-look-left / inline-size; }
/* 右の列は行の高さを決めない（左の中身で決まる行の高さいっぱいに伸びる） */
.home > :not(.left) { height: 0; min-height: 100%; }
.card { box-sizing: border-box; flex: none; display: flex; flex-direction: column; gap: 12px; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); color: var(--hl-text); }
.todoCard { padding: 16px 18px; }
.canCard { padding: 14px 18px; }
.doneCard { flex: initial; min-height: 0; gap: 8px; padding: 16px 18px 8px; }
.headRow { display: flex; align-items: center; gap: 10px; }
.h2 { margin: 0; flex: 1; display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700; line-height: 1.5; }
.h2Icon { flex: none; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 10px; background: var(--hl-accent-soft); color: var(--hl-accent); }
/* 記録状況の件数は輪郭だけの丸（せかす印象を避ける） */
.circ { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 22px; height: 22px; padding: 0 5px; border: 1.5px solid var(--hl-line2); border-radius: 999px; color: var(--hl-sub); font-family: Righteous, sans-serif; font-size: 12px; font-weight: 400; line-height: 1; }
.ghostButton { flex: none; display: flex; align-items: center; gap: 4px; box-sizing: border-box; height: 36px; padding: 0 10px 0 14px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }
.chevron { transition: transform .45s cubic-bezier(.2, .75, .2, 1); }
.chevron[data-open='true'] { transform: rotate(180deg); }
.todoWrap { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 76px; gap: 10px; overflow: hidden; transition: max-height .5s cubic-bezier(.2, .75, .2, 1); }
.todo { visibility: visible; transition: visibility 0s 0s; min-width: 0; display: flex; align-items: center; gap: 12px; box-sizing: border-box; height: 76px; padding: 12px 12px 12px 14px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel2); }
.todo[data-hidden='true'] { visibility: hidden; transition: visibility 0s .5s; }
.todoIcon { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 14px; background: var(--hl-accent-soft); color: var(--hl-accent); }
.todoText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.todoText > b { font-size: 14px; }
.todoText > span { font-size: 12px; color: var(--hl-sub); }
.todoAction { flex: none; display: flex; align-items: center; gap: 5px; height: 38px; padding: 0 14px 0 11px; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.mid { flex: 1 0 auto; display: grid; grid-template-columns: minmax(380px, .95fr) minmax(0, 1.25fr); gap: 14px; }
.midLeft { min-width: 0; display: flex; flex-direction: column; gap: 14px; }
.midLeft > section:last-child { flex: 1 0 auto; }
.canGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(92px, 1fr); gap: 10px; }
.can { --hfl-can-line: var(--hl-line2); box-sizing: border-box; min-height: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; padding: 16px 16px 14px 18px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }
.canGlow { background: radial-gradient(130% 110% at 100% 100%, var(--hl-accent-soft), transparent 62%); }
.canBg { color: var(--hl-accent); }
.canBg svg { display: block; }
.canEn { font-family: Righteous, sans-serif; font-size: 12px; letter-spacing: .08em; color: var(--hl-muted); }
.canLabel { display: flex; align-items: flex-end; gap: 8px; }
.canLabel > b { flex: 1; min-width: 0; font-size: 15px; line-height: 1.4; }
.canGo { flex: none; display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); }
.trailList { display: flex; flex-direction: column; gap: 8px; }
.trailRow { display: flex; flex-direction: column; gap: 8px; padding: 8px 14px 10px; border-radius: 16px; background: var(--hl-panel2); }
.trailHead { display: flex; align-items: center; gap: 10px; }
.trailLabel { flex: none; display: flex; align-items: center; gap: 6px; width: 64px; font-size: 13px; font-weight: 700; }
.trailLabel > svg { flex: none; color: var(--hl-accent); }
.trailStats { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; }
.trailStats > div { min-width: 0; display: flex; flex-direction: column-reverse; gap: 1px; }
.trailStats dt { font-size: 12px; color: var(--hl-muted); }
.trailStats dd { margin: 0; display: flex; align-items: baseline; gap: 2px; color: var(--hl-text); }
.trailStats dd > b { font-family: Righteous, sans-serif; font-size: 24px; font-weight: 400; line-height: 1.1; }
.trailStats dd > span { font-size: 12px; }
.bar { display: flex; height: 6px; overflow: hidden; border-radius: 999px; background: var(--hl-accent-soft); }
.bar > [data-tone='accent'] { background: var(--hl-accent); }
.bar > [data-tone='sub'] { background: var(--hl-sub); }
.bar > [data-tone='muted'] { background: var(--hl-muted); }
.bar > [data-tone='line'] { background: var(--hl-line2); }
.goals { padding: 10px 14px 12px; }
.goalHead { display: flex; align-items: center; gap: 8px; }
.goalHead > h3 { margin: 0; flex: 1; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; line-height: 1.5; }
.goalHead > h3 > svg { flex: none; color: var(--hl-accent); }
.goalAdd { flex: none; display: flex; align-items: center; gap: 4px; box-sizing: border-box; height: 36px; padding: 0 12px 0 9px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 12px; cursor: pointer; }
.goalEmpty { margin: 0; padding: 8px 0 4px; font-size: 12px; line-height: 1.7; color: var(--hl-muted); }
.goal { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px solid var(--hl-line); }
.goalRow { min-width: 0; display: flex; align-items: center; gap: 8px; }
.goalRow > b { flex: 1; min-width: 0; font-size: 13px; }
.term { flex: none; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; color: var(--hl-sub); border: 1px solid var(--hl-line2); }
.term[data-term='short'] { border: 0; background: var(--hl-accent-soft); color: var(--hl-accent); }
.due { flex: none; font-size: 11px; color: var(--hl-muted); }
.due[data-achieved='true'] { font-weight: 700; color: var(--hl-accent); }
.goalBar { flex: 1; height: 6px; overflow: hidden; border-radius: 999px; background: var(--hl-accent-soft); }
.goalBar > span { display: block; height: 100%; border-radius: 999px; background: var(--hl-accent); }
.goalBar > span[data-achieved='true'] { background: var(--hl-sub); }
.goalProgress { flex: none; font-size: 12px; color: var(--hl-sub); }
/* 旗鯖fork(2026-11-28 利用者の指示): 記録の草。PC は軌跡の残りの高さをこの段が引き受け、草は空きのまん中に置く（マスの大きさと週の数は fitGrass が決める）。
   最小の高さは 9px のマス7段＋月の名前（14 + 7×9 + 6×3 = 95px） */
/* カードの直下の見出し（やれること・軌跡）は伸ばさない。.h2 の flex: 1 は横並びの見出し行のためのもので、縦に伸びるカードでは余った高さを見出しが吸っていた */
.card > .h2 { flex: none; }
.trailList { flex: 1 0 auto; }
.grassRow { flex: 1 0 auto; }
.grassBox { flex: 1 0 auto; position: relative; min-height: 95px; }
.grassSvg { position: absolute; inset: 0; margin: auto; overflow: visible; }
.grassSvg text { font-size: 10px; fill: var(--hl-muted); }
.grassLegend { flex: none; display: inline-flex; align-items: center; gap: 3px; font-size: 11px; color: var(--hl-muted); }
.grassLegend > svg:first-of-type { margin-left: 3px; }
.grassLegend > svg:last-of-type { margin-right: 3px; }
:is(.grassSvg, .grassLegend) rect[data-level='0'] { fill: var(--hl-line); }
:is(.grassSvg, .grassLegend) rect[data-level='1'] { fill: var(--hl-accent); fill-opacity: .3; }
:is(.grassSvg, .grassLegend) rect[data-level='2'] { fill: var(--hl-accent); fill-opacity: .55; }
:is(.grassSvg, .grassLegend) rect[data-level='3'] { fill: var(--hl-accent); fill-opacity: .8; }
:is(.grassSvg, .grassLegend) rect[data-level='4'] { fill: var(--hl-accent); }
.empty { margin-bottom: 10px; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 28px 16px 26px; border: 1px dashed var(--hl-line2); border-radius: 18px; background: var(--hl-panel2); color: var(--hl-muted); font-size: 13px; text-align: center; }
.emptyEn { font-family: Righteous, sans-serif; font-size: 15px; letter-spacing: .04em; }
.doneList { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: none; }
.doneList::-webkit-scrollbar { display: none; }
/* ページ送り（HataFeed のイシューの .pager と同じ寸法） */
.pager { flex: none; display: flex; align-items: center; gap: 6px; padding: 6px 2px 2px; border-top: 1px solid var(--hl-line); }
.pageButton { flex: none; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }
.pageButton:disabled { border-color: var(--hl-line); color: var(--hl-muted); opacity: .5; cursor: default; }
.pageButton:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.pageNo { min-width: 28px; text-align: center; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 14px; }
.doneRow { flex: none; display: flex; align-items: center; gap: 12px; padding: 10px 2px; border: 0; border-top: 1px solid var(--hl-line); background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }
.pill { flex: none; display: inline-flex; align-items: center; gap: 5px; box-sizing: border-box; width: max-content; padding: 2px 9px 2px 7px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 11px; font-weight: 700; }
.doneText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.doneText > span:first-child { font-size: 14px; font-weight: 500; }
.doneText > span:last-child { font-size: 12px; color: var(--hl-muted); }
.doneCounts { flex: none; display: flex; gap: 12px; font-family: Righteous, sans-serif; font-size: 13px; color: var(--hl-sub); }
.doneCounts > span { display: flex; align-items: center; gap: 3px; }
.countIcon { display: inline-flex; }
:is(.ghostButton, .todoAction, .can, .goalAdd, .doneRow):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
:global([data-motion='false']) :is(.chevron, .todoWrap, .todo) { transition: none; }
@media (prefers-reduced-motion: reduce) { :is(.chevron, .todoWrap, .todo) { transition: none; } }
/* 旗鯖fork(2026-12-04 窓 1000px で見つけた崩れ): キャンバス（1440px）の左の列は 965px。狭い PC ではまん中の2列が縮み、
   やれることのタイルが 100px（名前が1字ずつ縦に折れる）、軌跡の数字の見出しが「今…」に切れていた。左の列の幅で並べ方を変える：
   - 894px 未満：やれること・軌跡の列は 380px より狭くしない（軌跡の「今月の記録日」72px が3つ並び、タイルの名前は 本・作品を追加 のほかは1行）。やったことは残り（714px で 320px）
   - 714px 未満：やれること → 軌跡 → やったこと を1列に積む。タイルは1段に3枚（キャンバスのタイルに近い幅）
   - タイルの段の高さはそろえる（.canGrid の 1fr。名前が2行のタイルがある段だけ高くならない）
   - 520px 未満：タイルは1段に2枚／400px 未満：軌跡の見出しを数字の上に／360px 未満：タイルの矢印を外す／290px 未満：タイルは1段に1枚
   読み上げの順（記録状況・やれること・軌跡・やったこと）は変わらない */
@container hatady-look-left (max-width: 713px) {
	.mid { grid-template-columns: minmax(0, 1fr); }
	.canGrid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container hatady-look-left (max-width: 519px) {
	.canGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container hatady-look-left (max-width: 399px) {
	.trailHead { flex-direction: column; align-items: stretch; gap: 6px; }
	.trailLabel { width: auto; }
}
@container hatady-look-left (max-width: 359px) {
	.canGo { display: none; }
}
@container hatady-look-left (max-width: 289px) {
	.canGrid { grid-template-columns: minmax(0, 1fr); }
}
/* 旗鯖fork(2026-11-27 段階8g): スマホの「記録」タブ（キャンバス HatadyMobile の isRecord）。1列に 記録状況 → やれること → やったこと → 軌跡（目標つき）。
   PC の入れ物（左の列・まん中の2列）は崩して、カードを並び替える（読み上げの順は 記録状況・やれること・軌跡・やったこと のまま） */
.home[data-layout='mobile'] { display: flex; flex-direction: column; gap: 12px; }
.home[data-layout='mobile'] :is(.left, .mid, .midLeft) { display: contents; }
.home[data-layout='mobile'] .error { order: 0; }
.home[data-layout='mobile'] [data-part] { flex: none; }
.home[data-layout='mobile'] [data-part='todo'] { order: 1; }
.home[data-layout='mobile'] [data-part='can'] { order: 2; }
.home[data-layout='mobile'] [data-part='done'] { order: 3; }
.home[data-layout='mobile'] [data-part='trail'] { order: 4; }
.home[data-layout='mobile'] .card { gap: 10px; padding: 14px; }
.home[data-layout='mobile'] .doneCard { gap: 6px; padding: 14px 14px 6px; }
.home[data-layout='mobile'] .h2 { gap: 8px; font-size: 16px; }
.home[data-layout='mobile'] .h2Icon { width: 30px; height: 30px; }
.home[data-layout='mobile'] .todoWrap { grid-template-columns: minmax(0, 1fr); grid-auto-rows: 64px; gap: 8px; }
.home[data-layout='mobile'] .todo { height: 64px; gap: 10px; padding: 0 8px 0 10px; }
.home[data-layout='mobile'] .todoIcon { width: 40px; height: 40px; border-radius: 13px; }
.home[data-layout='mobile'] .todoText > b { font-size: 13px; }
.home[data-layout='mobile'] .todoAction { gap: 4px; height: 44px; padding: 0 12px 0 10px; font-size: 12px; }
.home[data-layout='mobile'] .canGrid { grid-auto-rows: minmax(84px, auto); gap: 8px; }
.home[data-layout='mobile'] .can { padding: 12px 12px 12px 14px; border-radius: 16px; }
.home[data-layout='mobile'] .canEn { font-size: 11px; }
.home[data-layout='mobile'] .canLabel > b { font-size: 14px; line-height: 1.35; }
.home[data-layout='mobile'] .canGo { display: none; }
.home[data-layout='mobile'] .trailRow { gap: 6px; padding: 8px 12px 10px; }
.home[data-layout='mobile'] .trailHead { flex-direction: column; align-items: stretch; gap: 6px; }
.home[data-layout='mobile'] .trailLabel { width: auto; }
.home[data-layout='mobile'] .trailStats { gap: 6px; }
.home[data-layout='mobile'] .trailStats dt { font-size: 11px; }
.home[data-layout='mobile'] .trailStats dd > b { font-size: 22px; }
.home[data-layout='mobile'] .trailStats dd > span { font-size: 11px; }
.home[data-layout='mobile'] .goals { padding: 10px 12px 12px; }
/* スマホの記録の草は伸ばさず、箱の高さを草の高さにする（草は PC と同じく絶対配置。流れに置くと草の幅が箱を押し広げ、測るたびに週が増える） */
.home[data-layout='mobile'] :is(.trailList, .grassRow, .grassBox) { flex: none; }
.home[data-layout='mobile'] .grassBox { min-height: 0; }
.home[data-layout='mobile'] .doneList { overflow: visible; }
.home[data-layout='mobile'] .doneRow { gap: 10px; }
.home[data-layout='mobile'] .doneText > span:first-child { font-size: 13px; }
.home[data-layout='mobile'] .doneText > span:last-child { font-size: 11px; }
.doneChevron { flex: none; color: var(--hl-muted); }
</style>
