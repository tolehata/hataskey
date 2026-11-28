/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import { buildMoodTrendDays, moodLinePath } from './hatask-mood-trend.js';

function record(date: string, level: number, time = '08:00') {
	return { id: date + '-' + time, date, level, time };
}

describe('Hatask mood trend', () => {
	test('weights each record in the seven civil days, including the previous month, and suppresses sparse or future estimates', () => {
		const before = [
			record('2026-10-25', 1), // Outside the November 1 window.
			record('2026-10-26', 5), record('2026-10-26', 5, '09:00'),
			record('2026-10-30', 5), record('2026-10-31', 5),
		];
		const entries = [record('2026-11-01', 1), record('2026-11-03', 1), record('2026-11-08', 4)];
		const days = buildMoodTrendDays('2026-11-01', 'month', entries, [...before, ...entries], '2026-11-04');
		expect(days).toHaveLength(30);
		expect(days[0].rows).toEqual([entries[0]]);
		expect(days[0].average).toBe(1);
		expect(days[0].rolling).toBe(4.2);
		expect(days[1].average).toBeNull();
		expect(days[1].rolling).toBeNull();
		expect(days[7].average).toBe(4);
		expect(days[7].rolling).toBeNull();
	});

	test('keeps leap day, month boundaries and the times of older journal entries', () => {
		const rows = [record('2024-02-29', 5, '10:30'), record('2024-02-29', 1, '9:00')];
		const year = buildMoodTrendDays('2024-01-01', 'year', rows, rows, '2024-12-31');
		expect(year).toHaveLength(366);
		expect(year[59].date).toBe('2024-02-29');
		expect(year[59].average).toBe(3);
		expect(year[59].rows.map(r => r.time)).toEqual(['9:00', '10:30']);
		expect(rows.map(r => r.time)).toEqual(['10:30', '9:00']);
		const week = buildMoodTrendDays('2024-02-26', 'week', rows, rows, '2024-03-03');
		expect(week.map(d => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
		expect(week.at(-1)?.date).toBe('2024-03-03');
	});

	test('leaves a gap when a daily or rolling estimate is unavailable', () => {
		expect(moodLinePath([3, 4, null, 2], i => i, v => v)).toBe('M0.00 3.00L1.00 4.00M3.00 2.00');
	});
});
