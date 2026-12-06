/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRetryGate } from '../retry-gate.js';

test('before any failure, a load may start at once', () => {
	const g = createRetryGate();
	assert.equal(g.ready(0), true);
	assert.equal(g.failed, false);
});

test('a failed load waits 3 seconds before the next try', () => {
	const g = createRetryGate();
	g.fail(1000);
	assert.equal(g.ready(1000), false);
	assert.equal(g.ready(3999), false);
	assert.equal(g.ready(4000), true);
	assert.equal(g.failed, true);
});

test('each further failure waits longer, up to 30 seconds', () => {
	const g = createRetryGate();
	const waits = [];
	let now = 0;
	for (let i = 0; i < 7; i++) {
		g.fail(now);
		let t = now;
		while (!g.ready(t)) t += 500;
		waits.push(t - now);
		now = t;
	}
	assert.deepEqual(waits, [3000, 6000, 12000, 24000, 30000, 30000, 30000]);
});

test('a load that works clears the wait and the failure', () => {
	const g = createRetryGate();
	g.fail(0);
	g.fail(3000);
	g.ok();
	assert.equal(g.ready(3001), true);
	assert.equal(g.failed, false);
	g.fail(5000);
	assert.equal(g.ready(7999), false);
	assert.equal(g.ready(8000), true);
});
