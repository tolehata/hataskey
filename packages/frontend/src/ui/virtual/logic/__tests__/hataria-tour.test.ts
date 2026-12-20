/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { towers } from '../hataria-blocks.js';
import { routeFor, tourAt } from '../hataria-tour.js';

test('300秒で1周し、連続する2周は同じ道にならない', () => {
	assert.equal(tourAt(299999, 1).lap, 0);
	assert.equal(tourAt(300000, 1).lap, 1);
	assert.equal(tourAt(300000, 1).offset, 0);
	for (let n = 0; n < 8; n++) assert.notEqual(routeFor(n, 3), routeFor(n + 1, 3));
	assert.deepEqual(tourAt(0, 0).position, tourAt(300000, 0).position);
});

test('庭園の縁は上から越え、速度が発散せず、宇宙へ抜けて9地区を通る', () => {
	const seen = new Set();
	let maxY = 0;
	for (let ms = 0; ms < 900000; ms += 100) {
		const a = tourAt(ms, 0);
		const b = tourAt(ms + 100, 0);
		seen.add(a.district);
		const [x, y, z] = a.position;
		maxY = Math.max(y, maxY);
		if (y < 10 && z < -5.7 && z > -8) assert.ok(y > 1.5 && Math.abs(x) <= 1.25);
		assert.ok(y > 0.2 || z < -20);
		assert.ok(Math.hypot(...a.position.map((v, i) => b.position[i] - v)) < 14);
		assert.ok(Number.isFinite(a.yaw + a.pitch));
	}
	assert.equal(seen.size, 9);
	assert.ok(maxY > 750);
});

test('商店街では中央を保ち、車の屋根を越えて店先の高さまで下がる', () => {
	let low = Infinity;
	for (let ms = 92000; ms <= 112000; ms += 40) {
		const [, y, z] = tourAt(ms).position;
		assert.ok(Math.abs(z + 115) < 0.001);
		low = Math.min(low, y + 70);
	}
	assert.ok(low > 2.4 && low < 2.8);
});

test('路地と運河を通る全経路で高層棟を貫通しない', () => {
	const blocks = [...towers()].filter(({ x, z }) => Math.abs(x) < 345 && z > -490 && z < 250);
	for (let ms = 0; ms < 3 * 300000; ms += 125) {
		const [x, y, z] = tourAt(ms).position;
		if (y > 120) continue;
		const hit = blocks.find(b => Math.abs(b.x - x) < b.w / 2 + 2 && Math.abs(b.z - z) < b.d / 2 + 2 && y < b.top + 9);
		assert.equal(hit, undefined, 'カメラ時刻 ' + ms);
	}
});
