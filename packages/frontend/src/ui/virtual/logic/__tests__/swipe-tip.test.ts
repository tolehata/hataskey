/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createSwipeTipGate, loadSwipeTipSeen, saveSwipeTipSeen, SWIPE_TIP_DELAY_MS } from '../swipe-tip.js';

const memory = () => {
	const m = new Map();
	return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('the tip shows once, after resting on the fire page for the delay', () => {
	assert.equal(SWIPE_TIP_DELAY_MS, 2500);
	const gate = createSwipeTipGate({ seen: false });
	assert.equal(gate.state, 'waiting');
	assert.equal(gate.update(2000, { onFire: 1, blocked: false }), false);
	assert.equal(gate.update(499, { onFire: 1, blocked: false }), false);
	assert.equal(gate.update(1, { onFire: 1, blocked: false }), true);
	assert.equal(gate.state, 'showing');
	assert.equal(gate.update(5000, { onFire: 1, blocked: false }), false);
});

test('leaving the fire page or another notice restarts the wait', () => {
	const gate = createSwipeTipGate({ seen: false });
	gate.update(2400, { onFire: 1, blocked: false });
	gate.update(16, { onFire: 0.9, blocked: false });
	assert.equal(gate.update(2400, { onFire: 1, blocked: false }), false);
	gate.update(16, { onFire: 1, blocked: true });
	assert.equal(gate.update(2400, { onFire: 1, blocked: false }), false);
	assert.equal(gate.update(100, { onFire: 1, blocked: false }), true);
});

test('someone who already moved between pages, or saw it, never gets the tip', () => {
	const moved = createSwipeTipGate({ seen: false });
	moved.update(1000, { onFire: 1, blocked: false });
	assert.equal(moved.done(), 'waiting');
	assert.equal(moved.state, 'done');
	assert.equal(moved.update(9999, { onFire: 1, blocked: false }), false);
	const seen = createSwipeTipGate({ seen: true });
	assert.equal(seen.state, 'done');
	assert.equal(seen.update(9999, { onFire: 1, blocked: false }), false);
});

test('closing the shown tip reports that it was showing', () => {
	const gate = createSwipeTipGate({ seen: false, delayMs: 10 });
	gate.update(10, { onFire: 1, blocked: false });
	assert.equal(gate.done(), 'showing');
	assert.equal(gate.done(), 'done');
});

test('whether the tip was seen is kept on the device', () => {
	const s = memory();
	assert.equal(loadSwipeTipSeen(s), false);
	saveSwipeTipSeen(s);
	assert.equal(s.getItem('campfire-mock:swipe-tip'), 'seen');
	assert.equal(loadSwipeTipSeen(s), true);
	assert.equal(loadSwipeTipSeen({ getItem: () => { throw new Error('blocked'); } }), false);
});
