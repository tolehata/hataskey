/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parseRfc3339Date } from '@/misc/parse-rfc3339-date.js';

// Recap の時刻は、すべてこの時間帯で切る。サーバーには時間帯の設定が無く、Node は UTC で動くため、
// Hatask の通知の既定（misc/hatask-reminder.ts）と同じ時間帯に固定する。charts の 1 時間の区切りともそろう。
export const HATASK_RECAP_TIME_ZONE = 'Asia/Tokyo';
// Recap の形を変えるとき（来年に機能・称号・数字を足すなど）は、この数を上げる。全体の数字の Redis の鍵にも入る。
export const HATASK_RECAP_VERSION = 1;
// 使った機能のキー。並びは、日数が同じときの順。足すときは後ろに足す。
export const HATASK_RECAP_FEATURE_KEYS = ['todo', 'cal', 'mood', 'meal', 'hatady', 'garden', 'recipe', 'hatafeed'] as const;
export type HataskRecapFeatureKey = typeof HATASK_RECAP_FEATURE_KEYS[number];
export const HATASK_RECAP_TITLE_IDS = ['utage', 'flower', 'bookworm', 'study', 'todo', 'emoji', 'issue', 'explorer', 'attendance', 'reactor', 'popular', 'talker', 'spreader', 'weekend', 'night', 'morning', 'daytime', 'evening', 'newcomer', 'mypace'] as const;
export type HataskRecapTitleId = typeof HATASK_RECAP_TITLE_IDS[number];
export type HataskRecapTitle = { id: HataskRecapTitleId; value: number | null };

export type HataskRecapSettings = { startsAt: string; endsAt: string; year: number };
export type HataskRecapRange = { start: Date; end: Date };
/** month は 1–12、hour は 0–23、isoDow は 1（月）–7（日）。notes はリノートを除いた数。 */
export type HataskRecapNoteBucket = { month: number; hour: number; isoDow: number; notes: number; renotes: number; replies: number };
/** months は 12 個、hours は 24 個。 */
export type HataskRecapNotes = { total: number; renotes: number; replies: number; months: number[]; hours: number[]; weekend: number };
export type HataskRecapReactionCount = { reaction: string; count: number };
export type HataskRecapFeature = { key: HataskRecapFeatureKey; days: number };

export type HataskRecapGlobal = {
	version: typeof HATASK_RECAP_VERSION; year: number; computedAt: string; until: string;
	notes: { total: number; months: number[]; hours: number[] };
	activePeak: { count: number; at: string | null; hours: number[] };
	reactions: HataskRecapReactionCount[];
	utage: { succeeded: number; failed: number };
	flowers: { harvested: number; drops: number; festivalsBloomed: number };
	newcomers: number;
};
export type HataskRecapPersonal = {
	version: typeof HATASK_RECAP_VERSION; year: number; until: string; registeredAt: string; registeredThisYear: boolean;
	notes: HataskRecapNotes;
	reactions: { given: number; top: HataskRecapReactionCount | null; received: number };
	utage: { succeeded: number; failed: number; blocked: number };
	features: HataskRecapFeature[];
	todosDone: number;
	flowers: { harvested: number; species: number; drops: number; dropsFestival: number };
	login: { days: number; longestStreak: number; countedDays: number };
	hatady: { minutes: number; booksFinished: number };
	together: { issues: number; issuesSolved: number; emojiRequests: number; emojiApproved: number };
	title: HataskRecapTitle;
};

export class HataskRecapSettingsError extends Error {
	constructor() {
		super('invalidSettings');
		this.name = 'HataskRecapSettingsError';
	}
}

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const DAY_MS = 24 * 60 * 60 * 1000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
	let f = formatters.get(timeZone);
	if (!f) {
		f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
		formatters.set(timeZone, f);
	}
	return f;
}

function zonedParts(date: Date, timeZone: string) {
	const parts: Record<string, number> = {};
	for (const p of formatter(timeZone).formatToParts(date)) {
		if (p.type !== 'literal') parts[p.type] = Number(p.value);
	}
	return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}

