/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 鳴らす仕組みのうち、Web Audio を使わない決まり（落とす順・古い処理を捨てる番号・鳴らしてよいか）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { loadOrder, Generation, shouldRun } from '../sound-engine.js';

const SOUNDS = [
	{ id: 'fire-a', kind: 'loop' },
	{ id: 'wave', kind: 'loop' },
	{ id: 'pop-01', kind: 'shot' },
	{ id: 'night', kind: 'loop' },
	{ id: 'horn', kind: 'shot' },
	{ id: 'rain-heavy', kind: 'loop' },
];

test('loops that are needed now come first, then the short sounds, then the rest of the loops', () => {
	const order = loadOrder(SOUNDS, { 'fire-a': 0.8, wave: 0.5, night: 0, 'rain-heavy': 0.1 }, new Set());
	assert.deepEqual(order, ['fire-a', 'wave', 'rain-heavy', 'pop-01', 'horn', 'night']);
});

test('sounds already loaded are left out of the order', () => {
	const order = loadOrder(SOUNDS, { 'fire-a': 0.8, wave: 0.5 }, new Set(['fire-a', 'pop-01']));
	assert.deepEqual(order, ['wave', 'horn', 'night', 'rain-heavy']);
});

test('loops with no target yet wait behind the short sounds', () => {
	assert.deepEqual(loadOrder(SOUNDS, {}, new Set()), ['pop-01', 'horn', 'fire-a', 'wave', 'night', 'rain-heavy']);
});

test('an older generation number is no longer current', () => {
	const g = new Generation();
	const a = g.next();
	const b = g.next();
	assert.equal(g.isCurrent(a), false);
	assert.equal(g.isCurrent(b), true);
});

test('sound runs only when it is on, audible and the tab is showing', () => {
	assert.equal(shouldRun({ enabled: true, volume: 0.7, hidden: false }), true);
	assert.equal(shouldRun({ enabled: true, volume: 0, hidden: false }), false);
	assert.equal(shouldRun({ enabled: false, volume: 0.7, hidden: false }), false);
	assert.equal(shouldRun({ enabled: true, volume: 0.7, hidden: true }), false);
});
