/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hatask リデザインの新しいホーム（components/hatask/HataskNewHome.vue）の表示用の値。
// 正本はキャンバス「HataGoes ホーム リデザイン」の HataskHome（スマホ）/ HataskPC。
// ここは読み取りだけで、記録の保存は親（pages/hatask.vue）が行う。旧ホーム（暁）とは独立していて、
// 新画面が揃ったら旧ホームごと置き換える（hatagoes-redesign/REDESIGN-PLAN.md の段階7）。

import type { HataskAkatsukiTab } from '@/components/hatask/hatask-akatsuki-types.js';
import type { HataMoodLevel } from '@/utility/hata-home-data.js';
import { scaleToColor, scaleToLabel } from '@/utility/earthquake.js';
import { hataMood } from '@/utility/hata-home-data.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
const homeDataCopy = i18n.ts._hata._hatask._newHomeData;
const homeDataCopyX = i18n.tsx._hata._hatask._newHomeData;

export type HataskNewHomeRsvp = { eventId: string; title: string; dateLabel: string; host: string; myStatus: 'going' | 'maybe' | 'declined' | null };
export type HataskNewHomeFlower = { name: string; speciesId?: string; emoji?: string; progress: number; drops: number | null; collected: number | null; canWater: boolean };
/** 新ホームからの操作。保存・移動は親（pages/hatask.vue）が受け持つ。失敗は親が知らせてから投げ直す。 */
export type HataskNewHomeActions = {
	navigate: (tab: HataskAkatsukiTab) => void;
	openDate: (key: string) => void;
	openEvent: (id: string) => void;
	createEvent: () => void;
	completeTodo: (id: string, done: boolean) => Promise<void>;
	skipTodo?: (id: string) => Promise<void>;
	undo: () => Promise<void>;
	undoSkip?: () => Promise<void>;
	addTodo: (text: string, folder: string | null) => Promise<void>;
	answerRsvp: (eventId: string, status: 'going' | 'maybe' | 'declined') => Promise<void>;
	recordMood: (level: HataMoodLevel, note: string) => Promise<void>;
	recordMeal: (slot: 'breakfast' | 'lunch' | 'dinner') => void;
	water: () => Promise<void>;
	openApp: (id: string) => void;
	openEarthquake: () => void;
	openRecipe: (id: string) => void;
};

export type HtnEvent = { id: string; title: string; date: string; dateEnd?: string; timeStart?: string; timeEnd?: string; allDay?: boolean; archivedAt?: string | null };
export type HtnTodo = { id: string; text: string; done: boolean; due?: string; time?: string; folder?: string; priority?: string; subtasks?: readonly { done: boolean }[]; recurrence?: { frequency?: string }; doneAt?: string; archivedAt?: string | null; position?: number };
export type HtnFolder = { id: string; name: string; color?: string; position?: number; archivedAt?: string | null };
export type HtnMood = { date: string; time?: string; level: number };
export type HtnMeal = { date: string; time?: string; slot?: string; note?: string; level?: string };
export type HtnWeekStart = 'mon' | 'sun';

const DOW_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const DOW_SHORT = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const DOW_FORMAT = new Intl.DateTimeFormat(versatileLang, { weekday: 'short' });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
/** フォルダに色が無いときの色（キャンバスの くらし / しごと から続ける）。 */
const FOLDER_COLORS = ['#7FB59A', '#8FA7D9', '#E0A86B', '#C99BD6', '#E58F8F', '#7FC4C4'] as const;

export const HTN_HOUR_PX = 44;

const pad = (n: number): string => String(n).padStart(2, '0');

export function htnDateKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseKey(key: string): Date {
	const [y, m, d] = key.split('-').map(Number);
	return new Date(y, m - 1, d, 12);
}

function shortDate(key: string): string {
	const [, m, d] = key.split('-').map(Number);
	return `${m}/${d}`;
}

/** "09:30" を 0 時からの分に。読めなければ undefined。 */
export function htnMinute(value?: string): number | undefined {
	if (!value || !/^\d{2}:\d{2}$/.test(value)) return undefined;
	const [h, m] = value.split(':').map(Number);
	return h < 24 && m < 60 ? h * 60 + m : undefined;
}