/** その時間帯の壁時計の時刻と UTC の差（ミリ秒）。 */
function zoneOffset(time: number, timeZone: string): number {
	const p = zonedParts(new Date(time), timeZone);
	const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return wall - (time - (time % 1000 + 1000) % 1000);
}

function pad(n: number, width = 2): string {
	return String(n).padStart(width, '0');
}

function dayNumber(dateKey: string): number {
	const [y, m, d] = dateKey.split('-').map(Number);
	return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** 'YYYY-MM-DD' の、その時間帯の 0:00。 */
export function hataskRecapZonedMidnight(dateKey: string, timeZone: string = HATASK_RECAP_TIME_ZONE): Date {
	const [y, m, d] = dateKey.split('-').map(Number);
	const guess = Date.UTC(y, m - 1, d);
	// ずれの変わり目に備えて、求めた時刻のずれでもう 1 度合わせる
	let time = guess - zoneOffset(guess, timeZone);
	time = guess - zoneOffset(time, timeZone);
	return new Date(time);
}

/** その時間帯の日付（'YYYY-MM-DD'）。 */
export function hataskRecapDateKey(date: Date, timeZone: string = HATASK_RECAP_TIME_ZONE): string {
	const p = zonedParts(date, timeZone);
	return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** 対象の年の 1/1 0:00 から、作った時刻まで。翌年の 1/1 0:00 で止める。 */
export function hataskRecapRange(year: number, now: Date, timeZone: string = HATASK_RECAP_TIME_ZONE): HataskRecapRange {
	const start = hataskRecapZonedMidnight(`${pad(year, 4)}-01-01`, timeZone);
	const next = hataskRecapZonedMidnight(`${pad(year + 1, 4)}-01-01`, timeZone);
	const end = Math.max(start.getTime(), Math.min(now.getTime(), next.getTime()));
	return { start, end: new Date(end) };
}

/** 範囲の最初の日と最後の日（どちらも含む）。範囲が空なら null。 */
function rangeDays(range: HataskRecapRange, timeZone: string): { first: string; last: string } | null {
	if (range.end.getTime() <= range.start.getTime()) return null;
	return { first: hataskRecapDateKey(range.start, timeZone), last: hataskRecapDateKey(new Date(range.end.getTime() - 1), timeZone) };
}

function inRange(time: number, range: HataskRecapRange): boolean {
	return time >= range.start.getTime() && time < range.end.getTime();
}

export function validateHataskRecapSettings(input: { startsAt: string | null; endsAt: string | null; year: number | null }): HataskRecapSettings | null {
	if (input.startsAt === null && input.endsAt === null && input.year === null) return null;
	if (input.startsAt === null || input.endsAt === null || input.year === null) throw new HataskRecapSettingsError();
	const startsAt = typeof input.startsAt === 'string' ? parseRfc3339Date(input.startsAt) : null;
	const endsAt = typeof input.endsAt === 'string' ? parseRfc3339Date(input.endsAt) : null;
	const year = input.year;
	if (!startsAt || !endsAt || startsAt.getTime() >= endsAt.getTime()) throw new HataskRecapSettingsError();
	if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) throw new HataskRecapSettingsError();
	// まだ来ていない年の期間は開けない（年明けに前の年の期間を開くのはよい）
	if (startsAt.getTime() < hataskRecapZonedMidnight(`${pad(year, 4)}-01-01`).getTime()) throw new HataskRecapSettingsError();
	return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), year };
}

/** 保存された設定を読む。壊れていれば null（投げない）。 */
export function normalizeHataskRecapSettings(value: unknown): HataskRecapSettings | null {
	if (value === null || typeof value !== 'object') return null;
	const v = value as Record<string, unknown>;
	if (typeof v.startsAt !== 'string' || typeof v.endsAt !== 'string' || typeof v.year !== 'number') return null;
	try {
		return validateHataskRecapSettings({ startsAt: v.startsAt, endsAt: v.endsAt, year: v.year });
	} catch {
		return null;
	}
}

