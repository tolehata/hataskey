/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の陸の塗り：道の筋が画素の足もとを覆う割合（遠くで太らずに平均へ寄る）と、遊歩道・海沿いの道の帯（岬の手前で終わる）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ROAD_GRID, roadCoverage, shoreBand } from '../land-paint.js';
import { SHORE, SHORE_X } from '../city-plan.js';

const P = ROAD_GRID.x, H = ROAD_GRID.half;

test('the road grid keeps its spacing: 8 m wide streets every 80 m across and every 60 m in depth', () => {
	assert.deepEqual(ROAD_GRID, { x: 80, z: 60, half: 4 });
});

test('up close a pixel on a street is all street, and a pixel between streets is none', () => {
	assert.ok(roadCoverage(P / 2, 0.5, P, H) > 0.99);
	assert.ok(roadCoverage(0, 0.5, P, H) < 0.01);
	assert.ok(roadCoverage(P / 2 + P * 7, 0.5, P, H) > 0.99);
});

test('far away (pixel wider than the street spacing) the street covers its true share, not the whole pixel', () => {
	const share = (2 * H) / P;
	for (const w of [120, 300, 800]) {
		for (let u = -3000; u <= 3000; u += 137) {
			const c = roadCoverage(u, w, P, H);
			assert.ok(Math.abs(c - share) < 0.06, `${u} ${w} ${c}`);
		}
	}
});

test('coverage never leaves 0..1 and changes smoothly as the pixel moves', () => {
	for (const w of [1, 8, 40]) {
		let prev = roadCoverage(-200, w, P, H);
		for (let u = -200; u <= 200; u += 0.5) {
			const c = roadCoverage(u, w, P, H);
			assert.ok(c >= -1e-9 && c <= 1 + 1e-9, `${u} ${w} ${c}`);
			assert.ok(Math.abs(c - prev) <= 0.5 / w + 1e-9, `${u} ${w}`);
			prev = c;
		}
	}
});

test('the promenade and the shore road are painted along the shore', () => {
	assert.deepEqual(shoreBand(0, 5), { promenade: 1, road: 0 });
	assert.deepEqual(shoreBand(-2000, (SHORE.road[0] + SHORE.road[1]) / 2), { promenade: 0, road: 1 });
	assert.deepEqual(shoreBand(1200, 60), { promenade: 0, road: 0 });
});

test('the bands end before the cape curve, so no paint runs into the seawall there', () => {
	for (const x of [2810, 2950, 3090, -2950]) {
		assert.deepEqual(shoreBand(x, 5), { promenade: 0, road: 0 }, `${x}`);
		assert.deepEqual(shoreBand(x, 26), { promenade: 0, road: 0 }, `${x}`);
	}
	assert.equal(shoreBand(SHORE_X[1], 5).promenade, 1);
	assert.equal(shoreBand(-SHORE_X[1], 26).road, 1);
});