const live = <T extends { archivedAt?: string | null }>(rows: readonly T[]): T[] => rows.filter(row => !row.archivedAt);
const onDay = (event: HtnEvent, key: string): boolean => event.date <= key && (event.dateEnd || event.date) >= key;

/** 日付カードの「11.15」「SUN」「14:01」。 */
export function htnTodayHeader(now: Date): { date: string; dow: string; clock: string } {
	return { date: `${now.getMonth() + 1}.${now.getDate()}`, dow: DOW_EN[now.getDay()], clock: `${pad(now.getHours())}:${pad(now.getMinutes())}` };
}

/** 次の予定までの残り。「1h 29m」「12m」、始まっていれば「NOW」。 */
export function htnUntil(minutes: number): string {
	if (minutes <= 0) return 'NOW';
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return h ? `${h}h ${m}m` : `${m}m`;
}

export type HtnNext = { id: string; title: string; time: string; until: string };

/** Next Task。今日の進行中か、これから始まる予定のうち一番近いもの。無ければ明日以降の最初の予定。 */
export function htnNextEvent(events: readonly HtnEvent[], now: Date): HtnNext | null {
	const today = htnDateKey(now);
	const nowMinute = now.getHours() * 60 + now.getMinutes();
	const candidates = live(events).filter(event => {
		const end = event.dateEnd || event.date;
		if (end < today) return false;
		if (event.date > today || end > today || event.allDay) return true;
		const finish = htnMinute(event.timeEnd) ?? htnMinute(event.timeStart);
		return finish === undefined || finish > nowMinute;
	}).sort((a, b) => `${a.date}T${a.allDay ? '00:00' : a.timeStart || '23:59'}`.localeCompare(`${b.date}T${b.allDay ? '00:00' : b.timeStart || '23:59'}`));
	const timedToday = candidates.find(event => onDay(event, today) && !event.allDay && htnMinute(event.timeStart) !== undefined);
	const event = timedToday ?? candidates[0];
	if (!event) return null;
	if (event.date > today) return { id: event.id, title: event.title, time: event.allDay ? '' : event.timeStart ?? '', until: shortDate(event.date) };
	if (event.allDay || htnMinute(event.timeStart) === undefined) return { id: event.id, title: event.title, time: '', until: homeDataCopy.allDay };
	const start = event.date < today ? 0 : htnMinute(event.timeStart)!;
	return { id: event.id, title: event.title, time: event.date < today ? '' : event.timeStart!, until: htnUntil(start - nowMinute) };
}

function weekDates(now: Date, weekStart: HtnWeekStart): Date[] {
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
	start.setDate(start.getDate() - ((start.getDay() - (weekStart === 'sun' ? 0 : 1) + 7) % 7));
	return Array.from({ length: 7 }, (_, i) => {
		const day = new Date(start);
		day.setDate(day.getDate() + i);
		return day;
	});
}

export type HtnDay = { key: string; dow: string; num: number; today: boolean; hasEvent: boolean };

/** スマホの「今週」。曜日の始まりは Hatask の設定に合わせる。 */
export function htnWeekStrip(events: readonly HtnEvent[], now: Date, weekStart: HtnWeekStart = 'mon'): HtnDay[] {
	const today = htnDateKey(now);
	const rows = live(events);
	return weekDates(now, weekStart).map(day => {
		const key = htnDateKey(day);
		return { key, dow: DOW_EN[day.getDay()], num: day.getDate(), today: key === today, hasEvent: rows.some(event => onDay(event, key)) };
	});
}

export type HtnMonthCell = { key: string; n: number; inMonth: boolean; today: boolean; weekend: boolean; hasEvent: boolean };

