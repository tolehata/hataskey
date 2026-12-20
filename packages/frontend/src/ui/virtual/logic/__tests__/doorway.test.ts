/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 扉の出入口の寸法（フロアの設計 5.3「画面の縦横比と構図」）。単位は出入口の幅（＝画面の幅）を 1 とした比。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { doorwayFit } from '../doorway.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const cellAspect = f => (f.doorH / f.latticeRows) / (f.doorW / 2 / f.latticeCols);

test('in landscape the doorway fills the width like the sketch', () => {
	const f = doorwayFit({ aspect: 16 / 10 });
	assert.equal(f.doorW, 1);
	assert.ok(near(f.wallAbove, 0) && near(f.floorBelow, 0), `${f.wallAbove} ${f.floorBelow}`);
	// 下書き（16:10 の舞台いっぱいの扉、まぐさは高さの 21%）：扉の見える高さは 0.625 × 0.79
	assert.ok(near(f.doorH / f.doorW, (10 / 16) * 0.79), `${f.doorH}`);
	assert.ok(near(f.lintelH / (f.lintelH + f.doorH), 0.21));
	// 画面の高さをちょうど埋める
	assert.ok(near(f.wallAbove + f.lintelH + f.doorH + f.floorBelow, 10 / 16));
});

test('in portrait the doors grow taller up to 2.2 times the width, and the car shows above and below', () => {
	const f = doorwayFit({ aspect: 9 / 19.5 });
	assert.ok(f.doorH <= 2.2 + 1e-9);
	assert.ok(f.wallAbove > 0 && f.floorBelow > 0);
	assert.ok(near(f.wallAbove + f.lintelH + f.doorH + f.floorBelow, 19.5 / 9));
	// まぐさは縦に伸ばさない（横長のときと同じ太さ）
	assert.ok(near(f.lintelH, doorwayFit({ aspect: 16 / 10 }).lintelH));
	// とても縦長でも 2.2 倍で止まり、余りは壁と床へ
	const tall = doorwayFit({ aspect: 0.3 });
	assert.ok(near(tall.doorH, 2.2));
	assert.ok(tall.wallAbove > tall.floorBelow && tall.floorBelow > 0);
});

test('the lattice and the sunburst follow the proportions instead of stretching', () => {
	let lastRows = 0;
	let lastRays = 0;
	for (let aspect = 3; aspect >= 0.3; aspect -= 0.05) {
		const f = doorwayFit({ aspect });
		// 縦長ほど段が増え、菱形の縦横比は一定の幅に収まる（伸ばさない）
		assert.ok(f.latticeRows >= lastRows, `rows at ${aspect.toFixed(2)}`);
		assert.ok(f.rays >= lastRays, `rays at ${aspect.toFixed(2)}`);
		const k = cellAspect(f);
		assert.ok(k >= 1.1 && k <= 1.75, `cell ${k.toFixed(2)} at ${aspect.toFixed(2)}`);
		lastRows = f.latticeRows;
		lastRays = f.rays;
	}
	assert.ok(doorwayFit({ aspect: 9 / 19.5 }).latticeRows > doorwayFit({ aspect: 16 / 10 }).latticeRows);
	assert.ok(doorwayFit({ aspect: 9 / 19.5 }).rays > doorwayFit({ aspect: 16 / 10 }).rays);
});

test('extreme screens still give finite, positive sizes', () => {
	for (const aspect of [0.3, 3.0, 0.05, 40, 0, -1, NaN, Infinity]) {
		const f = doorwayFit({ aspect });
		for (const [k, v] of Object.entries(f)) assert.ok(Number.isFinite(v) && v >= 0, `${k}=${v} at ${aspect}`);
		assert.ok(f.doorH > 0 && f.doorH <= 2.2 + 1e-9);
		assert.ok(Number.isInteger(f.latticeRows) && f.latticeRows >= 2);
		assert.ok(Number.isInteger(f.rays) && f.rays >= 6);
	}
});

test('the phone dial grows toward the doors and leaves room for the boot arc', () => {
	const wide = doorwayFit({ aspect: 16 / 10 });
	for (const [w, h] of [[320, 568], [360, 780], [393, 852]]) {
		const fit = doorwayFit({ aspect: w / h });
		assert.ok(fit.dialR > 2 * wide.dialR);
		assert.ok(fit.dialDrop > fit.lintelH);
		assert.ok(fit.wallAbove + fit.dialDrop - 1.17 * fit.dialR > 0.14);
		assert.ok(near(fit.dialDrop - fit.dialR, wide.dialDrop - wide.dialR));
	}
});

test('on a 390px-wide phone the lintel starts below the top capsule row', () => {
	// 左上・右上のカプセルの下の縁は、画面の上から 59px（上の余白 12 + 高さ）。幅 390・360 の縦長で、まぐさの上の壁がそれより 6px 以上広い
	for (const [w, h] of [[390, 844], [360, 780]]) {
		const f = doorwayFit({ aspect: w / h });
		assert.ok(f.wallAbove * w >= 59 + 6, `${w}x${h}: wall ${(f.wallAbove * w).toFixed(1)}px`);
	}
});