/** 始まりは含み、終わりは含まない。 */
export function isHataskRecapActive(settings: HataskRecapSettings | null, now: Date): boolean {
	if (!settings) return false;
	const t = now.getTime();
	return Date.parse(settings.startsAt) <= t && t < Date.parse(settings.endsAt);
}

export function foldHataskRecapNotes(rows: HataskRecapNoteBucket[]): HataskRecapNotes {
	const result: HataskRecapNotes = { total: 0, renotes: 0, replies: 0, months: Array(12).fill(0), hours: Array(24).fill(0), weekend: 0 };
	for (const row of rows) {
		const notes = Number(row.notes) || 0;
		result.total += notes;
		result.renotes += Number(row.renotes) || 0;
		result.replies += Number(row.replies) || 0;
		if (row.month >= 1 && row.month <= 12) result.months[row.month - 1] += notes;
		if (row.hour >= 0 && row.hour <= 23) result.hours[row.hour] += notes;
		if (row.isoDow === 6 || row.isoDow === 7) result.weekend += notes;
	}
	return result;
}

/** user_profile.loggedInDates の 'Y/M/D'（0 で埋めない）を 'YYYY-MM-DD' に直す。 */
function loginDateKey(value: string): string | null {
	const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(value);
	if (!match) return null;
	const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
	if (m < 1 || m > 12 || d < 1 || d > 31) return null;
	return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function hataskRecapLoginStats(loggedInDates: readonly string[], range: HataskRecapRange, registeredAt: Date, timeZone: string = HATASK_RECAP_TIME_ZONE): { days: number; longestStreak: number; countedDays: number } {
	const span = rangeDays(range, timeZone);
	if (!span) return { days: 0, longestStreak: 0, countedDays: 0 };
	// 登録した日から数える。サーバーはログインの日を UTC の日付で残すので、朝に登録した人には登録の前の日の鍵があることがある
	const registered = hataskRecapDateKey(registeredAt, timeZone);
	const from = registered > span.first ? registered : span.first;
	const keys = new Set<string>();
	for (const value of loggedInDates) {
		const key = typeof value === 'string' ? loginDateKey(value) : null;
		if (key && key >= from && key <= span.last) keys.add(key);
	}
	const sorted = [...keys].map(dayNumber).sort((a, b) => a - b);
	let longestStreak = 0;
	let streak = 0;
	for (let i = 0; i < sorted.length; i++) {
		streak = i > 0 && sorted[i] - sorted[i - 1] === 1 ? streak + 1 : 1;
		longestStreak = Math.max(longestStreak, streak);
	}
	const countedDays = Math.max(0, dayNumber(span.last) - dayNumber(from) + 1);
	return { days: keys.size, longestStreak, countedDays };
}

function readTime(value: unknown): number | null {
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	if (typeof value === 'string') {
		const time = Date.parse(value);
		return Number.isFinite(time) ? time : null;
	}
	return null;
}

/**
 * 同じ鍵の行がいくつもあるとき、予定帳の画面（hatask/planner/_shared.ts の mergePlannerRows）と同じく、
 * id ごとに新しい行の値で混ぜる。rows は古い順。id の無い項目は、中身が同じものを 1 つにする。
 */
function mergeRegistryRows(rows: readonly unknown[]): Record<string, unknown>[] {
	const identified = new Map<string, Record<string, unknown>>();
	const anonymous = new Map<string, Record<string, unknown>>();
	for (const value of rows) {
		if (!Array.isArray(value)) continue;
		for (const entry of value) {
			if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
			const item = entry as Record<string, unknown>;
			if (typeof item.id === 'string' && item.id.length > 0) {
				identified.set(item.id, { ...(identified.get(item.id) ?? {}), ...item });
			} else {
				anonymous.set(JSON.stringify(item), item);
			}
		}
	}
	return [...identified.values(), ...anonymous.values()];
}

/**
 * Hatask の registry（todos・events・moods・meals）から、片付けた ToDo の数と、記録がある日を出す。気分・食事は date だけを読む。
 * items は古い順（updatedAt・id の昇順）。同じ鍵の行は混ぜて読む。
 */
export function hataskRecapRegistryStats(items: readonly { key: string; value: unknown }[], range: HataskRecapRange, timeZone: string = HATASK_RECAP_TIME_ZONE): { todosDone: number; days: Record<'todo' | 'cal' | 'mood' | 'meal', string[]> } {
	const days = { todo: new Set<string>(), cal: new Set<string>(), mood: new Set<string>(), meal: new Set<string>() };
	let todosDone = 0;
	const span = rangeDays(range, timeZone);
	const addTime = (set: Set<string>, value: unknown) => {
		const time = readTime(value);
		if (time !== null && inRange(time, range)) set.add(hataskRecapDateKey(new Date(time), timeZone));
	};
	const byKey = new Map<string, unknown[]>();
	for (const item of items) byKey.set(item.key, [...(byKey.get(item.key) ?? []), item.value]);
	for (const [key, rows] of byKey) {
		for (const e of mergeRegistryRows(rows)) {
			if (key === 'todos') {
				addTime(days.todo, e.createdAt);
				if (e.done === true && typeof e.doneAt === 'string') {
					const time = readTime(e.doneAt);
					if (time !== null && inRange(time, range)) {
						todosDone++;
						days.todo.add(hataskRecapDateKey(new Date(time), timeZone));
					}
				}
			} else if (key === 'events') {
				addTime(days.cal, e.createdAt);
			} else if ((key === 'moods' || key === 'meals') && span) {
				const date = e.date;
				if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= span.first && date <= span.last) {
					(key === 'moods' ? days.mood : days.meal).add(date);
				}
			}
		}
	}
	return {
		todosDone,
		days: { todo: [...days.todo].sort(), cal: [...days.cal].sort(), mood: [...days.mood].sort(), meal: [...days.meal].sort() },
	};
}