/** PC の月のカレンダー（6週ぶん42マス）。 */
export function htnMonthGrid(events: readonly HtnEvent[], year: number, month: number, now: Date, weekStart: HtnWeekStart = 'mon'): { title: string; dows: string[]; cells: HtnMonthCell[] } {
	const today = htnDateKey(now);
	const rows = live(events);
	const first = new Date(year, month, 1, 12);
	const offset = (first.getDay() - (weekStart === 'sun' ? 0 : 1) + 7) % 7;
	const start = new Date(year, month, 1 - offset, 12);
	const cells = Array.from({ length: 42 }, (_, i) => {
		const day = new Date(start);
		day.setDate(start.getDate() + i);
		const key = htnDateKey(day);
		const inMonth = day.getMonth() === first.getMonth();
		return { key, n: day.getDate(), inMonth, today: key === today, weekend: day.getDay() === 0 || day.getDay() === 6, hasEvent: inMonth && rows.some(event => onDay(event, key)) };
	});
	const dows = Array.from({ length: 7 }, (_, i) => DOW_SHORT[(i + (weekStart === 'sun' ? 0 : 1)) % 7]);
	return { title: MONTHS[first.getMonth()], dows, cells };
}

export type HtnStat = { id: 'events' | 'todo' | 'mood' | 'meal'; value: number | string; unit: string; label: string };

/** This Week。読めていないものは「—」にして 0 と見分ける。 */
export function htnWeekStats(source: { events: readonly HtnEvent[]; todos: readonly HtnTodo[]; moods: readonly HtnMood[]; meals: readonly HtnMeal[]; now: Date; weekStart?: HtnWeekStart; known: { planner: boolean; moods: boolean; meals: boolean } }): HtnStat[] {
	const keys = weekDates(source.now, source.weekStart ?? 'mon').map(htnDateKey);
	const todos = live(source.todos);
	return [
		{ id: 'events', value: source.known.planner ? live(source.events).filter(event => event.date <= keys[6] && (event.dateEnd || event.date) >= keys[0]).length : '—', unit: homeDataCopy.eventsUnit, label: homeDataCopy.events },
		{ id: 'todo', value: source.known.planner ? todos.filter(todo => todo.done).length : '—', unit: source.known.planner ? `/ ${todos.length}` : '', label: 'ToDo' },
		{ id: 'mood', value: source.known.moods ? new Set(source.moods.filter(mood => keys.includes(mood.date)).map(mood => mood.date)).size : '—', unit: homeDataCopy.daysUnit, label: homeDataCopy.mood },
		{ id: 'meal', value: source.known.meals ? source.meals.filter(meal => keys.includes(meal.date)).length : '—', unit: homeDataCopy.mealsUnit, label: homeDataCopy.meals },
	];
}

export type HtnPlanItem = { id: string; title: string; time: string; top: number; height: number; state: 'past' | 'next' | 'later' };

/** Today's Plan。0〜24時を1時間44pxで並べ、時刻のある今日の予定を置く。終日の予定は上に別で出す。 */
export function htnPlan(events: readonly HtnEvent[], now: Date): { items: HtnPlanItem[]; allDay: { id: string; title: string }[]; nowTop: number; count: number } {
	const today = htnDateKey(now);
	const nowMinute = now.getHours() * 60 + now.getMinutes();
	const todays = live(events).filter(event => onDay(event, today));
	const timed = todays.filter(event => !event.allDay && (event.date < today || htnMinute(event.timeStart) !== undefined))
		.map(event => {
			const start = event.date < today ? 0 : htnMinute(event.timeStart)!;
			const endRaw = (event.dateEnd || event.date) > today ? 1440 : htnMinute(event.timeEnd);
			const end = endRaw !== undefined && endRaw > start ? endRaw : start + 60;
			return { event, start, end };
		})
		.sort((a, b) => a.start - b.start);
	const next = timed.find(row => row.end > nowMinute);
	const items = timed.map(({ event, start, end }) => ({
		id: event.id,
		title: event.title,
		time: start === 0 && event.date < today ? '00:00' : event.timeStart ?? '',
		top: start / 60 * HTN_HOUR_PX + 8 + 2,
		height: Math.max(30, (end - start) / 60 * HTN_HOUR_PX - 4),
		state: end <= nowMinute ? 'past' as const : next?.event.id === event.id ? 'next' as const : 'later' as const,
	}));
	return { items, allDay: todays.filter(event => event.allDay || (event.date === today && htnMinute(event.timeStart) === undefined)).map(event => ({ id: event.id, title: event.title })), nowTop: nowMinute / 60 * HTN_HOUR_PX + 8, count: todays.length };
}

