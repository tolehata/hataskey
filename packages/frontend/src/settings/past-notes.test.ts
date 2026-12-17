/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { dateOf, fromChoice, monthsOf, toChoice } from './past-notes.js';

const DAY = 86400;

describe('toChoice', () => {
	test.each([
		[null, 'none'], [-3600, '1h'], [-DAY, '1d'], [-3 * DAY, '3d'], [-604800, '1w'], [-2592000, '1m'], [-7776000, '3m'], [-31104000, '1y'],
		[-5184000, 'months'], [-1, 'months'], [0, 'date'], [1700000000, 'date'],
	] as const)('%s は %s', (value, choice) => {
		expect(toChoice(value)).toBe(choice);
	});
});

describe('fromChoice', () => {
	test.each([null, -3600, -DAY, -3 * DAY, -604800, -2592000, -7776000, -31104000])('%s は、往復で同じ値', value => {
		expect(fromChoice(toChoice(value))).toBe(value);
	});

	test('月数は、1 か月を 30 日にする', () => {
		expect(monthsOf(-5184000)).toBe(2);
		expect(fromChoice('months', '2')).toBe(-5184000);
		expect(fromChoice('months', '２')).toBe(-5184000);
		expect(fromChoice('months', '828')).toBe(-828 * 30 * DAY);
	});

	test('日付は、その日の始まりで、往復で同じ日', () => {
		const value = fromChoice('date', '2023-11-15')!;
		expect(value).toBe(new Date(2023, 10, 15).getTime() / 1000);
		expect(toChoice(value)).toBe('date');
		expect(dateOf(value)).toBe('2023-11-15');
		expect(fromChoice('date', dateOf(value))).toBe(value);
	});

	// 0 か月は「すべてのノート」、打ちかけの西暦（0002 年など）は負の値（経過した秒）として保存されてしまう
	test.each([
		['months', undefined], ['months', ''], ['months', '0'], ['months', '-1'], ['months', '1.5'], ['months', 'a'], ['months', '829'],
		['date', undefined], ['date', ''], ['date', '0002-01-01'], ['date', '0202-01-01'], ['date', '2026-02-31'], ['date', '2039-01-01'], ['date', '12026-01-01'],
	] as const)('%s の %s は、まだ決まっていない', (choice, text) => {
		expect(fromChoice(choice, text)).toBeUndefined();
	});
});
