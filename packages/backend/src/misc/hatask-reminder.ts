/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask の予定・ToDo の通知時刻を求める純粋関数。
 * 設計は packages/frontend/hatask-reminder/DESIGN.md。DB・Redis・現在時刻には触らない。
 *
 * 引数は registry に保存された値そのもの（unknown）。形の壊れた項目は、その1件だけ飛ばす。
 */

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const DEFAULT_TIME_ZONE = 'Asia/Tokyo';
/** 終日・時刻なしの予定と、時刻なしの ToDo の基準時刻 */
const DEFAULT_TIME = '09:00';
/** 1つの予定について調べる回数の上限。壊れた繰り返し設定で止まらなくなるのを防ぐ */
const MAX_OCCURRENCES = 2000;
/** ToDo の通知が遅れても届ける長さ */
const TODO_CATCH_UP_MS = 120 * MINUTE_MS;
/** これより遅れた予定の通知は「15分前です」と言わない */
const LATE_MS = 2 * MINUTE_MS;
/** 同じ分・同じ種類でこの件数以上なら1件にまとめる */
const BATCH_SIZE = 6;
const DAY_TODO_TEXTS = 3;

/** 保存済みの値がそのまま鍵になる。改名しない */
const eventLeadMs = new Map([
	['15分前', 15 * MINUTE_MS],
	['30分前', 30 * MINUTE_MS],
	['1時間前', 60 * MINUTE_MS],
	['1日前', DAY_MS],
]);
const MAX_LEAD_MS = Math.max(...eventLeadMs.values());

type Recurrence = {
	frequency: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
	interval: number;
	weekdays: number[];
	until: string | null;
	count: number;
};

export type HataskEventReminder = {
	kind: 'event';
	/** 自分の予定か、参加する共有予定か */
	source: 'event' | 'rsvp';
	key: string;
	fireAt: number;
	startAt: number;
	eventId: string;
	title: string;
	emoji: string | null;
	timing: string;
	date: string;
	timeStart: string | null;
	timeEnd: string | null;
};

export type HataskTodoReminder = {
	kind: 'todo';
	key: string;
	fireAt: number;
	todoId: string;
	text: string;
	date: string;
	time: string;
};

export type HataskTodoDayReminder = {
	kind: 'todo-day';
	key: string;
	fireAt: number;
	date: string;
	count: number;
	/** 通知文に使う先頭の数件 */
	texts: string[];
};

export type HataskReminder = HataskEventReminder | HataskTodoReminder | HataskTodoDayReminder;

export type HataskReminderDelivery =
	| { type: 'single'; key: string; reminder: HataskReminder; late: boolean }
	| { type: 'batch'; key: string; kind: 'event' | 'rsvp' | 'todo'; count: number };

function isObject(value: unknown): value is Record<string, unknown> {
	return value != null && typeof value === 'object' && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// ---- 暦（タイムゾーンを持たない日付） ----
// 日付は UTC の 0 時で表す。実行環境のタイムゾーンや夏時間の影響を受けない。

function parseDate(value: unknown): number | null {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
	const time = Date.parse(`${value}T00:00:00Z`);
	// 2026-02-30 のような日付は、解釈できないか、別の日付に変わる
	return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

/** 4桁の年で書けない日付は扱わない */
function formatDate(time: number): string | null {
	if (!Number.isFinite(time) || Math.abs(time) > 8.64e15) return null;
	const date = new Date(time);
	const year = date.getUTCFullYear();
	return year >= 0 && year <= 9999 ? date.toISOString().slice(0, 10) : null;
}

function addMonthsClamped(base: number, months: number): number {
	const date = new Date(base);
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth() + months;
	const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
	return Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay));
}

/** frontend の normalizeRecurrence と同じ基準。不正な項目は、その項目だけ無かったことにする */
function readRecurrence(value: unknown): Recurrence {
	const none: Recurrence = { frequency: 'none', interval: 1, weekdays: [], until: null, count: Infinity };
	if (!isObject(value)) return none;
	const { frequency, weekdays, until } = value;
	if (frequency !== 'daily' && frequency !== 'weekly' && frequency !== 'monthly' && frequency !== 'yearly') {
		return { ...none, count: isPositiveInteger(value.count) ? value.count : Infinity };
	}
	const validWeekdays = frequency === 'weekly' && Array.isArray(weekdays) &&
		weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
		new Set(weekdays).size === weekdays.length;
	return {
		frequency,
		interval: isPositiveInteger(value.interval) ? value.interval : 1,
		weekdays: validWeekdays ? (weekdays as number[]).toSorted((a, b) => a - b) : [],
		until: typeof until === 'string' && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/u.test(until)
			? until.slice(0, 10) : null,
		count: isPositiveInteger(value.count) ? value.count : Infinity,
	};
}