/** ToDo の期限の表示。今日は「Today」、時刻があれば「17:00」、それ以外は「11/20」。 */
export function htnDueLabel(todo: Pick<HtnTodo, 'due' | 'time'>, today: string): string {
	if (!todo.due || !/^\d{4}-\d{2}-\d{2}$/.test(todo.due)) return '';
	if (todo.due === today) return todo.time && htnMinute(todo.time) !== undefined ? todo.time : 'Today';
	return shortDate(todo.due);
}

export type HtnFolderChip = { id: string; label: string; count: number };

export function htnFolderColor(folders: readonly HtnFolder[], id: string | undefined): string | null {
	if (!id) return null;
	const list = live(folders).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
	const index = list.findIndex(folder => folder.id === id);
	if (index < 0) return null;
	const color = list[index].color;
	return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : FOLDER_COLORS[index % FOLDER_COLORS.length];
}

/** フォルダの切り替え。件数は残っている ToDo の数。 */
export function htnFolderChips(todos: readonly HtnTodo[], folders: readonly HtnFolder[]): HtnFolderChip[] {
	const left = live(todos).filter(todo => !todo.done);
	return [
		{ id: 'all', label: homeDataCopy.all, count: left.length },
		...live(folders).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(folder => ({ id: folder.id, label: folder.name, count: left.filter(todo => todo.folder === folder.id).length })),
	];
}

export type HtnTodoRow = { id: string; title: string; due: string; overdue: boolean; done: boolean; canSkip: boolean; flag: boolean; sub: string; folderLabel: string; folderColor: string | null };
export type HtnTodoSection = { id: 'today' | 'upcoming' | 'done'; title: 'TODAY' | 'UPCOMING' | 'DONE'; items: HtnTodoRow[] };

function todoOrder(a: HtnTodo, b: HtnTodo): number {
	return `${a.due || '9999-99-99'}${a.time || '23:59'}`.localeCompare(`${b.due || '9999-99-99'}${b.time || '23:59'}`) || (a.position ?? 0) - (b.position ?? 0);
}

function doneDay(todo: HtnTodo): string | null {
	if (!todo.doneAt) return null;
	const time = Date.parse(todo.doneAt);
	return Number.isFinite(time) ? htnDateKey(new Date(time)) : null;
}

/**
 * PC の ToDo。TODAY は期限が今日まで（過ぎたものを含む）、UPCOMING はそれ以降と期限なし、
 * DONE は今日終えたもの。keep には「いま完了にしたばかりで、復元できるあいだは残す」ID を渡す。
 */
export function htnTodoSections(todos: readonly HtnTodo[], folders: readonly HtnFolder[], folder: string, now: Date, keep: readonly string[] = []): HtnTodoSection[] {
	const today = htnDateKey(now);
	const names = new Map(live(folders).map(f => [f.id, f.name]));
	const rows = live(todos).filter(todo => folder === 'all' || todo.folder === folder);
	const view = (todo: HtnTodo): HtnTodoRow => {
		const subs = todo.subtasks ?? [];
		return {
			id: todo.id,
			title: todo.text,
			due: htnDueLabel(todo, today),
			overdue: !todo.done && !!todo.due && todo.due < today,
			done: todo.done,
			canSkip: !todo.done && !todo.archivedAt && (todo.recurrence?.frequency ?? 'none') !== 'none',
			flag: !todo.done && todo.priority === 'high',
			sub: subs.length ? `${subs.filter(s => s.done).length}/${subs.length}` : '',
			folderLabel: (todo.folder && names.get(todo.folder)) || '',
			folderColor: htnFolderColor(folders, todo.folder),
		};
	};
	const left = rows.filter(todo => !todo.done).sort(todoOrder);
	return [
		{ id: 'today', title: 'TODAY', items: left.filter(todo => !!todo.due && todo.due <= today).map(view) },
		{ id: 'upcoming', title: 'UPCOMING', items: left.filter(todo => !todo.due || todo.due > today).map(view) },
		{ id: 'done', title: 'DONE', items: rows.filter(todo => todo.done && (doneDay(todo) === today || keep.includes(todo.id))).map(view) },
	];
}

