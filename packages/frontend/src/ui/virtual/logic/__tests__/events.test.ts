/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { EventScheduler, FireStoke } from '../events.js';
import { createRng } from '../rng.js';

test('EventScheduler fires once when its interval has passed', () => {
	const s = new EventScheduler({ minMs: 1000, maxMs: 1000, rng: createRng(1) });
	assert.equal(s.update(999), false);
	assert.equal(s.update(1), true);
	assert.equal(s.update(16), false);
});

test('EventScheduler.trigger fires on the next update', () => {
	const s = new EventScheduler({ minMs: 60000, maxMs: 60000, rng: createRng(1) });
	s.trigger();
	assert.equal(s.update(0), true);
	assert.equal(s.update(0), false);
});

test('stoking many times never goes past full', () => {
	const f = new FireStoke();
	for (let i = 0; i < 10; i++) f.stoke();
	assert.equal(f.level, 1);
});

test('the stoked fire settles back over 10 seconds', () => {
	const f = new FireStoke();
	for (let i = 0; i < 3; i++) f.stoke();
	assert.equal(f.level, 1);
	for (let i = 0; i < 50; i++) f.update(100);
	assert.ok(Math.abs(f.level - 0.5) < 1e-6);
	for (let i = 0; i < 50; i++) f.update(100);
	assert.equal(f.level, 0);
});