function weeklyDays(base: number, recurrence: Recurrence): number[] {
	return recurrence.weekdays.length > 0 ? recurrence.weekdays : [new Date(base).getUTCDay()];
}

function occurrenceAt(base: number, recurrence: Recurrence, index: number): number {
	if (index <= 0) return base;
	const step = recurrence.interval * index;
	switch (recurrence.frequency) {
		case 'daily': return base + step * DAY_MS;
		case 'monthly': return addMonthsClamped(base, step);
		case 'yearly': return addMonthsClamped(base, step * 12);
		case 'weekly': {
			// 初回は必ず開始日。その週の残りの曜日を使い切ってから、間隔ごとの週（日曜始まり）へ進む
			const days = weeklyDays(base, recurrence);
			const baseDay = new Date(base).getUTCDay();
			const rest = days.filter(day => day > baseDay);
			if (index <= rest.length) return base + (rest[index - 1] - baseDay) * DAY_MS;
			const offset = index - 1 - rest.length;
			const week = Math.floor(offset / days.length) + 1;
			return base + (week * recurrence.interval * 7 + days[offset % days.length] - baseDay) * DAY_MS;
		}
		default: return base;
	}
}

/** from より手前になる見込みの番号。遠い過去からの繰り返しを1回ずつ数えないため */
function estimateIndex(base: number, from: number, recurrence: Recurrence): number {
	if (from <= base) return 0;
	const days = (from - base) / DAY_MS;
	switch (recurrence.frequency) {
		case 'daily': return Math.max(0, Math.floor(days / recurrence.interval) - 1);
		case 'weekly': {
			const perWeek = weeklyDays(base, recurrence).length;
			return Math.max(0, (Math.floor(days / 7 / recurrence.interval) - 2) * perWeek);
		}
		case 'monthly':
		case 'yearly': {
			const a = new Date(base);
			const b = new Date(from);
			const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
			return Math.max(0, Math.floor(months / (recurrence.frequency === 'yearly' ? 12 : 1) / recurrence.interval) - 1);
		}
		default: return 0;
	}
}

/** 開始日が from 以降の回を、早い順に返す */
function* iterateOccurrences(date: unknown, rawRecurrence: unknown, from: string): Generator<string, void> {
	const base = parseDate(date);
	const start = parseDate(from);
	if (base == null || start == null) return;
	const recurrence = readRecurrence(rawRecurrence);
	let index = estimateIndex(base, start, recurrence);
	let previous: string | null = null;
	for (let scanned = 0; scanned < MAX_OCCURRENCES && index < recurrence.count; scanned++, index++) {
		const current = formatDate(occurrenceAt(base, recurrence, index));
		if (current == null || (previous != null && current <= previous)) return;
		// 初回は、終了日が開始日より前でも残す（画面の表示と同じ）
		if (index > 0 && recurrence.until != null && current > recurrence.until) return;
		if (current >= from) yield current;
		if (recurrence.frequency === 'none') return;
		previous = current;
	}
}

/** 開始日が from 以上 to 以下の回 */
export function listHataskOccurrenceDates(date: unknown, recurrence: unknown, from: string, to: string): string[] {
	const dates: string[] = [];
	for (const current of iterateOccurrences(date, recurrence, from)) {
		if (current > to) break;
		dates.push(current);
	}
	return dates;
}

// ---- タイムゾーン ----

const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
	let formatter = formatters.get(timeZone);
	if (formatter == null) {
		formatter = new Intl.DateTimeFormat('en-US', {
			timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
			year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
		});
		formatters.set(timeZone, formatter);
	}
	return formatter;
}

/** きもちリマインダーと同じ設定を使う。未設定・不正なら日本時間（画面の表示と同じ） */
export function getHataskReminderTimeZone(settings: unknown): string {
	const value = isObject(settings) ? settings.moodRemindTimeZone : undefined;
	if (typeof value !== 'string' || value.length === 0 || value.length > 100 || /^[+-]/u.test(value)) return DEFAULT_TIME_ZONE;
	try {
		getFormatter(value);
		return value;
	} catch {
		return DEFAULT_TIME_ZONE;
	}
}

