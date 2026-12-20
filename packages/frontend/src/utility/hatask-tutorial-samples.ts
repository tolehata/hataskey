/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28): Hatask の案内の見本の絵に渡す見本の記録。本物の部品（ホーム・ToDo・カレンダー・きもち・Apps）にこれを渡して描く。
// 本人の記録は読まない。日付は開いた日を基準にする（「今日」の見本が古くならないように）。人名は あおい・なぎさ。
import type { HataskNewHomeActions, HataskNewHomeFlower, HataskNewHomeRsvp, HtnEvent, HtnFolder, HtnMeal, HtnMood, HtnTodo } from '@/utility/hatask-new-home.js';
import type { HataskCalendarDay, HataskCalendarEvent, HataskCalendarLabels, HataskCalendarWeekday, HataskTodoItem, HataskTodoLabels } from '@/components/hatask/hatask-planner-types.js';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import { HATAGOES_CATALOG, getHatagoesCatalogGroup } from '@/utility/hatagoes-catalog.js';
import { defaultHataskHomeLayout } from '@/utility/hatask-home-layout.js';
import { hataShellAppsRank } from '@/utility/hata-shell.js';
import { i18n } from '@/i18n.js';
const sampleCopy = i18n.ts._hata._hatask._tutorialSamples;

function pad(value: number): string { return String(value).padStart(2, '0'); }

export function htsDateKey(date: Date): string { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }

function shift(date: Date, days: number): Date { const next = new Date(date); next.setDate(next.getDate() + days); return next; }

/** 見本の「今」。開いた日の 9:41（時計の見本の定番の時刻）にそろえ、秒の動きで絵が変わらないようにする */
export function htsNow(base = new Date()): Date {
	return new Date(base.getFullYear(), base.getMonth(), base.getDate(), 9, 41);
}

export type HataskTutorialHomeSample = {
	now: Date;
	events: HtnEvent[];
	todos: HtnTodo[];
	folders: HtnFolder[];
	moods: HtnMood[];
	meals: HtnMeal[];
	flower: HataskNewHomeFlower;
	rsvps: HataskNewHomeRsvp[];
	counts: { calendar: number; todo: number; meal: number; feedback: number };
	tools: string[];
};

export function htsHome(now: Date): HataskTutorialHomeSample {
	const today = htsDateKey(now);
	const day = (offset: number) => htsDateKey(shift(now, offset));
	return {
		now,
		events: [
			{ id: 'walk', title: sampleCopy.morningWalk, date: today, timeStart: '07:30', timeEnd: '08:00' },
			{ id: 'dentist', title: sampleCopy.dentist, date: today, timeStart: '14:00', timeEnd: '15:00' },
			{ id: 'dinner', title: sampleCopy.dinnerWithAoi, date: today, timeStart: '19:30', timeEnd: '21:00' },
			{ id: 'library', title: sampleCopy.libraryDue, date: day(2), allDay: true },
			{ id: 'meeting', title: sampleCopy.neighborhoodMeeting, date: day(4), timeStart: '10:00', timeEnd: '11:00' },
		],
		todos: [
			{ id: 't1', text: sampleCopy.checkCardAddresses, done: true, due: today, folder: 'life', doneAt: `${today}T08:20:00` },
			{ id: 't2', text: sampleCopy.winterTires, done: false, due: today, folder: 'life', priority: 'high' },
			{ id: 't3', text: sampleCopy.proposalDraft, done: false, due: day(3), folder: 'work', subtasks: [{ done: true }, { done: false }, { done: false }] },
			{ id: 't4', text: sampleCopy.returnBooks, done: false, due: day(2), folder: 'life' },
		],
		folders: [{ id: 'life', name: sampleCopy.life, position: 0 }, { id: 'work', name: sampleCopy.work, position: 1 }],
		moods: [{ date: today, time: '08:10', level: 4 }, { date: day(-1), time: '21:40', level: 3 }, { date: day(-2), time: '12:20', level: 5 }],
		meals: [{ date: today, slot: 'breakfast', note: sampleCopy.breakfastNote }],
		flower: { name: sampleCopy.sasanqua, speciesId: undefined, emoji: '🌺', progress: 64, drops: 6, collected: 12, canWater: true } as HataskNewHomeFlower,
		rsvps: [{ eventId: 'r1', title: sampleCopy.meetup, dateLabel: '12/20 19:00', host: '@nagisa', myStatus: null }],
		counts: { calendar: 3, todo: 3, meal: 1, feedback: 0 },
		tools: ['hatady', 'analyze', 'studio', 'earthquake', 'whatsnew'],
	};
}

