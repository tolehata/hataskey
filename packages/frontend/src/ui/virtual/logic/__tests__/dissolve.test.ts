/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読んだお知らせの帯が粒になって霧散する（logic/dissolve.js）：帯を細かい四角に分け、起点から順にほどける時刻を決める。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { dissolveGrid } from '../dissolve.js';

const BAND = { w: 1000, h: 430, cell: 8, origin: { x: 900, y: 60 }, seed: 7, sweepMs: 800 };

test('the particles tile the whole band with no gaps or overlaps (the last row and column are cut to fit)', () => {
	const g = dissolveGrid(BAND);
	assert.equal(g.length, Math.ceil(1000 / 8) * Math.ceil(430 / 8));
	let area = 0;
	for (const p of g) {
		assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= 1000 + 1e-9 && p.y + p.h <= 430 + 1e-9);
		assert.ok(p.w > 0 && p.h > 0);
		area += p.w * p.h;
	}
	assert.ok(Math.abs(area - 1000 * 430) < 1e-6);
});

test('particles near the check start first and the far corner last, within the sweep', () => {
	const g = dissolveGrid(BAND);
	for (const p of g) assert.ok(p.delay >= 0 && p.delay <= 800);
	const at = (x, y) => g.find(p => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
	assert.ok(at(900, 60).delay < 800 * 0.2);
	assert.ok(at(1, 429).delay > 800 * 0.7);
	// 起点から遠いほど遅い（揺らぎがあっても、近い半分の平均は遠い半分の平均より早い）
	const d = p => Math.hypot(p.cx - 900, p.cy - 60);
	const sorted = [...g].sort((a, b) => d(a) - d(b));
	const mean = a => a.reduce((s, p) => s + p.delay, 0) / a.length;
	assert.ok(mean(sorted.slice(0, g.length / 2)) < mean(sorted.slice(g.length / 2)));
});

test('the same seed gives the same particles, and each particle has its own value for drift', () => {
	const a = dissolveGrid(BAND);
	const b = dissolveGrid(BAND);
	assert.deepEqual(a.slice(0, 50), b.slice(0, 50));
	assert.ok(new Set(a.slice(0, 50).map(p => p.seed)).size > 40);
	for (const p of a.slice(0, 50)) assert.ok(p.seed >= 0 && p.seed < 1);
});

test('a coarser cell (low tier, touch) makes fewer particles', () => {
	assert.ok(dissolveGrid({ ...BAND, cell: 14 }).length < dissolveGrid(BAND).length / 2.5);
});
