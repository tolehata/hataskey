/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// いつも火のそばにいるハタキュ（hatakyu.js）：座る場所と、時刻・天気で替わる絵。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { HATAKYU_SEAT, HATAKYU_POSES, hatakyuPose } from '../hatakyu.js';
import { MASCOT_SEAT } from '../mascot.js';

const w = (kind, intensity = 1) => ({ kind, intensity });

test('Hatakyu sits on the near right of the fire, mirroring the mascot chair', () => {
	assert.ok(HATAKYU_SEAT.x > 0.4 && HATAKYU_SEAT.x < 1.0);
	assert.ok(HATAKYU_SEAT.z > 0);
	assert.ok(Math.hypot(HATAKYU_SEAT.x - MASCOT_SEAT.x, HATAKYU_SEAT.z - MASCOT_SEAT.z) > 0.9);
});

test('Hatakyu listens to music by default, looks at the stars at night, holds an umbrella in the rain and shivers in the snow', () => {
	assert.equal(hatakyuPose({ hour: 15, weather: w('clear') }), 'listening-music');
	assert.equal(hatakyuPose({ hour: 21, weather: w('clear') }), 'stargazing');
	assert.equal(hatakyuPose({ hour: 2, weather: w('clear') }), 'stargazing');
	assert.equal(hatakyuPose({ hour: 5, weather: w('clear') }), 'listening-music');
	assert.equal(hatakyuPose({ hour: 15, weather: w('rainLight') }), 'umbrella-rain');
	assert.equal(hatakyuPose({ hour: 21, weather: w('rainHeavy') }), 'umbrella-rain');
	assert.equal(hatakyuPose({ hour: 9, weather: w('snow') }), 'cold-shivering');
	// 桜・落ち葉・風は、いつもの絵
	assert.equal(hatakyuPose({ hour: 15, weather: w('sakura') }), 'listening-music');
	// 降りはじめ・やみかけ（弱い間）は、まだ・もう傘をささない
	assert.equal(hatakyuPose({ hour: 15, weather: w('rainLight', 0.2) }), 'listening-music');
});

test('every pose Hatakyu can take has a picture, and waving is among them for a tap', () => {
	for (const p of ['listening-music', 'stargazing', 'umbrella-rain', 'cold-shivering', 'waving']) assert.ok(HATAKYU_POSES.includes(p), p);
});
