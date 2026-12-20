/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createBufferSizer, renderPixelRatio, PIXEL_BUDGET, scenePixelBudget } from '../resolution.js';

test('スマホの推奨だけ描画面積を制限し、縦横を入れ替えても同じ画素数になる', () => {
	assert.equal(scenePixelBudget(false, true), PIXEL_BUDGET);
	assert.equal(scenePixelBudget(true, false), PIXEL_BUDGET);
	const budgetPx = scenePixelBudget(true, true);
	for (const [cssW, cssH] of [[390, 844], [844, 390], [440, 956]]) {
		const ratio = renderPixelRatio({ cssW, cssH, dpr: 2, scale: 0.8, budgetPx });
		assert.ok(ratio > 1 && ratio < 1.6);
		assert.ok(Math.abs(cssW * cssH * ratio ** 2 - 640000) < 1e-5);
	}
});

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

test('初回の扉と入室で描画先を共用し、回転途中の空画面や同寸の通知は反映しない', () => {
	const writes: number[][] = [];
	const size = createBufferSizer({ setDrawingBufferSize: (...values: number[]) => writes.push(values) });
	assert.equal(size(390, 844, 1.5), true);
	assert.equal(size(390, 844, 1.5), true);
	assert.equal(size(844, 0, 1.5), false);
	assert.equal(size(0, 390, 1.5), false);
	assert.equal(size(844, 390, Number.NaN), false);
	assert.equal(size(844, 390, 1.5), true);
	assert.equal(size(844, 390, 1.2), true);
	assert.deepEqual(writes, [[390, 844, 1.5], [844, 390, 1.5], [844, 390, 1.2]]);
});
