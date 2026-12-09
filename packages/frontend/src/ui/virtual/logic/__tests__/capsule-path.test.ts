/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼるカプセルの道筋。天井を突き抜けず、ひさしの線より上に見えないこと

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { capsulePose, CAPSULE_LIFE_MS } from '../capsule-path.js';

// camera-rig.js の横長・縦長のカメラの位置と、balcony.js の天井（高さ 2.8m、ひさしの先 z=−2.6）
const CAMERAS = [{ y: 1.55, z: 4.0 }, { y: 1.6, z: 4.4 }];
const CEIL_Y = 2.8;
const EAVE_Z = -2.6;
const elevation = (p, cam) => Math.atan2(p.y - cam.y, cam.z - p.z);

test('a capsule lives 14 seconds', () => {
	assert.equal(CAPSULE_LIFE_MS, 14000);
	assert.equal(capsulePose(13999, 0.3).done, false);
	assert.equal(capsulePose(14000, 0.3).done, true);
});

test('it starts just above the fire, invisible', () => {
	for (const seed of [0, 0.25, 0.5, 0.99]) {
		const p = capsulePose(0, seed);
		assert.ok(Math.abs(p.x) <= 0.3, `x ${p.x}`);
		assert.ok(Math.abs(p.y - 0.95) < 1e-9);
		assert.ok(Math.abs(p.z + 0.6) < 1e-9);
		assert.equal(p.opacity, 0);
	}
});

test('it rises about 3.2 m over its life, never sinking', () => {
	const rise = capsulePose(CAPSULE_LIFE_MS, 0.4).y - capsulePose(0, 0.4).y;
	assert.ok(Math.abs(rise - 3.2) < 0.1, `rise ${rise}`);
	for (let age = 100; age <= CAPSULE_LIFE_MS; age += 100) assert.ok(capsulePose(age, 0.4).y > capsulePose(age - 100, 0.4).y, `sinks at ${age}ms`);
});

test('on screen it keeps climbing, so capsules 3 seconds apart never pile up', () => {
	const cam = CAMERAS[0];
	for (let age = 0; age + 3000 <= CAPSULE_LIFE_MS; age += 250) {
		const lift = elevation(capsulePose(age + 3000, 0.5, { sway: 0 }), cam) - elevation(capsulePose(age, 0.5, { sway: 0 }), cam);
		assert.ok(lift > (2.5 * Math.PI) / 180, `only ${(lift * 180 / Math.PI).toFixed(2)}° between ${age} and ${age + 3000}ms`);
	}
});

test('it never passes through the ceiling and never shows above the eave line', () => {
	for (const seed of [0, 0.37, 0.71, 0.99]) {
		for (let age = 0; age <= CAPSULE_LIFE_MS; age += 100) {
			const p = capsulePose(age, seed);
			if (p.z > EAVE_Z) assert.ok(p.y < CEIL_Y - 0.1, `under the ceiling at ${age}ms: y ${p.y}`);
			for (const cam of CAMERAS) {
				const eave = Math.atan2(CEIL_Y - cam.y, cam.z - EAVE_Z);
				assert.ok(elevation(p, cam) < eave - 0.02, `below the eave line at ${age}ms`);
			}
		}
	}
});

test('it fades in quickly and fades out over the last 3 seconds', () => {
	assert.equal(capsulePose(1000, 0.5).opacity, 1);
	assert.equal(capsulePose(11000, 0.5).opacity, 1);
	assert.ok(Math.abs(capsulePose(12500, 0.5).opacity - 0.5) < 1e-9);
	assert.equal(capsulePose(CAPSULE_LIFE_MS, 0.5).opacity, 0);
});

test('it sways gently, and not at all when motion is reduced', () => {
	const drift = age => capsulePose(age, 0.6, { sway: 0 }).x;
	let maxWobble = 0;
	for (let age = 0; age <= CAPSULE_LIFE_MS; age += 50) {
		maxWobble = Math.max(maxWobble, Math.abs(capsulePose(age, 0.6).x - drift(age)));
	}
	assert.ok(maxWobble > 0.05 && maxWobble <= 0.2, `wobble ${maxWobble}`);
	// 揺れなしでも、左右へ流れる向きは種で決まる
	assert.notEqual(Math.sign(capsulePose(CAPSULE_LIFE_MS, 0.2, { sway: 0 }).x), Math.sign(capsulePose(CAPSULE_LIFE_MS, 0.8, { sway: 0 }).x));
});

test('even at the busiest pace, capsules rising one after another do not cover each other', async () => {
	const { CAPSULE_PACE } = await import('../capsule-timeline.js');
	const gap = Math.min(...Object.values(CAPSULE_PACE).map(p => p.riseMs));
	const cam = CAMERAS[0];
	const DEG = 180 / Math.PI;
	// capsules-ui.js と同じ種の回し方と縮め方。カプセルは見た目でおよそ高さ 1.6°・幅 9°（等倍のとき）の箱とみる
	const seeds = Array.from({ length: 30 }, (_, i) => (0.13 + 0.618034 * i) % 1);
	for (let now = CAPSULE_LIFE_MS; now < CAPSULE_LIFE_MS + 20000; now += 100) {
		const boxes = seeds.map((s, i) => ({ s, age: now - i * gap })).filter(c => c.age >= 0 && c.age < CAPSULE_LIFE_MS).map(c => {
			const p = capsulePose(c.age, c.s, { sway: 0 });
			const dist = Math.hypot(p.x, p.y - cam.y, cam.z - p.z);
			const sc = Math.min(1.05, Math.max(0.45, (4.6 / dist) ** 0.6)) * (0.72 + 0.28 * Math.min(1, c.age / 900));
			return { el: Math.atan2(p.y - cam.y, cam.z - p.z) * DEG, az: Math.atan2(p.x, cam.z - p.z) * DEG, h: 1.6 * sc, w: 9 * sc, op: p.opacity };
		});
		for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
			const a = boxes[i], b = boxes[j];
			if (a.op < 0.3 || b.op < 0.3) continue;
			const ox = Math.max(0, (a.w + b.w) / 2 - Math.abs(a.az - b.az));
			const oy = Math.max(0, (a.h + b.h) / 2 - Math.abs(a.el - b.el));
			assert.ok(ox * oy <= 0.02 * Math.min(a.w * a.h, b.w * b.h), `capsules ${i} and ${j} overlap at ${now}ms (gap ${gap}ms)`);
		}
	}
});
