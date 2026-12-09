/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { spriteFloor, SPRITE_MIN_PX } from '../sprite-floor.js';

const TAN25 = Math.tan((25 * Math.PI) / 180); // 画角 50° の半分

test('near lights keep their true size and brightness', () => {
	const r = spriteFloor(2.2, 100, TAN25, 800);
	assert.equal(r.drawn, 2.2);
	assert.equal(r.gain, 1);
});

test('far lights are drawn at least SPRITE_MIN_PX pixels wide', () => {
	const dist = 1350, h = 800;
	const r = spriteFloor(2.2, dist, TAN25, h);
	const px = (r.drawn / (dist * 2 * TAN25)) * h;
	assert.ok(Math.abs(px - SPRITE_MIN_PX) < 1e-9, `drawn ${px}px`);
	assert.ok(r.drawn > 2.2);
});

test('enlarging a far light keeps its total light (area x gain)', () => {
	for (const [size, dist, h] of [[2.2, 1350, 800], [1.8, 2300, 500], [1.5, 1700, 1600]]) {
		const r = spriteFloor(size, dist, TAN25, h);
		assert.ok(Math.abs(r.drawn * r.drawn * r.gain - size * size) < 1e-9);
		assert.ok(r.gain <= 1 && r.gain > 0);
	}
});

test('the minimum is at least 2.5 pixels so the core does not fall between pixels', () => {
	assert.ok(SPRITE_MIN_PX >= 2.5);
});
