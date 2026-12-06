/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { frameStats } from '../frame-stats.js';

test('frameStats gives the median, the 95th percentile and fps', () => {
	const s = frameStats([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
	assert.equal(s.n, 10);
	assert.equal(s.p50, 60);   // 並べた配列の [n >> 1]
	assert.equal(s.p95, 100);  // [floor(n * 0.95)]
	assert.ok(Math.abs(s.fps - 1000 / 60) < 1e-9);
});

test('frameStats of nothing is all zero', () => {
	assert.deepEqual(frameStats([]), { n: 0, p50: 0, p95: 0, fps: 0 });
});

test('frameStats leaves the given array in its order', () => {
	const a = [30, 10, 20];
	frameStats(a);
	assert.deepEqual(a, [30, 10, 20]);
});
