/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ShadowSchedule } from '../shadow-schedule.js';

const UP = { x: 0, y: 1, z: 0 };
const run = (s, frames, dt = 1000 / 60, dir = UP) => Array.from({ length: frames }, () => s.next(dt, dir));

test('at start the fire shadow is drawn first, then the sun, then nothing while still', () => {
	const s = new ShadowSchedule(); s.setSway(false);
	assert.deepEqual(run(s, 4), [{ fire: true, sun: false }, { fire: false, sun: true }, { fire: false, sun: false }, { fire: false, sun: false }]);
});

test('markDirty refreshes both shadows on different frames', () => {
	const s = new ShadowSchedule(); s.setSway(false); run(s, 3);
	s.markDirty();
	assert.deepEqual(run(s, 3), [{ fire: true, sun: false }, { fire: false, sun: true }, { fire: false, sun: false }]);
});

test('with sway on, about 6 fire and 2 sun refreshes a second, never on the same frame', () => {
	const s = new ShadowSchedule(); s.setSway(true); run(s, 2);
	const r = run(s, 60);
	const fire = r.filter(x => x.fire).length, sun = r.filter(x => x.sun).length;
	assert.ok(fire >= 5 && fire <= 7, `fire ${fire}`);
	assert.ok(sun >= 1 && sun <= 3, `sun ${sun}`);
	assert.ok(r.every(x => !(x.fire && x.sun)));
});

test('setFireHz(3) halves the fire refreshes', () => {
	const s = new ShadowSchedule(); s.setSway(true); s.setFireHz(3); run(s, 2);
	const fire = run(s, 60).filter(x => x.fire).length;
	assert.ok(fire >= 2 && fire <= 4, `fire ${fire}`);
});

test('the sun shadow follows a turn over 0.5 degrees, not a smaller one', () => {
	const s = new ShadowSchedule(); s.setSway(false); run(s, 3);
	const tilt = deg => ({ x: Math.sin(deg * Math.PI / 180), y: Math.cos(deg * Math.PI / 180), z: 0 });
	assert.equal(run(s, 2, 16, tilt(0.3)).some(x => x.sun), false);
	assert.equal(run(s, 2, 16, tilt(0.8)).some(x => x.sun), true);
});

test('a sun direction that is not unit length is still compared by angle', () => {
	const s = new ShadowSchedule(); s.setSway(false); run(s, 3, 16, { x: 0, y: 40, z: 0 });
	assert.equal(run(s, 2, 16, { x: 0, y: 5, z: 0 }).some(x => x.sun), false);
});

test('markDirty on every frame alternates the fire and sun shadows', () => {
	const s = new ShadowSchedule(); s.setSway(false); run(s, 3);
	const r = Array.from({ length: 6 }, () => { s.markDirty(); return s.next(16, UP); });
	assert.deepEqual(r.map(x => (x.fire ? 'F' : x.sun ? 'S' : '-')).join(''), 'FSFSFS');
});

test('while the sun or moon is too dark to cast a shadow, the sun shadow is not drawn; it is drawn on the first lit frame (2026-12-10)', () => {
	const s = new ShadowSchedule(); s.setSway(true); run(s, 2);
	s.setSunLit(false);
	const dark = run(s, 120);
	assert.equal(dark.some(x => x.sun), false);
	// 火の影はそのまま回る
	assert.ok(dark.filter(x => x.fire).length >= 10);
	s.setSunLit(true);
	assert.ok(run(s, 2).some(x => x.sun), 'drawn within the first lit frames');
});

test('a markDirty or a turn of the light while dark is not lost: drawn once it is lit (2026-12-10)', () => {
	const s = new ShadowSchedule(); s.setSway(false); run(s, 3);
	s.setSunLit(false);
	s.markDirty();
	const tilt = { x: Math.sin(0.02), y: Math.cos(0.02), z: 0 };
	assert.equal(run(s, 5, 16, tilt).some(x => x.sun), false);
	s.setSunLit(true);
	assert.deepEqual(run(s, 2, 16, tilt).map(x => x.sun), [true, false]);
});

test('while the fire shadow is off (low quality) the sun shadow does not wait behind empty fire turns; the fire is drawn first once it is back on (2026-12-10)', () => {
	const s = new ShadowSchedule(); s.setSway(false);
	s.setFireOn(false);
	assert.deepEqual(run(s, 2), [{ fire: false, sun: true }, { fire: false, sun: false }]);
	s.markDirty();
	assert.deepEqual(run(s, 2), [{ fire: false, sun: true }, { fire: false, sun: false }]);
	s.setFireOn(true);
	assert.deepEqual(run(s, 2), [{ fire: true, sun: false }, { fire: false, sun: false }]);
});
