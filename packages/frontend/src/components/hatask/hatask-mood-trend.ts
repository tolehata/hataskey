/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataskJournalEntry } from '@/utility/hatask-journal.js';

export type MoodPeriod = 'week' | 'month' | 'year';
const dayMilliseconds = 86_400_000;

// Journal dates are civil dates. UTC arithmetic keeps a day exactly one unit across DST changes.
export function shiftMoodDate(date: string, offset: number): string {
	return new Date(Date.parse(date + 'T00:00:00Z') + offset * dayMilliseconds).toISOString().slice(0, 10);
}

function timeOrder(value: string): number {
	const match = /^(\d{1,2}):(\d{1,2})$/u.exec(value);
	if (match === null || Number(match[1]) > 23 || Number(match[2]) > 59) return Infinity;
	return Number(match[1]) * 60 + Number(match[2]);
}

export function buildMoodTrendDays(
	start: string, period: MoodPeriod, entries: readonly HataskJournalEntry[],
	entryHistory: readonly HataskJournalEntry[], today: string,
) {
	const first = new Date(start + 'T00:00:00Z');
	const next = new Date(first);
	if (period === 'week') next.setUTCDate(next.getUTCDate() + 7);
	else if (period === 'month') next.setUTCMonth(next.getUTCMonth() + 1);
	else next.setUTCFullYear(next.getUTCFullYear() + 1);
	const grouped = new Map<string, HataskJournalEntry[]>();
	for (const entry of entries) {
		const rows = grouped.get(entry.date);
		if (rows) rows.push(entry);
		else grouped.set(entry.date, [entry]);
	}

	const days = Array.from({ length: (next.getTime() - first.getTime()) / dayMilliseconds }, (_, index) => {
		const date = shiftMoodDate(start, index);
		const rows = grouped.get(date) ?? [];
		rows.sort((a, b) => timeOrder(a.time) - timeOrder(b.time) || a.time.localeCompare(b.time));
		const sum = rows.reduce((total, entry) => total + Number(entry.level), 0);
		const average = rows.length ? sum / rows.length : null;
		return { date, day: Number(date.slice(8)), weekday: (first.getUTCDay() + index) % 7, rows, sum, average, rolling: null as number | null };
	});
	if (period !== 'month') return days;

	const windowStart = shiftMoodDate(start, -6);
	const totals = new Map<string, { count: number; sum: number }>();
	for (const entry of entryHistory) {
		if (entry.date < windowStart || entry.date >= start) continue;
		const bucket = totals.get(entry.date) ?? { count: 0, sum: 0 };
		bucket.count++;
		bucket.sum += Number(entry.level);
		totals.set(entry.date, bucket);
	}
	for (const day of days) {
		totals.set(day.date, { count: day.rows.length, sum: day.sum });
		if (day.date > today) continue;
		let count = 0;
		let sum = 0;
		for (let offset = -6; offset <= 0; offset++) {
			const bucket = totals.get(shiftMoodDate(day.date, offset));
			if (!bucket) continue;
			count += bucket.count;
			sum += bucket.sum;
		}
		if (count >= 5) day.rolling = sum / count;
	}
	return days;
}

export type MoodTrendDay = ReturnType<typeof buildMoodTrendDays>[number];

export function moodLinePath(points: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
	let connected = false;
	return points.map((point, index) => {
		if (point === null) { connected = false; return ''; }
		const command = connected ? 'L' : 'M';
		connected = true;
		return command + x(index).toFixed(2) + ' ' + y(point).toFixed(2);
	}).join('');
}
