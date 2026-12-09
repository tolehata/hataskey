/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isTap, pointerDownAction } from '../gesture.js';

test('a short press that barely moves is a tap', () => {
	assert.equal(isTap({ x: 100, y: 100, t: 0 }, { x: 104, y: 103, t: 220 }), true);
});

test('a press that slides across the screen is not a tap', () => {
	assert.equal(isTap({ x: 100, y: 100, t: 0 }, { x: 140, y: 100, t: 180 }), false);
});

test('a long press is not a tap', () => {
	assert.equal(isTap({ x: 100, y: 100, t: 0 }, { x: 100, y: 100, t: 900 }), false);
});

test('a press with no swipe going on starts one', () => {
	assert.equal(pointerDownAction(null, 3), 'start');
});

test('a second finger during a swipe is ignored, so the first finger still ends it', () => {
	assert.equal(pointerDownAction({ id: 3 }, 4), 'ignore');
});

test('the same pointer pressing again (its release was lost) starts over', () => {
	assert.equal(pointerDownAction({ id: 1 }, 1), 'restart');
});
