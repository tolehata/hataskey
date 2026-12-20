/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { layoutHatariaLabels, seatName } from '../hataria-labels.js';

describe('HATARIA の座席', () => {
	test('空欄ならユーザー名を使う。名前に付いた絵文字はそのまま渡す', () => {
		expect(seatName({ name: '　 ', handle: '@alice@example.test' })).toBe('alice');
		expect(seatName({ name: '🍎 :wave:', handle: '@alice' })).toBe('🍎 :wave:');
	});

	test.each([[320, 640], [390, 844], [430, 932], [844, 390], [1440, 900]])('%i × %i の満席で、両端と中央の通路を空けて6枚の名札を分ける', (width, height) => {
		const anchors = [0.07, 0.93, 0.22, 0.78, 0.38, 0.62].map((p, i) => ({ id: String(i), x: width * p, y: height * 0.6 - i * 0.5 }));
		const labels = layoutHatariaLabels(anchors, width, height);
		expect(labels).toHaveLength(6);
		for (const a of labels) {
			expect(a.width).toBeGreaterThanOrEqual(96);
			expect(a.x - a.width / 2).toBeGreaterThanOrEqual(0);
			expect(a.x + a.width / 2).toBeLessThanOrEqual(width);
			expect(a.y).toBeGreaterThanOrEqual(22);
			expect(a.y).toBeLessThanOrEqual(height - 22);
			expect(Math.abs(a.x - width / 2) - a.width / 2).toBeGreaterThanOrEqual(Math.min(130, (width - 232) / 2));
			for (const b of labels) {
				if (a.id === b.id) continue;
				expect(Math.abs(a.y - b.y) >= 44 || Math.abs(a.x - b.x) >= (a.width + b.width) / 2).toBe(true);
			}
		}
	});

	test.each([320, 360, 390])('幅 %i でも顔と 44px の情報ボタンの間に日本語 3 文字分を残す', width => {
		const labels = layoutHatariaLabels([{ id: 'a', x: 68, y: 250 }, { id: 'b', x: width - 68, y: 255 }], width, 760);
		expect(labels).toHaveLength(2);
		for (const label of labels) expect(label.width - (4 + 22 + 4 + 44)).toBeGreaterThanOrEqual(36);
	});

	test('画面外の席を端に貼り付けない', () => {
		expect(layoutHatariaLabels([{ id: 'a', x: -1, y: 10 }, { id: 'b', x: 130, y: 501 }], 320, 500)).toEqual([]);
	});
});
