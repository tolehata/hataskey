/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { SparkBursts } from '../spark-bursts.js';
import { createRng } from '../rng.js';

function run(b, totalMs, stepMs = 50) {
	const out = [];
	for (let t = stepMs; t <= totalMs; t += stepMs) for (const e of b.update(stepMs)) out.push({ ...e, at: t });
	return out;
}

test('no natural pop before the shortest wait, and one by the longest', () => {
	for (let s = 1; s <= 30; s++) {
		const b = new SparkBursts({ rng: createRng(s), minMs: 2500, maxMs: 9000 });
		assert.equal(run(b, 2450).length, 0, `seed ${s} popped too early`);
		const b2 = new SparkBursts({ rng: createRng(s), minMs: 2500, maxMs: 9000 });
		assert.ok(run(b2, 9000).length >= 1, `seed ${s} never popped`);
	}
});

test('waits between natural pops stay inside the range', () => {
	const b = new SparkBursts({ rng: createRng(7), minMs: 2500, maxMs: 9000 });
	const pops = run(b, 120000);
	assert.ok(pops.length >= 12);
	for (let i = 1; i < pops.length; i++) {
		const gap = pops[i].at - pops[i - 1].at;
		assert.ok(gap >= 2500 - 50 && gap <= 9000 + 50, `gap ${gap}`);
	}
});

test('natural pops are gentle, a stoke pop is full strength', () => {
	const b = new SparkBursts({ rng: createRng(3) });
	for (const p of run(b, 60000)) assert.ok(p.strength >= 0.35 && p.strength <= 0.8, `strength ${p.strength}`);
	assert.equal(b.pop(1).strength, 1);
});

test('pops reuse the slots in turn, oldest first', () => {
	const b = new SparkBursts({ rng: createRng(1), slots: 4 });
	const slots = [b.pop(1), b.pop(1), b.pop(1), b.pop(1), b.pop(1)].map(p => p.slot);
	assert.deepEqual(slots, [0, 1, 2, 3, 0]);
});

test('a stoke pop pushes the next natural pop back to at least the shortest wait', () => {
	const b = new SparkBursts({ rng: createRng(5), minMs: 2500, maxMs: 9000 });
	run(b, 2000);
	b.pop(1);
	assert.equal(run(b, 2450).length, 0);
});

test('each pop has its own seed in 0..1', () => {
	const b = new SparkBursts({ rng: createRng(9) });
	const seeds = new Set();
	for (let i = 0; i < 8; i++) {
		const p = b.pop(1);
		assert.ok(p.seed >= 0 && p.seed < 1);
		seeds.add(p.seed);
	}
	assert.equal(seeds.size, 8);
});
