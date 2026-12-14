/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { HATA_NAVBAR_DOCK, hataNavbarDockPath } from './hata-navbar-dock-shape.js';

type Point = { x: number; y: number };

// パスの中の円弧（A …）の前後の点を取り出す。前は 1 つ目の Q の終わり、後ろは A の終わり
function arcEnds(path: string): [Point, Point] {
	const match = /Q[\d.]+,[\d.]+ ([\d.]+),([\d.]+) A[\d.]+,[\d.]+ 0 0 0 ([\d.]+),([\d.]+)/.exec(path);
	if (match == null) throw new Error('arc not found');
	const [, x1, y1, x2, y2] = match.map(Number);
	return [{ x: x1, y: y1 }, { x: x2, y: y2 }];
}

describe('hataNavbarDockPath', () => {
	test('keeps the post circle, gap, overlap and fillet from the design', () => {
		expect(HATA_NAVBAR_DOCK).toEqual({ postRadius: 28, gap: 3, overlap: 16, fillet: 12 });
	});

	test('bites the right end around the post circle', () => {
		const path = hataNavbarDockPath(300, 56);
		expect(path.startsWith('M28,0 L286.70,0 Q298.70,0 ')).toBe(true);
		expect(path).toContain(' A31,31 0 0 0 ');
		expect(path.endsWith(' L28,56 A28,28 0 0 1 28,0 Z')).toBe(true);
	});

	test('fillet ends sit on the bite circle and mirror top and bottom', () => {
		// えぐりの円の中心は (300 - 16 + 28, 28) = (312, 28)、半径 31
		const [top, bottom] = arcEnds(hataNavbarDockPath(300, 56));
		for (const p of [top, bottom]) expect(Math.hypot(p.x - 312, p.y - 28)).toBeCloseTo(31, 1);
		expect(top.x).toBeCloseTo(bottom.x, 2);
		expect(top.y + bottom.y).toBeCloseTo(56, 2);
		expect(top.y).toBeGreaterThan(0);
		expect(top.y).toBeLessThan(28);
	});

	test('narrowest dock (only ≡: 6 + 44 + 25) still bites', () => {
		expect(hataNavbarDockPath(75, 56)).not.toBe('');
	});

	test('too tall, too narrow or not measured gives no bite', () => {
		for (const [w, h] of [[300, 70], [40, 56], [0, 56], [Number.NaN, 56], [300, 0], [Number.POSITIVE_INFINITY, 56]]) {
			expect(hataNavbarDockPath(w, h)).toBe('');
		}
	});
});