/** スマホの ToDo。残っているものを期限順に、いま終えたものは復元できるあいだ打ち消し線で残す。 */
export function htnTodoList(todos: readonly HtnTodo[], folders: readonly HtnFolder[], folder: string, now: Date, keep: readonly string[] = [], limit = 5): HtnTodoRow[] {
	const [today, upcoming, done] = htnTodoSections(todos, folders, folder, now, keep);
	return [...today.items, ...upcoming.items].slice(0, limit).concat(done.items.filter(row => keep.includes(row.id)));
}

/** ヘッダーの丸い進み具合。今日が期限の ToDo のうち、終わった数。 */
export function htnTodayProgress(todos: readonly HtnTodo[], now: Date): { done: number; total: number } {
	const today = htnDateKey(now);
	const rows = live(todos).filter(todo => todo.due === today);
	return { done: rows.filter(todo => todo.done).length, total: rows.length };
}

export type HtnMoodDay = { key: string; label: string; color: string | null; title: string };

/** きもちの1週間（今日まで7日）。その日の最後の記録の色。 */
export function htnMoodWeek(moods: readonly HtnMood[], now: Date): HtnMoodDay[] {
	return Array.from({ length: 7 }, (_, i) => {
		const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i, 12);
		const key = htnDateKey(day);
		const label = i === 6 ? homeDataCopy.today : DOW_FORMAT.format(day);
		const last = moods.filter(mood => mood.date === key).sort((a, b) => (a.time || '').localeCompare(b.time || '')).at(-1);
		const mood = hataMood(last?.level);
		return { key, label, color: mood?.color ?? null, title: homeDataCopyX.dayMood({ label, mood: mood?.label ?? homeDataCopy.noRecord }) };
	});
}

/** 今日いちばん新しいきもち（押した状態の表示に使う）。 */
export function htnTodayMood(moods: readonly HtnMood[], now: Date): number | null {
	const today = htnDateKey(now);
	const last = moods.filter(mood => mood.date === today).sort((a, b) => (a.time || '').localeCompare(b.time || '')).at(-1);
	return hataMood(last?.level)?.level ?? null;
}

export type HtnMealRow = { slot: 'breakfast' | 'lunch' | 'dinner'; en: 'Morning' | 'Noon' | 'Night'; recorded: boolean; note: string };

/** Meal。ひとことが無い記録は「記録あり」/「少しだけ」/「食べなかった」。 */
export function htnMeals(meals: readonly HtnMeal[], now: Date): HtnMealRow[] {
	const today = htnDateKey(now);
	return ([['breakfast', 'Morning'], ['lunch', 'Noon'], ['dinner', 'Night']] as const).map(([slot, en]) => {
		const entry = meals.filter(meal => meal.date === today && meal.slot === slot).sort((a, b) => (a.time || '').localeCompare(b.time || '')).at(-1);
		const note = entry?.note?.trim() || (entry ? entry.level === 'none' ? homeDataCopy.didNotEat : entry.level === 'little' ? homeDataCopy.aLittle : homeDataCopy.recorded : '');
		return { slot, en, recorded: !!entry, note };
	});
}

export type HtnQuakeBand = { badge: string; color: string; time: string; title: string; magnitude: string; tsunami: boolean };

// 気象庁の値は「2026/11/15 13:42:00」の形。時刻だけを出す。
function clock(value: unknown): string {
	const match = typeof value === 'string' ? /(\d{1,2}):(\d{2})/.exec(value) : null;
	return match ? `${pad(Number(match[1]))}:${match[2]}` : '';
}

/**
 * 地震・津波の帯。いちばん新しい地震を出し、取り消されていない津波の情報がそれより新しければ津波を出す。
 * 親が 24 時間より古いものを落としてから渡す（pruneOld）。
 */