/** その瞬間の現地時刻を、UTC とみなした数値で返す */
function toWallTime(instant: number, timeZone: string): number {
	const parts: Record<string, number> = {};
	for (const { type, value } of getFormatter(timeZone).formatToParts(instant)) parts[type] = Number(value);
	return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

function toLocalDate(instant: number, timeZone: string): string | null {
	return formatDate(toWallTime(instant, timeZone));
}

function parseTime(value: unknown): string | null {
	const match = typeof value === 'string' ? /^((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d)?$/u.exec(value) : null;
	return match == null ? null : match[1];
}

/**
 * 現地の日付と時刻を瞬間へ変える。夏時間で2回ある時刻は先のほう、
 * 存在しない時刻は飛ばされた分だけ後ろ（2:30 → 3:30）。ブラウザの Date と同じ規則。
 */
export function getHataskLocalInstant(date: string, time: string, timeZone: string): number | null {
	const day = parseDate(date);
	const clock = parseTime(time);
	if (day == null || clock == null) return null;
	const wall = day + (Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))) * MINUTE_MS;
	const offsetBefore = toWallTime(wall - DAY_MS, timeZone) - (wall - DAY_MS);
	const offsetAfter = toWallTime(wall + DAY_MS, timeZone) - (wall + DAY_MS);
	const candidates = [wall - offsetBefore, wall - offsetAfter].filter(instant => toWallTime(instant, timeZone) === wall);
	return candidates.length > 0 ? Math.min(...candidates) : wall - offsetBefore;
}

/** 同じ日時を何度も計算しない。繰り返しの予定が多い人の負荷を抑える */
function createInstantResolver(timeZone: string): (date: string, time: string) => number | null {
	const cache = new Map<string, number | null>();
	return (date, time) => {
		const key = `${date}T${time}`;
		const cached = cache.get(key);
		if (cached !== undefined) return cached;
		const instant = getHataskLocalInstant(date, time, timeZone);
		cache.set(key, instant);
		return instant;
	};
}

// ---- 予定 ----

type NotifiableEvent = {
	id: string;
	title: string;
	emoji: string | null;
	date: string;
	recurrence: unknown;
	/** 通知の基準にする時刻 */
	baseTime: string;
	timeStart: string | null;
	timeEnd: string | null;
	timings: { label: string; lead: number }[];
};

function readEvent(value: unknown): NotifiableEvent | null {
	if (!isObject(value) || value.notify !== true || typeof value.archivedAt === 'string') return null;
	// 利用者が削除済みで、共有側の削除が終わるのを待っている予定
	if (value.publicSyncState === 'deleting-local') return null;
	if (typeof value.id !== 'string' || value.id.trim() === '' || typeof value.title !== 'string') return null;
	if (typeof value.date !== 'string' || !Array.isArray(value.notifyTimings)) return null;
	const timings: NotifiableEvent['timings'] = [];
	for (const label of new Set<unknown>(value.notifyTimings)) {
		const lead = typeof label === 'string' ? eventLeadMs.get(label) : undefined;
		if (typeof label === 'string' && lead != null) timings.push({ label, lead });
	}
	if (timings.length === 0) return null;
	const hasTime = value.allDay !== true && typeof value.timeStart === 'string' && value.timeStart !== '';
	const timeStart = hasTime ? parseTime(value.timeStart) : null;
	if (hasTime && timeStart == null) return null;
	return {
		id: value.id,
		title: value.title,
		emoji: typeof value.emoji === 'string' && value.emoji !== '' ? value.emoji : null,
		date: value.date,
		recurrence: value.recurrence,
		baseTime: timeStart ?? DEFAULT_TIME,
		timeStart,
		timeEnd: timeStart == null ? null : parseTime(value.timeEnd),
		timings,
	};
}

function readItems<T>(value: unknown, read: (item: unknown) => T | null): T[] {
	if (!Array.isArray(value)) return [];
	const items: T[] = [];
	for (const item of value) {
		const result = read(item);
		if (result != null) items.push(result);
	}
	return items;
}

/** after より後、until 以前に届くはずの予定の通知。早い順 */
export function collectHataskEventReminders(events: unknown, timeZone: string, after: number, until: number, source: HataskEventReminder['source'] = 'event'): HataskEventReminder[] {
	// 最も早い通知でも24時間前。それより古い通知の予定は、もう始まっている
	const lower = Math.max(after, until - MAX_LEAD_MS);
	const from = toLocalDate(lower - DAY_MS, timeZone);
	const to = toLocalDate(until + MAX_LEAD_MS + DAY_MS, timeZone);
	if (from == null || to == null) return [];
	const resolve = createInstantResolver(timeZone);
	const reminders: HataskEventReminder[] = [];
	for (const event of readItems(events, readEvent)) {
		for (const date of iterateOccurrences(event.date, event.recurrence, from)) {
			if (date > to) break;
			const startAt = resolve(date, event.baseTime);
			if (startAt == null) continue;
			for (const { label: timing, lead } of event.timings) {
				const fireAt = startAt - lead;
				if (fireAt <= lower || fireAt > until) continue;
				reminders.push({
					kind: 'event', source, key: `hatask-${source}:${event.id}:${date}T${event.baseTime}:${timing}`, fireAt, startAt,
					eventId: event.id, title: event.title, emoji: event.emoji, timing, date,
					timeStart: event.timeStart, timeEnd: event.timeEnd,
				});
			}
		}
	}
	return sortReminders(reminders);
}

