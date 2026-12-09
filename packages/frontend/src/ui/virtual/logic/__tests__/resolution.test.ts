/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { renderPixelRatio, PIXEL_BUDGET } from '../resolution.js';

test('the pixel budget is 3.7 million pixels', () => {
	assert.equal(PIXEL_BUDGET, 3_700_000);
});

test('a 4.5K full screen is held to the pixel budget', () => {
	const pr = renderPixelRatio({ cssW: 2240, cssH: 1260, dpr: 2, budgetPx: PIXEL_BUDGET });
	assert.ok(Math.abs(pr - 1.1459) < 0.001, String(pr));
});

test('a small window never goes above the device pixel ratio', () => {
	assert.equal(renderPixelRatio({ cssW: 800, cssH: 500, dpr: 2, budgetPx: PIXEL_BUDGET }), 2);
});

test('the scale survives a resize', () => {
	const a = renderPixelRatio({ cssW: 2240, cssH: 1260, dpr: 2, budgetPx: PIXEL_BUDGET, scale: 0.6 });
	const b = renderPixelRatio({ cssW: 1600, cssH: 1000, dpr: 2, budgetPx: PIXEL_BUDGET, scale: 0.6 });
	assert.ok(Math.abs(a - 0.6 * 1.1459) < 0.001);
	assert.ok(Math.abs(b - 0.6 * Math.sqrt(3_700_000 / 1_600_000)) < 0.001);
});

test('a phone keeps the pixel count it had before the budget', () => {
	// 375×812、ピクセル比は 2 で頭打ち、低の割合 0.6 → 今までと同じ 1.2
	assert.ok(Math.abs(renderPixelRatio({ cssW: 375, cssH: 812, dpr: 2, budgetPx: PIXEL_BUDGET, scale: 0.6 }) - 1.2) < 1e-9);
});

test('the tiers land near 3.7, 2.4 and 1.3 million pixels on a 4.5K screen', () => {
	const px = s => { const pr = renderPixelRatio({ cssW: 2240, cssH: 1260, dpr: 2, budgetPx: PIXEL_BUDGET, scale: s }); return 2240 * pr * 1260 * pr; };
	assert.ok(Math.abs(px(1) - 3_700_000) < 1000);
	assert.ok(Math.abs(px(0.8) - 2_368_000) < 1000);
	assert.ok(Math.abs(px(0.6) - 1_332_000) < 1000);
});
