/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { animals, fishImpulse, lifeAt, robots } from '../hataria-life.js';

const garden = { district: 'garden', hour: 12, weekend: false, weather: 'clear', quality: 1, seed: 302 };

describe('庭園の住民・生き物・管理ロボット', () => {
	test.each([
		[6, 0, 2, 1, 3], [12, 5, 10, 8, 15], [17, 8, 12, 10, 15], [21, 3, 7, 5, 10], [2, 0, 1, 0, 2],
	])('%i時の平日と休日の人出', (hour, lo, hi, holidayLo, holidayHi) => {
		for (let seed = 0; seed < 20; seed++) {
			const day = lifeAt({ ...garden, hour, seed });
			expect(day.residents).toBeGreaterThanOrEqual(lo);
			expect(day.residents).toBeLessThanOrEqual(hi);
			const weekend = lifeAt({ ...garden, hour, seed, weekend: true });
			expect(weekend.residents).toBeGreaterThanOrEqual(holidayLo);
			expect(weekend.residents).toBeLessThanOrEqual(holidayHi);
		}
	});

	test('時刻と天気で屋外の生き物と作業を切り替え、雷雨では退避する', () => {
		expect([animals.length, robots.length]).toEqual([8, 3]);
		expect(lifeAt(garden)).toEqual(lifeAt(garden));
		expect(lifeAt(garden).active).toContain('butterfly');
		expect(lifeAt(garden).active).not.toContain('firefly');
		expect(lifeAt({ ...garden, hour: 21 }).active).toContain('firefly');
		const storm = lifeAt({ ...garden, weather: 'rainHeavy' });
		expect(storm.residents).toBe(0);
		expect(storm.active).toEqual(['fish']);
		expect(storm.working).not.toContain('hover');
	});

	test('水面を押した場所に近い魚だけ遠ざかる。真上を押しても0除算しない', () => {
		expect(fishImpulse(0.1, 0)).toBeGreaterThan(fishImpulse(0.5, 0));
		expect(fishImpulse(1.7, 0)).toBe(0);
		expect(Number.isFinite(fishImpulse(0, 0))).toBe(true);
	});
});
