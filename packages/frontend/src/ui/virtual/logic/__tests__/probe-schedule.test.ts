/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 明るさを測る間合い：0.4 秒ごと、読み取りは一度に 1 つ、組み直す前の読み取りは捨てる（小さなUI 仕様 5.5）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createProbeSchedule } from '../probe-schedule.js';

test('measures every 400 ms', () => {
	const s = createProbeSchedule();
	assert.equal(s.update(399), false);
	assert.equal(s.update(1), true);
	const t = createProbeSchedule();
	assert.equal(t.update(400), true);
	t.finish(t.begin());
	assert.equal(t.update(399), false);
	assert.equal(t.update(1), true);
});

test('never starts a second reading while one is running', () => {
	const s = createProbeSchedule();
	s.update(400);
	s.begin();
	assert.equal(s.busy, true);
	for (let i = 0; i < 100; i++) assert.equal(s.update(100), false);
});

test('a reading that finishes after a rebuild is dropped', () => {
	const s = createProbeSchedule();
	s.update(400);
	const t = s.begin();
	s.invalidate();
	assert.equal(s.finish(t), false);
	assert.equal(s.busy, false);
	assert.equal(s.update(400), true);
	const u = s.begin();
	assert.equal(s.finish(u), true);
});

test('移動中は測らず、待ち時間を満たしたら扉が開いた最初のコマで測る', () => {
	const s = createProbeSchedule();
	assert.equal(s.update(220, false), false);
	assert.equal(s.update(200, false), false);
	assert.equal(s.update(900, false), false);
	assert.equal(s.update(0, true), true);
	s.finish(s.begin());
	assert.equal(s.update(399), false);
	assert.equal(s.update(1), true);
});
