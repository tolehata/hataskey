/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { BOOT_STAGES, createBootProgress } from '../boot-progress.js';

test('the stages add up to the whole', () => {
	assert.ok(Math.abs(Object.values(BOOT_STAGES).reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test('it keeps creeping forward when nothing is reported, but stays near what is loaded', () => {
	const p = createBootProgress(); let last = 0;
	for (let i = 0; i < 40; i++) { const v = p.step(500); assert.ok(v > last, `step ${i}`); last = v; }
	assert.ok(last <= 0.12);
});

test('reported progress pulls it forward quickly', () => {
	const p = createBootProgress(); p.set('code', 1); p.set('renderer', 1); p.set('scene', 0.5);
	assert.ok(Math.abs(p.target - 0.4) < 1e-9); p.step(1000); assert.ok(p.shown >= 0.33);
});

test('it never runs ahead of the loading by more than 0.12, and never past 0.97 before the end', () => {
	const p = createBootProgress(); p.set('code', 1); p.set('renderer', 1); p.set('scene', 0.5);
	p.step(60000); assert.ok(p.shown <= 0.52 + 1e-9);
	for (const s of ['scene', 'fonts', 'snaps']) p.set(s, 1);
	p.step(60000); assert.ok(p.shown <= 0.97 + 1e-9); assert.equal(p.complete, false);
});

test('it never goes backwards, even if a stage reports less', () => {
	const p = createBootProgress(); p.set('scene', 0.8); p.step(1000); const a = p.shown; const t = p.target;
	p.set('scene', 0.2); assert.equal(p.target, t); assert.ok(p.step(16) >= a);
});

test('finishing fills it within 700ms', () => {
	const p = createBootProgress(); p.step(500); p.finish(); p.step(350); p.step(350);
	assert.equal(p.shown, 1); assert.equal(p.complete, true);
});

test('unknown stages and out-of-range fractions are ignored or clamped', () => {
	const p = createBootProgress(); p.set('nope', 1); assert.equal(p.target, 0);
	p.set('scene', 5); assert.ok(Math.abs(p.target - 0.4) < 1e-9);
	p.set('fonts', -1); p.set('fonts', NaN); assert.ok(Math.abs(p.target - 0.4) < 1e-9);
});

test('短い仕上げ時間でも完了の合図より先に満たさない', () => {
	const p = createBootProgress({ finishMs: 140 });
	p.set('scene', 1);
	p.step(9000);
	assert.equal(p.complete, false);
	p.finish();
	assert.ok(p.step(139) < 1);
	assert.equal(p.step(1), 1);
	assert.ok(p.complete);
	const immediate = createBootProgress({ finishMs: 0 });
	immediate.finish();
	assert.equal(immediate.step(0), 1);
});