/** after より後で、最初に予定の通知が来る時刻 */
export function getNextHataskEventReminderAt(events: unknown, timeZone: string, after: number): number | null {
	const from = toLocalDate(after - DAY_MS, timeZone);
	if (from == null) return null;
	const resolve = createInstantResolver(timeZone);
	let next: number | null = null;
	for (const event of readItems(events, readEvent)) {
		const pending = new Set(event.timings);
		for (const date of iterateOccurrences(event.date, event.recurrence, from)) {
			const startAt = resolve(date, event.baseTime);
			if (startAt == null) continue;
			for (const timing of pending) {
				const fireAt = startAt - timing.lead;
				if (fireAt <= after) continue;
				pending.delete(timing);
				if (next == null || fireAt < next) next = fireAt;
			}
			// これより後の回は、どのタイミングでも今の候補より早くならない
			if (pending.size === 0 || (next != null && startAt - MAX_LEAD_MS >= next)) break;
		}
	}
	return next;
}

// ---- 参加する共有予定 ----

/** 共有予定には通知タイミングの項目がない。1日前と30分前に届ける */
const rsvpTimings = ['1日前', '30分前'];

export type HataskRsvpEvent = {
	id: string;
	ownerId: string;
	title: string;
	emoji: string;
	date: string;
	timeStart: string;
	timeEnd: string;
	allDay: boolean;
	/** 公開範囲・ミュートなどで、今は届けられないものは false */
	deliverable: boolean;
};

/** 初期オン */
export function isHataskRsvpReminderEnabled(settings: unknown): boolean {
	return !isObject(settings) || settings.rsvpRemind !== false;
}

/** 共有予定の時刻は主催者の地域の時刻。主催者ごとに分ける */
function groupRsvpEvents(events: readonly HataskRsvpEvent[], timeZones: ReadonlyMap<string, string>): Map<string, unknown[]> {
	const groups = new Map<string, unknown[]>();
	for (const event of events) {
		const timeZone = timeZones.get(event.ownerId) ?? DEFAULT_TIME_ZONE;
		const group = groups.get(timeZone) ?? [];
		group.push({ ...event, notify: true, notifyTimings: rsvpTimings });
		groups.set(timeZone, group);
	}
	return groups;
}

export function collectHataskRsvpReminders(events: readonly HataskRsvpEvent[], timeZones: ReadonlyMap<string, string>, after: number, until: number): HataskEventReminder[] {
	return sortReminders([...groupRsvpEvents(events.filter(event => event.deliverable), timeZones)]
		.flatMap(([timeZone, group]) => collectHataskEventReminders(group, timeZone, after, until, 'rsvp')));
}

/** 今は届けられない予定も含めて数える。公開範囲やミュートが戻ったときに、調べ直すきっかけを失わないため */
export function getNextHataskRsvpReminderAt(events: readonly HataskRsvpEvent[], timeZones: ReadonlyMap<string, string>, after: number): number | null {
	const times = [...groupRsvpEvents(events, timeZones)]
		.map(([timeZone, group]) => getNextHataskEventReminderAt(group, timeZone, after))
		.filter(time => time != null);
	return times.length > 0 ? Math.min(...times) : null;
}

// ---- ToDo ----

type DueTodo = { id: string; text: string; due: string; time: string | null };

export function isHataskTodoReminderEnabled(settings: unknown): boolean {
	return isObject(settings) && settings.todoRemind === true;
}

function readTodo(value: unknown): DueTodo | null {
	if (!isObject(value) || value.done === true || typeof value.archivedAt === 'string') return null;
	if (typeof value.id !== 'string' || value.id.trim() === '' || typeof value.text !== 'string') return null;
	if (typeof value.due !== 'string' || parseDate(value.due) == null) return null;
	const hasTime = typeof value.time === 'string' && value.time !== '';
	const time = hasTime ? parseTime(value.time) : null;
	if (hasTime && time == null) return null;
	return { id: value.id, text: value.text, due: value.due, time };
}

