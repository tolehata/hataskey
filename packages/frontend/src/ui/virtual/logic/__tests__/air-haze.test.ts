/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 遠景の空気遠近法：街・車の光・山が同じ濃さの決まりを使い、雨や雪の日は山も一緒にかすむ。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { HAZE_K, hazeK, cityHaze, ridgeHaze } from '../air-haze.js';

test('the haze density is 0.00028 on a clear day and 2.4 times that under full overcast', () => {
	assert.equal(HAZE_K, 0.00028);
	assert.equal(hazeK(0), 0.00028);
	assert.ok(Math.abs(hazeK(1) - 0.00028 * 2.4) < 1e-12);
});

test('city haze starts past 900 m and never passes 0.85', () => {
	assert.equal(cityHaze(800, 10, HAZE_K), 0);
	assert.ok(cityHaze(2000, 10, HAZE_K) > 0.2);
	assert.equal(cityHaze(40000, 10, hazeK(1)), 0.85);
});

test('a clear day keeps the ridge haze it had: 0.42, 0.62 and 0.8 at the crests', () => {
	assert.ok(Math.abs(ridgeHaze(0, 1, 0) - 0.42) < 1e-9);
	assert.ok(Math.abs(ridgeHaze(1, 1, 0) - 0.62) < 1e-9);
	assert.ok(Math.abs(ridgeHaze(2, 1, 0) - 0.8) < 1e-9);
});

test('in any weather the nearest ridge stays hazier than the far buildings in front of it', () => {
	// 一番奥の列の建物（岸から 800 m の奥、正面で目から約 2150 m）の頂と根元
	for (const o of [0, 0.5, 1]) {
		const k = hazeK(o);
		assert.ok(ridgeHaze(0, 1, o) > cityHaze(2150, 114, k), `${o} crest vs top`);
		assert.ok(ridgeHaze(0, 0.4, o) > cityHaze(2150, 4, k), `${o} lower slope vs base`);
	}
});

test('ridge haze grows with overcast and stays at or under 0.95', () => {
	for (let i = 0; i < 3; i++) {
		for (const t of [0, 0.5, 1]) {
			assert.ok(ridgeHaze(i, t, 1) >= ridgeHaze(i, t, 0), `${i} ${t}`);
			assert.ok(ridgeHaze(i, t, 1) <= 0.95, `${i} ${t}`);
		}
	}
});
