/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { sunTimes, sampleSky, TimeController, noonSunDeg, sunLightIntensity, moonLightIntensity } from '../time-of-day.js';

const diff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const at = (month, h, m = 0) => new Date(2026, month - 1, 15, h, m, 0);

test('sunTimes gives the December sunrise and sunset from the table', () => {
	assert.deepEqual(sunTimes(12), { rise: 6.75, set: 16.5 });
});

test('noon uses the day look for capsules, midnight shows every star', () => {
	assert.equal(sampleSky(12, 6).capsuleDay, 1);
	assert.equal(sampleSky(0, 6).starAlpha, 1);
});

test('the sky wraps around midnight without a seam', () => {
	assert.ok(diff(sampleSky(23.99, 1).skyTop, sampleSky(0, 1).skyTop) < 0.01);
});

test('the slow cycle crosses midnight without a jump in color', () => {
	let now = at(1, 23, 59);
	const tc = new TimeController({ now: () => now });
	tc.setMode('cycle');
	let prev = tc.state.skyTop;
	let crossed = false;
	let prevHour = tc.hour;
	for (let i = 0; i < 120; i++) {
		tc.update(2000);
		const cur = tc.state.skyTop;
		assert.ok(diff(prev, cur) < 0.02, `step ${i}: ${diff(prev, cur)}`);
		if (tc.hour < prevHour) crossed = true;
		prevHour = tc.hour;
		prev = cur;
	}
	assert.ok(crossed, 'the cycle should pass midnight');
});

test('after a long time hidden, the clock mode eases to the new time over 30 seconds', () => {
	let now = at(6, 12);
	const tc = new TimeController({ now: () => now });
	const noon = sampleSky(12, 6).skyTop;
	assert.ok(diff(tc.state.skyTop, noon) < 0.01, 'opens straight on the current time');
	now = at(6, 21);
	tc.update(100);
	assert.ok(diff(tc.state.skyTop, noon) < 0.05, 'still close to noon right after coming back');
	for (let i = 0; i < 300; i++) tc.update(100);
	assert.ok(diff(tc.state.skyTop, sampleSky(21, 6).skyTop) < 0.01, 'reaches the 21:00 sky after 30 seconds');
});

test('the debug slider can jump to an hour at once', () => {
	let now = at(6, 21);
	const tc = new TimeController({ now: () => now });
	tc.setMode('fixed', 6.5, { instant: true });
	tc.update(16);
	assert.ok(diff(tc.state.skyTop, sampleSky(6.5, 6).skyTop) < 0.01);
});

test('switching to a fixed hour keeps the sky for a moment and arrives after 30 seconds', () => {
	let now = at(6, 21);
	const tc = new TimeController({ now: () => now });
	const before = tc.state.skyTop;
	tc.setMode('fixed', 12);
	tc.update(16);
	assert.ok(diff(tc.state.skyTop, before) < 0.01);
	for (let i = 0; i < 300; i++) tc.update(100);
	assert.ok(diff(tc.state.skyTop, sampleSky(12, 6).skyTop) < 0.01);
	assert.equal(Math.round(tc.hour), 12);
});

test('the December noon sun stands low (about 32°, Tokyo), so it reaches deep under the eaves', () => {
	const d = noonSunDeg(12);
	assert.ok(d > 30 && d < 34, `got ${d}`);
});

test('the noon sun is capped at 48° so daylight always steps onto the deck', () => {
	assert.equal(noonSunDeg(6), 48);
	assert.equal(noonSunDeg(9), 48);
	const mar = noonSunDeg(3);
	assert.ok(mar > 42 && mar < 48, `got ${mar}`);
});

test('the moon rises and sets without a jump in height', () => {
	for (const month of [1, 6, 12]) {
		let prev = sampleSky(0, month).moonElevation;
		for (let m = 1; m <= 24 * 60; m++) {
			const e = sampleSky(m / 60, month).moonElevation;
			assert.ok(Math.abs(e - prev) < 0.01, `month ${month}: jumps ${(e - prev).toFixed(3)} at ${(m / 60).toFixed(2)}h`);
			prev = e;
		}
	}
});

test('after a long time hidden, the sun direction (shownHour) eases with the colors instead of jumping', () => {
	let now = at(6, 9);
	const tc = new TimeController({ now: () => now });
	assert.ok(Math.abs(tc.shownHour - 9) < 0.01);
	now = at(6, 15);
	tc.update(100);
	assert.ok(Math.abs(tc.shownHour - 9) < 0.1, `right after coming back the sun is still near 09:00 (got ${tc.shownHour})`);
	for (let i = 0; i < 300; i++) tc.update(100);
	assert.ok(Math.abs(tc.shownHour - 15) < 0.01, `after 30 seconds the sun is at 15:00 (got ${tc.shownHour})`);
});

test('the eased sun direction takes the short way around midnight', () => {
	let now = at(6, 21);
	const tc = new TimeController({ now: () => now });
	tc.setMode('fixed', 23, { instant: true });
	tc.update(16);
	tc.setMode('fixed', 1);
	for (let i = 0; i < 150; i++) tc.update(100);
	const mid = tc.shownHour;
	assert.ok(mid > 23 || mid < 1, `halfway it passes midnight, not noon (got ${mid})`);
	for (let i = 0; i < 160; i++) tc.update(100);
	assert.ok(Math.abs(tc.shownHour - 1) < 0.01);
});

test('the controller says it is moving the sky until the 30-second change is over', () => {
	const now = at(12, 13);
	const tc = new TimeController({ now: () => now });
	tc.update(16);
	assert.equal(tc.transitioning, false);
	tc.setMode('fixed', 2);
	assert.equal(tc.transitioning, true);
	for (let i = 0; i < 299; i++) tc.update(100);
	assert.equal(tc.transitioning, true);
	tc.update(100);
	assert.equal(tc.transitioning, false);
});

test('an instant change never reports moving the sky', () => {
	const now = at(12, 13);
	const tc = new TimeController({ now: () => now });
	tc.setMode('fixed', 2, { instant: true });
	assert.equal(tc.transitioning, false);
	tc.update(16);
	assert.equal(tc.transitioning, false);
});

test('the sunlight keeps its strength while the sun is clear of the ridges', () => {
	assert.equal(sunLightIntensity(1, 1, 1), 3.0);
	assert.equal(sunLightIntensity(0, 1, 1), 0.4);
	assert.ok(Math.abs(sunLightIntensity(0.5, 0.6, 1) - (0.4 + 2.6 * 0.5 ** 0.7) * 0.6) < 1e-12);
});

test('the sunlight fades out as the sun sinks behind the ridges, before it reaches the horizon', () => {
	assert.equal(sunLightIntensity(0.2, 1, 0), 0);
	assert.ok(Math.abs(sunLightIntensity(0.2, 1, 0.5) - sunLightIntensity(0.2, 1, 1) / 2) < 1e-12);
});

test('the moonlight keeps its strength over the ridges and is gone while the moon is behind them', () => {
	assert.equal(moonLightIntensity(1, 1), 0.25);
	assert.equal(moonLightIntensity(0.6, 0), 0);
});
