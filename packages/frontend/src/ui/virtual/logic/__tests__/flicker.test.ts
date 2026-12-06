/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { flicker } from '../flicker.js';

test('the fire light never moves more than 12% from its middle', () => {
	let worst = 0;
	for (let ms = 0; ms < 120000; ms += 5) worst = Math.max(worst, Math.abs(flicker(ms / 1000) - 1));
	assert.ok(worst <= 0.12, `worst ${worst}`);
});

test('the fire light changes no faster than a 2Hz wave of the same size could', () => {
	// ±12% の 2Hz の正弦波の、いちばん急な変化の速さ
	const limit = 2 * Math.PI * 2 * 0.12;
	let worst = 0;
	for (let ms = 0; ms < 120000; ms += 5) {
		const slope = Math.abs(flicker((ms + 1) / 1000) - flicker(ms / 1000)) * 1000;
		worst = Math.max(worst, slope);
	}
	assert.ok(worst <= limit, `worst ${worst} > ${limit}`);
});
