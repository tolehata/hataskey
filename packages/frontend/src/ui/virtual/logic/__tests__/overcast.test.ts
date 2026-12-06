/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { sampleSky } from '../time-of-day.js';
import { applyOvercast } from '../overcast.js';

const noon = sampleSky(12, 6);
const spread = c => Math.max(...c) - Math.min(...c);

test('a clear day leaves the sky as it is', () => {
	assert.deepEqual(applyOvercast(noon, { kind: 'clear', intensity: 0 }), noon);
});

test('heavy rain greys out the blue sky and hides the stars', () => {
	const night = sampleSky(0, 6);
	const rainyNoon = applyOvercast(noon, { kind: 'rainHeavy', intensity: 1 });
	const rainyNight = applyOvercast(night, { kind: 'rainHeavy', intensity: 1 });
	assert.ok(spread(rainyNoon.skyTop) < spread(noon.skyTop) * 0.5, 'less blue');
	assert.ok(rainyNight.starAlpha < 0.25, 'stars mostly hidden');
});

test('rain that is only starting changes the sky only a little', () => {
	const starting = applyOvercast(noon, { kind: 'rainHeavy', intensity: 0.1 });
	assert.ok(Math.abs(spread(starting.skyTop) - spread(noon.skyTop)) < 0.05);
});