/** ':name:' と ':name@.:'（ローカルのカスタム絵文字）は name、ほかは null。 */
export function hataskRecapCustomEmojiName(reaction: string): string | null {
	const match = /^:([^:@\s]+)(?:@\.)?:$/.exec(reaction);
	return match ? match[1] : null;
}

/** Unicode の絵文字と、今あるローカルのカスタム絵文字だけを残し、多い順に並べる。同じ数なら文字列の小さい順。 */
export function hataskRecapTopReactions(rows: readonly HataskRecapReactionCount[], localEmojiNames: ReadonlySet<string>, limit: number): HataskRecapReactionCount[] {
	const counts = new Map<string, number>();
	for (const row of rows) {
		let key: string;
		if (row.reaction.startsWith(':')) {
			const name = hataskRecapCustomEmojiName(row.reaction);
			if (name === null || !localEmojiNames.has(name)) continue;
			key = `:${name}:`;
		} else {
			key = row.reaction;
		}
		counts.set(key, (counts.get(key) ?? 0) + (Number(row.count) || 0));
	}
	return [...counts]
		.map(([reaction, count]) => ({ reaction, count }))
		.filter(r => r.count > 0)
		.sort((a, b) => b.count - a.count || (a.reaction < b.reaction ? -1 : a.reaction > b.reaction ? 1 : 0))
		.slice(0, Math.max(0, limit));
}

/** 使った日数の多い順。同じならキーの順。0 日の機能は入れない。 */
export function buildHataskRecapFeatures(days: Partial<Record<HataskRecapFeatureKey, Iterable<string>>>): HataskRecapFeature[] {
	return HATASK_RECAP_FEATURE_KEYS
		.map(key => ({ key, days: new Set(days[key] ?? []).size }))
		.filter(f => f.days > 0)
		.sort((a, b) => b.days - a.days);
}
