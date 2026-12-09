/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 海のさざ波の模様を作る波の並び。遠くでは細かい波がミップマップで消え、粗い波だけが残る。
// 粗い波が数本しかないと、それが格子のように並んで見える（2F の窓から、1F の遠くの海で）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rippleWaves, COARSE_K } from '../ripple-waves.js';

const kOf = w => Math.hypot(w.kx, w.ky);
/** 傾きの強さ（波ごとの傾きの 2 乗の平均の和） */
const slopeEnergy = ws => ws.reduce((s, w) => s + (w.a * kOf(w)) ** 2 / 2, 0);

test('ripple waves tile seamlessly: whole-number frequencies, none of them zero', () => {
	const waves = rippleWaves();
	assert.ok(waves.length > 0);
	for (const w of waves) {
		assert.ok(Number.isInteger(w.kx) && Number.isInteger(w.ky), `${w.kx},${w.ky}`);
		assert.ok(w.kx !== 0 || w.ky !== 0);
		assert.ok(Number.isFinite(w.a) && w.a > 0);
		assert.ok(Number.isFinite(w.ph));
	}
});

test('the coarse ripples come from many directions, so far away they do not line up into a lattice', () => {
	const coarse = rippleWaves().filter(w => kOf(w) < COARSE_K);
	assert.ok(coarse.length >= 60, `coarse ${coarse.length}`);
	// 向き（k と -k は同じ縞なので 0〜180° に畳む）が 5° ごとに 30 種類以上
	const dirs = new Set(coarse.map(w => Math.round(((Math.atan2(w.ky, w.kx) * 180 / Math.PI + 180) % 180) / 5)));
	assert.ok(dirs.size >= 30, `directions ${dirs.size}`);
	// 1 本の波が粗い波の力の 5% を超えない（目立つ縞を作らない）
	const total = slopeEnergy(coarse);
	for (const w of coarse) assert.ok(slopeEnergy([w]) / total < 0.05, `${w.kx},${w.ky}`);
	// 同じ縞（k と -k を含む）が 2 度入らない
	const keys = coarse.map(w => (w.kx > 0 || (w.kx === 0 && w.ky > 0)) ? `${w.kx},${w.ky}` : `${-w.kx},${-w.ky}`);
	assert.equal(new Set(keys).size, keys.length);
});

test('the coarse ripples keep the strength they had, and the fine ripples are unchanged', () => {
	const waves = rippleWaves();
	const coarse = waves.filter(w => kOf(w) < COARSE_K);
	const fine = waves.filter(w => kOf(w) >= COARSE_K);
	// 前の粗い波（17 本）の傾きの強さ 2.9023 と同じ（海の荒れ方を変えない）
	assert.ok(Math.abs(slopeEnergy(coarse) - 2.9023) / 2.9023 < 0.02, `coarse ${slopeEnergy(coarse)}`);
	// 細かい波は前のまま 39 本（近くの海の見た目を変えない）
	assert.equal(fine.length, 39);
	assert.ok(Math.abs(slopeEnergy(fine) - 3.0256) < 0.0005, `fine ${slopeEnergy(fine)}`);
});

test('most of the coarse ripples run across the wind (crests across the x axis)', () => {
	const coarse = rippleWaves().filter(w => kOf(w) < COARSE_K);
	const total = slopeEnergy(coarse);
	const along = coarse.reduce((s, w) => s + slopeEnergy([w]) * (w.kx / kOf(w)) ** 2, 0) / total;
	assert.ok(along > 0.6, `along ${along}`);
});