/** 見本では操作しない（絵は inert）。押されても何も起こらないようにしておく */
export const htsActions: HataskNewHomeActions = new Proxy({}, { get: () => async () => {} }) as HataskNewHomeActions;

/**
 * 見本のホームで出さないカード。自分で通信するもの（ログイン日数・HataFeed・支援・Hatady・通知・タイムライン）と、
 * 本物のウィジェット（メモなどは保存する）。それ以外のカードと列の並びは本物の既定のまま。
 */
export function htsHomeLayout(): HataskHomeLayout {
	return { ...defaultHataskHomeLayout(), hidden: ['feed', 'support', 'login', 'reading', 'notices', 'timeline'], widgets: [] };
}

// ---- ToDo（HataskTodoPlanner）----

export function htsTodoItems(sample: HataskTutorialHomeSample): HataskTodoItem[] {
	const folder = (id?: string) => sample.folders.find(item => item.id === id);
	const formatter = new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric' });
	const today = htsDateKey(sample.now);
	return sample.todos.map((todo, index) => ({
		id: todo.id, text: todo.text, done: todo.done, due: todo.due, time: todo.time,
		dueLabel: todo.due ? (todo.due === today ? sampleCopy.today : formatter.format(new Date(`${todo.due}T12:00:00`))) : undefined,
		folder: todo.folder, folderLabel: folder(todo.folder)?.name,
		priority: (todo.priority ?? 'none') as HataskTodoItem['priority'],
		recurrenceLabel: i18n.ts._hata._hatask._planner.recurrenceNone,
		subtasks: (todo.subtasks ?? []).map((subtask, n) => ({ id: `${todo.id}-${n}`, text: '', done: subtask.done })) as HataskTodoItem['subtasks'],
		canMoveUp: index > 0, canMoveDown: index < sample.todos.length - 1,
	}));
}

