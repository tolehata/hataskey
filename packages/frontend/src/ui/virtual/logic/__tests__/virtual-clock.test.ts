/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createVirtualClock } from '../virtual-clock.js';

test('at normal speed the clock follows the real clock', () => {
	let real = 1_000_000;
	const clock = createVirtualClock(() => real);
	real += 5000;
	assert.equal(clock.now().getTime(), 1_005_000);
});

test('at 600 times speed one real second moves the clock ten minutes', () => {
	let real = 1_000_000;
	const clock = createVirtualClock(() => real);
	clock.setSpeed(600);
	real += 1000;
	assert.equal(clock.now().getTime(), 1_000_000 + 600_000);
});

test('changing the speed keeps the time already reached', () => {
	let real = 0;
	const clock = createVirtualClock(() => real);
	clock.setSpeed(60);
	real += 1000;
	clock.setSpeed(1);
	real += 1000;
	assert.equal(clock.now().getTime(), 60_000 + 1000);
	assert.equal(clock.speed, 1);
});
