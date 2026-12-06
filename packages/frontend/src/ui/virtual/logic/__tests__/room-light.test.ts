/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { roomLight } from '../room-light.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('the room glows at night and dims by day', () => {
	assert.ok(near(roomLight({ day: 0, overcast: 0 }).interior, 1));
	assert.ok(near(roomLight({ day: 1, overcast: 0 }).interior, 0.3));
});

test('the glass reflects more by day', () => {
	assert.ok(roomLight({ day: 1, overcast: 0 }).reflect > roomLight({ day: 0, overcast: 0 }).reflect);
	assert.ok(roomLight({ day: 1, overcast: 1 }).reflect < roomLight({ day: 1, overcast: 0 }).reflect);
});

test('no light spills in daylight', () => {
	assert.equal(roomLight({ day: 1, overcast: 0 }).spill, 0);
	assert.ok(roomLight({ day: 0, overcast: 0 }).spill > 0.99);
});

test('the values stay in range and move smoothly', () => {
	for (const overcast of [0, 0.5, 1]) {
		let prev = null;
		for (let i = 0; i <= 100; i++) {
			const v = roomLight({ day: i / 100, overcast });
			for (const k of ['interior', 'reflect', 'spill']) {
				assert.ok(v[k] >= 0 && v[k] <= 1, `${k} ${v[k]} at day ${i / 100}`);
				if (prev) assert.ok(Math.abs(v[k] - prev[k]) < 0.03, `${k} jumps at day ${i / 100}`);
			}
			prev = v;
		}
	}
});