export function htsTodoLabels(): HataskTodoLabels {
	const plannerCopy = i18n.ts._hata._hatask._planner;
	const plannerCopyx = i18n.tsx._hata._hatask._planner;
	const copy = i18n.ts._hata._hatask._main;
	// pages/hatask.vue の plannerTodoLabels と同じ（読み取り専用の文だけ固定）
	return {
		todo: plannerCopy.todo, viewSelector: plannerCopy.organizeTodo,
		views: { today: plannerCopy.todoToday, upcoming: plannerCopy.todoUpcoming, overdue: plannerCopy.todoOverdue, priority: plannerCopy.todoPriority, all: plannerCopy.todoAll, completed: plannerCopy.todoCompleted, templates: plannerCopy.todoTemplates },
		search: plannerCopy.search, searchPlaceholder: sampleCopy.searchTodos, addTask: plannerCopy.add, filters: plannerCopy.filter, loading: plannerCopy.loading, empty: copy.noTasks,
		readOnly: plannerCopy.readOnly,
		priorities: { none: plannerCopy.priorityNone, low: plannerCopy.priorityLow, medium: plannerCopy.priorityMedium, high: plannerCopy.priorityHigh },
		completeTask: title => plannerCopyx.completeTaskLabel({ title }), skipTask: title => plannerCopyx.skipTaskLabel({ title }), reopenTask: title => plannerCopyx.reopenTaskLabel({ title }), editTask: title => plannerCopyx.editTaskLabel({ title }),
		archiveTask: title => plannerCopyx.archiveTaskLabel({ title }), restoreTask: title => plannerCopyx.restoreTaskLabel({ title }), deleteTask: title => plannerCopyx.deleteTaskLabel({ title }),
		moveUp: title => plannerCopyx.moveTaskUpLabel({ title }), moveDown: title => plannerCopyx.moveTaskDownLabel({ title }),
		subtaskProgress: (completed, total) => plannerCopyx.subtaskProgress({ completed: completed.toString(), total: total.toString() }),
		sort: plannerCopy.sort, sortOptions: { manual: plannerCopy.sortManual, dueAsc: plannerCopy.sortDueAsc, priority: plannerCopy.sortPriority, createdDesc: plannerCopy.sortCreatedDesc }, folders: plannerCopy.folders,
		selectedCount: count => plannerCopyx.selectedCount({ count: count.toString() }), bulkComplete: plannerCopy.bulkComplete, bulkSkip: plannerCopy.bulkSkip, bulkMove: plannerCopy.bulkMove, bulkDue: plannerCopy.bulkDue, bulkPriority: plannerCopy.bulkPriority, bulkArchive: plannerCopy.bulkArchive, clearSelection: plannerCopy.clearSelection,
		addFolder: plannerCopy.addFolder, manageFolder: name => plannerCopyx.manageFolderLabel({ name }), moreActions: title => plannerCopyx.moreTaskActionsLabel({ title }), moreViews: plannerCopy.todoMore, reorderViews: plannerCopy.reorderTodoTabs, reorderView: viewName => plannerCopyx.reorderTodoTabLabel({ name: viewName }),
		customizeViews: plannerCopy.customizeTodoTabs,
		customizeViewsHint: plannerCopy.customizeTodoTabsHint,
		showView: name => plannerCopyx.showTodoTabLabel({ name }),
		hideView: name => plannerCopyx.hideTodoTabLabel({ name }),
	};
}

export function htsTodoFilters(sample: HataskTutorialHomeSample) {
	return sample.folders.map(folder => ({ id: `folder:${folder.id}`, kind: 'folder' as const, label: folder.name, active: false, count: sample.todos.filter(todo => todo.folder === folder.id && !todo.done).length }));
}

// ---- カレンダー（HataskCalendarPlanner）----

export function htsWeekdays(): HataskCalendarWeekday[] {
	const formatter = new Intl.DateTimeFormat('ja-JP', { weekday: 'short' });
	const start = new Date(2024, 0, 1); // 月曜はじまり（Hatask の既定）
	return Array.from({ length: 7 }, (_, index) => { const date = shift(start, index); return { id: String(date.getDay()), label: formatter.format(date), isWeekend: date.getDay() === 0 || date.getDay() === 6 }; });
}

export function htsCalendarTitle(now: Date): string {
	return new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' }).format(now);
}

export function htsCalendarDays(sample: HataskTutorialHomeSample): HataskCalendarDay[] {
	const now = sample.now;
	const first = new Date(now.getFullYear(), now.getMonth(), 1, 12);
	const start = shift(first, -((first.getDay() + 6) % 7));
	const longFormatter = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
	const weekdayFormatter = new Intl.DateTimeFormat('ja-JP', { weekday: 'short' });
	const today = htsDateKey(now);
	const sources: Record<string, HataskCalendarEvent['source']> = { dinner: 'shared', meeting: 'public' };
	return Array.from({ length: 42 }, (_, index) => {
		const date = shift(start, index);
		const key = htsDateKey(date);
		const events: HataskCalendarEvent[] = sample.events.filter(event => event.date === key).map(event => ({
			id: event.id, title: event.title, color: event.id === 'dinner' ? '#E08A5C' : '#5C8FE0',
			timeLabel: event.allDay ? '' : event.timeStart ?? '', isAllDay: event.allDay, isShared: !!sources[event.id], source: sources[event.id] ?? 'private',
			date: event.date, dateEnd: event.date, timeStart: event.timeStart ?? '', timeEnd: event.timeEnd ?? '',
		}));
		return { key, date: key, label: longFormatter.format(date), dayNumber: date.getDate(), weekdayLabel: weekdayFormatter.format(date), isOutsideRange: date.getMonth() !== now.getMonth(), isToday: key === today, isSelected: key === today, events, hiddenEventCount: 0 };
	});
}

