/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { backdropCap, shouldRender, clampDelta, FramePacer } from '../loop.js';
import { createRng } from '../rng.js';

test('shouldRender keeps to the 30fps cap', () => {
	assert.equal(shouldRender(1000, 1000 - 33.3, 30), true);
	assert.equal(shouldRender(1000, 1000 - 20, 30), false);
});

test('shouldRender with no cap renders every frame', () => {
	assert.equal(shouldRender(1000, 999, 0), true);
});

test('ページを読む間だけ背景の更新を絞り、なぞり始めのコマは待たせない', () => {
	assert.equal(backdropCap(0), 30);
	assert.equal(backdropCap(60), 30);
	assert.equal(backdropCap(30), 20);
	assert.equal(backdropCap(15), 15);
	const pacer = new FramePacer();
	assert.equal(pacer.shouldRender(0, 30), true);
	assert.equal(pacer.shouldRender(8, 30), false);
	assert.equal(pacer.shouldRender(12, 60), true);
	assert.equal(pacer.shouldRender(20, 60), false);
	assert.equal(pacer.shouldRender(29, 60), true);
});

test('clampDelta keeps a frame step between 0 and 100ms', () => {
	assert.equal(clampDelta(16), 16);
	assert.equal(clampDelta(600000), 100);
	assert.equal(clampDelta(-5), 0);
});

test('createRng gives the same sequence for the same seed, inside [0, 1)', () => {
	const a = createRng(1);
	const b = createRng(1);
	for (let i = 0; i < 200; i++) {
		const va = a();
		assert.equal(va, b());
		assert.ok(va >= 0 && va < 1);
	}
});

// 1 秒ぶん、refreshHz の画面で rAF が来たときに描いたコマの数
const rendered = (refreshHz, cap, ms = 1000) => {
	const pacer = new FramePacer();
	let n = 0;
	for (let t = 0; t <= ms; t += 1000 / refreshHz) if (pacer.shouldRender(t, cap)) n++;
	return n;
};

test('FramePacer keeps 60 fps on a 90 Hz screen (not 45)', () => {
	const n = rendered(90, 60);
	assert.ok(n >= 58 && n <= 62, `got ${n}`);
});

test('FramePacer keeps 60 fps on 120 Hz and 144 Hz screens', () => {
	for (const hz of [120, 144]) {
		const n = rendered(hz, 60);
		assert.ok(n >= 58 && n <= 62, `${hz} Hz: got ${n}`);
	}
});

test('FramePacer keeps the 30 fps cap on a 60 Hz screen and draws every frame with no cap', () => {
	const n30 = rendered(60, 30);
	assert.ok(n30 >= 29 && n30 <= 31, `got ${n30}`);
	const pacer = new FramePacer();
	for (let i = 0; i < 120; i++) assert.equal(pacer.shouldRender(i * 1000 / 60, 0), true);
});

test('FramePacer does not burst after a long pause', () => {
	const pacer = new FramePacer();
	pacer.shouldRender(0, 60);
	assert.equal(pacer.shouldRender(5000, 60), true);
	assert.equal(pacer.shouldRender(5000 + 1000 / 90, 60), false, 'the next 90 Hz frame right after the pause is skipped');
});
