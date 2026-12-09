/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask / HataGoes の集中タイマー（packages/frontend/src/utility/hatagoes-focus-timer.ts）と同じふるまいか

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createFocusTimer, normalizeFocusTimer, startFocusTimer, pauseFocusTimer, resetFocusTimer, configureFocusTimer, focusTimerKey, readFocusTimer, writeFocusTimer, formatRemaining, focusProgress } from '../focus-timer.js';

const MIN = 60_000;
const memoryStorage = () => { const m = new Map(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('a new timer is an idle 25-minute focus with 25/5 lengths', () => {
	const t = createFocusTimer();
	assert.deepEqual(t, { mode: 'focus', status: 'idle', endsAt: null, remainingMs: 25 * MIN, durationsMinutes: { focus: 25, break: 5 }, sessionDurationMs: 25 * MIN });
	assert.equal(createFocusTimer('break').remainingMs, 5 * MIN);
});

test('starting sets a deadline one session away', () => {
	const t = startFocusTimer(createFocusTimer(), 1000);
	assert.equal(t.status, 'running');
	assert.equal(t.endsAt, 1000 + 25 * MIN);
	assert.equal(t.remainingMs, 25 * MIN);
});

test('a running timer is projected from its deadline, never from stored ticks', () => {
	const t = startFocusTimer(createFocusTimer(), 0);
	assert.equal(normalizeFocusTimer(t, 10 * MIN).remainingMs, 15 * MIN);
});

test('passing the deadline finishes the focus without starting a break', () => {
	const t = normalizeFocusTimer(startFocusTimer(createFocusTimer(), 0), 26 * MIN);
	assert.equal(t.status, 'finished');
	assert.equal(t.mode, 'focus');
	assert.equal(t.remainingMs, 0);
	assert.equal(t.endsAt, null);
});

test('pausing keeps the remaining time and resuming continues from it', () => {
	const paused = pauseFocusTimer(startFocusTimer(createFocusTimer(), 0), 5 * MIN);
	assert.equal(paused.status, 'paused');
	assert.equal(paused.remainingMs, 20 * MIN);
	const resumed = startFocusTimer(paused, 60 * MIN);
	assert.equal(resumed.endsAt, 60 * MIN + 20 * MIN);
	assert.equal(resumed.sessionDurationMs, 25 * MIN);
});

test('reset returns to an idle session of the chosen mode, keeping the lengths', () => {
	const t = configureFocusTimer(createFocusTimer(), { focus: 45, break: 10 }, 0);
	const r = resetFocusTimer(startFocusTimer(t, 0), 'break');
	assert.equal(r.status, 'idle');
	assert.equal(r.mode, 'break');
	assert.equal(r.remainingMs, 10 * MIN);
});

test('changing lengths during a session keeps its deadline; when idle it applies now', () => {
	const running = startFocusTimer(createFocusTimer(), 0);
	const c = configureFocusTimer(running, { focus: 60, break: 20 }, MIN);
	assert.equal(c.endsAt, 25 * MIN);
	assert.deepEqual(c.durationsMinutes, { focus: 60, break: 20 });
	assert.equal(configureFocusTimer(createFocusTimer(), { focus: 15, break: 5 }, 0).remainingMs, 15 * MIN);
});

test('lengths outside 1–1440 whole minutes are ignored', () => {
	const t = createFocusTimer();
	for (const focus of [0, 1441, 2.5]) assert.deepEqual(configureFocusTimer(t, { focus, break: 5 }, 0), t);
});

test('a deadline farther than one session away is treated as corrupt', () => {
	const bogus = { ...createFocusTimer(), status: 'running', endsAt: 99 * MIN };
	assert.equal(normalizeFocusTimer(bogus, 0).status, 'idle');
	assert.equal(normalizeFocusTimer('nope', 0).status, 'idle');
});

test('the record uses the same key as Hatask and HataGoes and survives a round trip', () => {
	assert.equal(focusTimerKey('u1'), 'hatagoes:state:u1:focus-timer');
	const s = memoryStorage();
	const t = startFocusTimer(createFocusTimer(), 0);
	writeFocusTimer(s, 'u1', t, 0);
	assert.ok(s.m.has('hatagoes:state:u1:focus-timer'));
	assert.equal(readFocusTimer(s, 'u1', 5 * MIN).remainingMs, 20 * MIN);
});

test('unavailable storage falls back quietly', () => {
	const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
	assert.equal(readFocusTimer(throwing, 'u1', 0).status, 'idle');
	assert.doesNotThrow(() => writeFocusTimer(throwing, 'u1', createFocusTimer(), 0));
});

test('remaining time reads as MM:SS, rounding seconds up', () => {
	assert.equal(formatRemaining(25 * MIN), '25:00');
	assert.equal(formatRemaining(59_001), '01:00');
	assert.equal(formatRemaining(0), '00:00');
	assert.equal(formatRemaining(61 * MIN), '61:00');
});

test('progress runs from 0 when idle to 1 when finished', () => {
	assert.equal(focusProgress(createFocusTimer()), 0);
	const half = normalizeFocusTimer(startFocusTimer(createFocusTimer(), 0), 12.5 * MIN);
	assert.equal(focusProgress(half), 0.5);
	assert.equal(focusProgress(normalizeFocusTimer(startFocusTimer(createFocusTimer(), 0), 30 * MIN)), 1);
});
