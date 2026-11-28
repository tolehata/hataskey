/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { journalLocalDateTime } from './hatask-journal.js';
import { MOOD_TAGS, moodTags } from './hatask-mood-tags.js';
import type { HataskJournalEntry } from './hatask-journal.js';

export type MoodPeriod = 'week' | 'month' | 'year';

export function periodStart(date: string, period: MoodPeriod, weekStart: 'mon' | 'sun'): string {
	const day = new Date(date + 'T12:00:00');
	if (period === 'week') day.setDate(day.getDate() - ((day.getDay() + (weekStart === 'mon' ? 6 : 0)) % 7));
	else if (period === 'month') day.setDate(1);
	else day.setMonth(0, 1);
	return journalLocalDateTime(day).date;
}

/** start is aligned to the first day of its period, so month lengths cannot cause overflow. */
export function shiftPeriod(start: string, unit: MoodPeriod, delta: number): string {
	const date = new Date(start + 'T12:00:00');
	if (unit === 'week') date.setDate(date.getDate() + 7 * delta);
	else if (unit === 'month') date.setMonth(date.getMonth() + delta);
	else date.setFullYear(date.getFullYear() + delta);
	return journalLocalDateTime(date).date;
}

export function distribution(rows: HataskJournalEntry[]) {
	const counts = [0, 0, 0, 0, 0];
	let sum = 0;
	for (const row of rows) {
		const level = Number(row.level);
		counts[level - 1]++;
		sum += level;
	}
	return { counts, total: rows.length, mean: rows.length ? sum / rows.length : 0, high: rows.length ? (counts[3] + counts[4]) / rows.length : 0 };
}

export type MoodDistribution = ReturnType<typeof distribution>;

function timeSlot(time: string): number {
	const match = /^(\d{1,2}):(\d{1,2})$/u.exec(time);
	if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return -1;
	const hour = Number(match[1]);
	if (hour < 6 || hour >= 22) return 3;
	if (hour < 11) return 0;
	return hour < 17 ? 1 : 2;
}

/** rows have already passed isJournalEntry(..., 'mood') in the journal. */
export function summarizeMoods(rows: HataskJournalEntry[], previous: HataskJournalEntry[]) {
	const bySlot = Array.from({ length: 4 }, (): HataskJournalEntry[] => []);
	const byWeekday = Array.from({ length: 7 }, (): HataskJournalEntry[] => []);
	const byCell = byWeekday.map(() => bySlot.map((): HataskJournalEntry[] => []));
	const byDay = new Map<string, { count: number; min: number; max: number }>();
	const tagged: HataskJournalEntry[] = [];
	const groups = new Map<string, HataskJournalEntry[]>();
	for (const row of rows) {
		const slot = timeSlot(row.time);
		const weekday = new Date(row.date + 'T12:00:00').getDay();
		byWeekday[weekday].push(row);
		if (slot >= 0) {
			bySlot[slot].push(row);
			byCell[weekday][slot].push(row);
		}
		const level = Number(row.level);
		const day = byDay.get(row.date) ?? { count: 0, min: level, max: level };
		day.count++;
		day.min = Math.min(day.min, level);
		day.max = Math.max(day.max, level);
		byDay.set(row.date, day);
		const ids = moodTags(row.tags);
		if (ids.length) tagged.push(row);
		for (const id of ids) {
			const group = groups.get(id);
			if (group) group.push(row);
			else groups.set(id, [row]);
		}
	}
	const previousCounts = new Map<string, number>();
	for (const row of previous) {
		for (const id of moodTags(row.tags)) previousCounts.set(id, (previousCounts.get(id) ?? 0) + 1);
	}
	const baseline = distribution(tagged);
	const tags = MOOD_TAGS.map(tag => {
		const dist = distribution(groups.get(tag.id) ?? []);
		return { tag, dist, difference: dist.mean - baseline.mean, change: dist.total - (previousCounts.get(tag.id) ?? 0) };
	}).filter(group => group.dist.total > 0).sort((a, b) => b.dist.total - a.dist.total);
	const swings = [0, 0, 0, 0];
	for (const day of byDay.values()) {
		if (day.count >= 2) swings[Math.min(3, day.max - day.min)]++;
	}
	return {
		total: distribution(rows), previous: distribution(previous), days: byDay.size,
		previousDays: new Set(previous.map(row => row.date)).size,
		slots: bySlot.map(distribution), weekdays: byWeekday.map(distribution),
		heat: byCell.map(cells => cells.map(distribution)), swings, tags, baseline, untagged: rows.length - tagged.length,
	};
}