/** after より後、until 以前に届くはずの ToDo の通知。早い順。設定がオンかどうかは呼び出し側で確かめる */
export function collectHataskTodoReminders(todos: unknown, timeZone: string, after: number, until: number): (HataskTodoReminder | HataskTodoDayReminder)[] {
	const lower = Math.max(after, until - TODO_CATCH_UP_MS);
	const from = toLocalDate(lower - DAY_MS, timeZone);
	const to = toLocalDate(until + DAY_MS, timeZone);
	if (from == null || to == null) return [];
	const resolve = createInstantResolver(timeZone);
	const reminders: (HataskTodoReminder | HataskTodoDayReminder)[] = [];
	const days = new Map<string, HataskTodoDayReminder>();
	for (const todo of readItems(todos, readTodo)) {
		if (todo.due < from || todo.due > to) continue;
		const fireAt = resolve(todo.due, todo.time ?? DEFAULT_TIME);
		if (fireAt == null || fireAt <= lower || fireAt > until) continue;
		if (todo.time != null) {
			reminders.push({ kind: 'todo', key: `hatask-todo:${todo.id}:${todo.due}T${todo.time}`, fireAt, todoId: todo.id, text: todo.text, date: todo.due, time: todo.time });
			continue;
		}
		let day = days.get(todo.due);
		if (day == null) {
			day = { kind: 'todo-day', key: `hatask-todo-day:${todo.due}`, fireAt, date: todo.due, count: 0, texts: [] };
			days.set(todo.due, day);
			reminders.push(day);
		}
		day.count++;
		if (day.texts.length < DAY_TODO_TEXTS) day.texts.push(todo.text);
	}
	return sortReminders(reminders);
}

/** after より後で、最初に ToDo の通知が来る時刻。設定がオンかどうかは呼び出し側で確かめる */
export function getNextHataskTodoReminderAt(todos: unknown, timeZone: string, after: number): number | null {
	const from = toLocalDate(after - DAY_MS, timeZone);
	if (from == null) return null;
	const resolve = createInstantResolver(timeZone);
	let next: number | null = null;
	for (const todo of readItems(todos, readTodo)) {
		if (todo.due < from) continue;
		const fireAt = resolve(todo.due, todo.time ?? DEFAULT_TIME);
		if (fireAt != null && fireAt > after && (next == null || fireAt < next)) next = fireAt;
	}
	return next;
}

// ---- 配信 ----

function sortReminders<T extends HataskReminder>(reminders: T[]): T[] {
	return reminders.sort((a, b) => a.fireAt - b.fireAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

function isStale(reminder: HataskReminder, now: number): boolean {
	return reminder.kind === 'event' ? reminder.startAt <= now : now - reminder.fireAt >= TODO_CATCH_UP_MS;
}

/** 集めた通知から、now に実際に届けるものを決める */
export function planHataskReminderDeliveries(reminders: readonly HataskReminder[], now: number): HataskReminderDelivery[] {
	const groups = new Map<string, { kind: 'event' | 'rsvp' | 'todo'; items: HataskReminder[] }>();
	for (const reminder of sortReminders([...reminders])) {
		const kind = reminder.kind === 'event' ? reminder.source : 'todo' as const;
		const key = `hatask-batch:${kind}:${Math.floor(reminder.fireAt / MINUTE_MS)}`;
		const group = groups.get(key);
		if (group == null) groups.set(key, { kind, items: [reminder] });
		else group.items.push(reminder);
	}

	const deliveries: HataskReminderDelivery[] = [];
	const eventDeliveries = new Map<string, number>();
	for (const [key, { kind, items }] of groups) {
		const live = items.filter(item => !isStale(item, now));
		if (live.length === 0) continue;
		// まとめるかどうかは古いものを除く前の件数で決める。再実行までに1件古くなっただけで、
		// まとめ通知の後に個別の通知が届くのを防ぐ
		if (items.length >= BATCH_SIZE) {
			deliveries.push({ type: 'batch', key, kind, count: live.length });
			continue;
		}
		for (const reminder of live) {
			const delivery = { type: 'single' as const, key: reminder.key, reminder, late: reminder.kind === 'event' && now - reminder.fireAt >= LATE_MS };
			if (reminder.kind !== 'event') {
				deliveries.push(delivery);
				continue;
			}
			// 同じ回の複数のタイミングが一度に来たら、最も新しい1件だけにする
			const occurrence = JSON.stringify([reminder.source, reminder.eventId, reminder.date]);
			const earlier = eventDeliveries.get(occurrence);
			if (earlier == null) eventDeliveries.set(occurrence, deliveries.push(delivery) - 1);
			else deliveries[earlier] = delivery;
		}
	}
	return deliveries;
}
