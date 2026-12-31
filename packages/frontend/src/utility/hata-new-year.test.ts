/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { newYearToGreet } from './hata-new-year.js';

describe('新年のあいさつを出す日', () => {
	test('1月1日から7日まで、端末の日付で出す', () => {
		expect(newYearToGreet(new Date(2026, 11, 31, 23, 59, 59), null)).toBeNull();
		expect(newYearToGreet(new Date(2027, 0, 1, 0, 0, 0), null)).toBe('2027');
		expect(newYearToGreet(new Date(2027, 0, 7, 23, 59, 59), null)).toBe('2027');
		expect(newYearToGreet(new Date(2027, 0, 8, 0, 0, 0), null)).toBeNull();
		expect(newYearToGreet(new Date(2027, 1, 1), null)).toBeNull();
	});

	test('同じ年は1回だけで、次の年にまた出す', () => {
		expect(newYearToGreet(new Date(2027, 0, 2), '2027')).toBeNull();
		expect(newYearToGreet(new Date(2028, 0, 1), '2027')).toBe('2028');
	});
});