export function htnQuakeBand(quakes: readonly any[], tsunami: readonly any[] = []): HtnQuakeBand | null {
	const latestQuake = [...quakes].filter(q => q?.earthquake).sort((a, b) => String(b.earthquake?.time ?? b.time ?? '').localeCompare(String(a.earthquake?.time ?? a.time ?? '')))[0];
	const latestTsunami = [...tsunami].filter(t => t && t.cancelled === false && Array.isArray(t.areas) && t.areas.length).sort((a, b) => String(b.time ?? '').localeCompare(String(a.time ?? '')))[0];
	if (latestTsunami && (!latestQuake || String(latestTsunami.time ?? '') >= String(latestQuake.time ?? ''))) {
		const area = latestTsunami.areas[0]?.name ?? '';
		return { badge: '津', color: '#5B8FD9', time: clock(latestTsunami.time), title: `津波の情報 ${area}${latestTsunami.areas.length > 1 ? ` ほか${latestTsunami.areas.length - 1}` : ''}`.trim(), magnitude: '', tsunami: true };
	}
	if (!latestQuake) return null;
	const scale = typeof latestQuake.earthquake.maxScale === 'number' ? latestQuake.earthquake.maxScale : -1;
	const magnitude = latestQuake.earthquake.hypocenter?.magnitude;
	return {
		badge: scaleToLabel(scale),
		color: scaleToColor(scale),
		time: clock(latestQuake.earthquake.time ?? latestQuake.time),
		title: latestQuake.earthquake.hypocenter?.name || '震源を調べています',
		magnitude: typeof magnitude === 'number' && magnitude > 0 ? `M${magnitude.toFixed(1)}` : '',
		tsunami: false,
	};
}

/** アプリの一覧（キャンバスの Hatask App / Hataskey App と、既存の HataskAkatsukiApps の並び）。 */
export const HTN_HATASK_APPS = ['cal', 'todo', 'mood', 'meal', 'recipe', 'garden', 'ranking', 'omikuji', 'settings'] as const;
export const HTN_TOOL_APPS = ['hatabo', 'feed', 'hatady', 'analyze', 'studio', 'earthquake', 'mascot', 'games', 'whatsnew', 'hatasettings'] as const;

export function htnToolApps(options: { canUseHatabo: boolean; canAccessHataFeed: boolean; canUseMascot: boolean; embedded: boolean }): string[] {
	return HTN_TOOL_APPS.filter(id => (id !== 'hatabo' || options.canUseHatabo) && (id !== 'feed' || options.canAccessHataFeed) && (id !== 'mascot' || options.canUseMascot) && (!options.embedded || (id !== 'games' && id !== 'hatasettings')));
}

export type HtnRecipe = { id: string; title: string; minutes: number | null; owner: string };

/**
 * TODAY'S RECIPE。フォローしている人がフォロワーに公開したレシピから、日ごとに1つ選ぶ（同じ日は同じレシピ）。
 * 指名で見せてもらったものは入れない。無ければ null。
 */
export async function loadHtnRecipe(now: Date): Promise<HtnRecipe | null> {
	const result = await misskeyApi('hatask/recipes/list', { scope: 'shared', sort: 'recent', limit: 30 });
	const items = result.items.filter(recipe => recipe.visibility === 'followers' && !recipe.isDraft);
	if (!items.length) return null;
	const key = htnDateKey(now);
	let seed = 0;
	for (const char of key) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
	const recipe = items[seed % items.length];
	return { id: recipe.id, title: recipe.title, minutes: recipe.minutes, owner: recipe.user.name || recipe.user.username };
}

export function htnParseKey(key: string): Date {
	return parseKey(key);
}

/** ログイン日数の実績（achievements.ts の login3〜login1000）の区切り。 */
const HTN_LOGIN_MILESTONES = [3, 7, 15, 30, 60, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000] as const;

/**
 * 旗鯖fork: Hatask 統合の段階①b。統合ホームのログイン日数カード（キャンバス MergedPC）。次の実績までの残りと、前の区切りからの進み具合。
 * 1000日を超えたら次は無い。サーバー内の順位はサーバーの集計が要るので出さない。
 */
export function hataLoginProgress(days: number): { days: number; next: { at: number; left: number; ratio: number } | null } {
	const at = HTN_LOGIN_MILESTONES.find(milestone => milestone > days);
	if (at === undefined) return { days, next: null };
	const from = [...HTN_LOGIN_MILESTONES].reverse().find(milestone => milestone <= days) ?? 0;
	return { days, next: { at, left: at - days, ratio: (days - from) / (at - from) } };
}
