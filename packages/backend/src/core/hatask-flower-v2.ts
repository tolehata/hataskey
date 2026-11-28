import { parseRfc3339Date } from '@/misc/parse-rfc3339-date.js';
import type { HataskFlowerSeason } from '@/misc/hatask-flower-catalog.js';
import type { EntityManager } from 'typeorm';

/** Acquire before planner/flower row locks or writes that run the moderation trigger. */
export async function lockHataskFlowerWallet(manager: Pick<EntityManager, 'query'>, userId: string): Promise<void> {
	await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hatask-flower:${userId}`]);
}

export const DEFAULT_FLOWER_RULES = { todoMinAgeMinutes: 30, todoMinLength: 3, hatadyGapSeconds: 60, pourMinutes: 120, todoCap: 5, hatadyCap: 10, loginCap: 1, festivalGoal: 1000 };
export function normalizeFlowerTodoTitle(title: string): string { return title.normalize('NFKC').replace(/\s/gu, '').toLowerCase(); }
export function flowerSeason(now: Date): HataskFlowerSeason {
	const month = new Date(now.getTime() + 9 * 3600000).getUTCMonth();
	return month >= 2 && month <= 4 ? 'spring' : month >= 5 && month <= 7 ? 'summer' : month >= 8 && month <= 10 ? 'autumn' : 'winter';
}
export type FestivalBoost = { multiplier: number; startsAt: string; endsAt: string };

export class FestivalBoostError extends Error {
	constructor(public readonly reason: 'closed' | 'invalidBoost') {
		super(reason);
	}
}

export function normalizeFestivalBoost(boost: FestivalBoost, season: { startsAt: Date; endsAt: Date }, now: Date): FestivalBoost {
	const startsAt = parseRfc3339Date(boost.startsAt);
	const endsAt = parseRfc3339Date(boost.endsAt);
	if (!Number.isInteger(boost.multiplier) || boost.multiplier < 2 || boost.multiplier > 100000 ||
		startsAt == null || endsAt == null || startsAt < season.startsAt || endsAt > season.endsAt || startsAt >= endsAt || endsAt <= now) {
		throw new FestivalBoostError('invalidBoost');
	}
	return { multiplier: boost.multiplier, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
}

// 旗鯖fork(2026-11-28 利用者の指示): 花まつりの開催期間と目標数を、管理画面から変えられるようにする（期間が終わったあとでも、延ばして続けられる）。
export const FESTIVAL_GOAL_MAX = 100000;
export type FestivalSchedule = { startsAt: string; endsAt: string; goal: number };

export class FestivalScheduleError extends Error {
	constructor(public readonly reason: 'closed' | 'invalidSchedule') {
		super(reason);
	}
}

/**
 * 開催期間（開始 < 終了）と目標数（1〜10万。もう集まった数より大きいこと）を確かめる。
 * 終了を過去にすること（早く終える）も、終わった祭りの終了を先へ延ばすこと（続ける）もできる。満開にするのは水やりだけ。
 */
export function normalizeFestivalSchedule(schedule: FestivalSchedule, festival: { total: number }): { startsAt: Date; endsAt: Date; goal: number } {
	const startsAt = parseRfc3339Date(schedule.startsAt);
	const endsAt = parseRfc3339Date(schedule.endsAt);
	if (startsAt == null || endsAt == null || startsAt >= endsAt ||
		!Number.isInteger(schedule.goal) || schedule.goal < 1 || schedule.goal > FESTIVAL_GOAL_MAX || schedule.goal <= festival.total) {
		throw new FestivalScheduleError('invalidSchedule');
	}
	return { startsAt, endsAt, goal: schedule.goal };
}

export function festivalPourTotal(total: number, goal: number, boost: FestivalBoost | null, now: Date): number {
	const active = boost != null && Date.parse(boost.startsAt) <= now.getTime() && now.getTime() < Date.parse(boost.endsAt);
	return Math.min(goal, total + (active ? boost.multiplier : 1));
}

export function flowerDay(now: Date, timezone?: string | null): string {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
	return ['year', 'month', 'day'].map(t => parts.find(p => p.type === t)!.value).join('-');
}
/** Find the next local calendar boundary, including 23/25 hour DST days. */
export function flowerResetAt(now: Date, timezone?: string | null): string {
	const day = flowerDay(now, timezone); let low = now.getTime(), high = low + 27 * 3600000;
	while (high - low > 1) { const mid = Math.floor((low + high) / 2); if (flowerDay(new Date(mid), timezone) === day) low = mid; else high = mid; }
	return new Date(high).toISOString();
}