export function htsCalendarLabels(): HataskCalendarLabels {
	const plannerCopy = i18n.ts._hata._hatask._planner;
	const plannerCopyx = i18n.tsx._hata._hatask._planner;
	const copy = i18n.ts._hata._hatask._main;
	// pages/hatask.vue の plannerCalendarLabels と同じ（読み取り専用の文だけ固定）
	return {
		calendar: plannerCopy.calendar, viewSelector: plannerCopy.calendar,
		views: { month: plannerCopy.month, week: plannerCopy.week, day: plannerCopy.day, agenda: plannerCopy.agenda },
		previousPeriod: plannerCopy.previous, nextPeriod: plannerCopy.next, today: plannerCopy.today, filters: plannerCopy.filters,
		allDay: copy.allDay, loading: plannerCopy.loading, empty: plannerCopy.empty, readOnly: plannerCopy.readOnly,
		selectedDay: plannerCopy.selectedDay, dragHint: plannerCopy.dragHint, trashHint: plannerCopy.trashHint,
		selectDate: dateLabel => plannerCopyx.selectDateLabel({ date: dateLabel }),
		openDayActions: dateLabel => plannerCopyx.openDayActionsLabel({ date: dateLabel }),
		openEvent: eventTitle => plannerCopyx.openEventLabel({ title: eventTitle }),
		editEvent: eventTitle => plannerCopyx.editEventLabel({ title: eventTitle }),
		moveEvent: eventTitle => plannerCopyx.moveEventLabel({ title: eventTitle }),
		showMore: count => plannerCopyx.showMore({ count: count.toString() }),
	};
}

// ---- きもち（HataskJournal・HataskMoodQuickSummary・HataskMoodTrend）----

export function htsMoodEntries(now: Date): HataskJournalEntry[] {
	const rows: [number, string, number, string?][] = [
		[0, '08:10', 4, sampleCopy.sleptWell], [-1, '21:40', 3], [-1, '12:30', 4], [-2, '22:05', 5, sampleCopy.talkedWithFriends], [-2, '12:20', 4],
		[-3, '09:00', 2], [-4, '18:30', 4], [-5, '07:55', 3], [-6, '20:15', 5],
	];
	return rows.map(([offset, time, level, note], index) => ({ id: `mood-${index}`, date: htsDateKey(shift(now, offset)), time, level, note: note ?? '' }));
}

// ---- Apps（HatagoesAppsView）----

// pages/hatagoes.vue の hataskAppScreens と同じ並び。権限が要る画面（モデレーターなど）は見本に出さない
export function htsHataskApps(): HatagoesCatalogEntry[] {
	return (HATAGOES_CATALOG as readonly HatagoesCatalogEntry[]).filter(screen => screen.app === 'hatask' && getHatagoesCatalogGroup(screen) === 'hatask' && screen.id !== 'hatask.apps' && screen.id !== 'hatask.tools' && !screen.access)
		.sort((left, right) => hataShellAppsRank(left.id) - hataShellAppsRank(right.id));
}

export function htsHataskeyApps(): HatagoesCatalogEntry[] {
	return (HATAGOES_CATALOG as readonly HatagoesCatalogEntry[]).filter(screen => screen.app === 'hatask' && getHatagoesCatalogGroup(screen) !== 'hatask' && screen.id !== 'hatask.tools' && !screen.access).slice(0, 12);
}
