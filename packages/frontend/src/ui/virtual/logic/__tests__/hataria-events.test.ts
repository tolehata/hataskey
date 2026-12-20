/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { eventsAt, shotSeconds, shotAt, shotOverlap } from '../hataria-events.js';

const night = { capsuleDay: 0, sunElevation: -0.8 };
const day = { capsuleDay: 1, sunElevation: 0.8 };
const rain = { kind: 'rainHeavy', intensity: 1 };
const fixture = [
	{ kind: 'liner', startMs: 290000, endMs: 320000, seed: 47 },
	{ kind: 'aurora', startMs: 290000, endMs: 380000, seed: 14 },
	{ kind: 'meteors', startMs: 290000, endMs: 360000, seed: 13 },
] as const;

test('同じ通過は端末の時刻設定に依存しない。開始を含み終了は含まず、未同期では出さない', () => {
	assert.deepEqual(eventsAt(null, night), []);
	assert.equal(eventsAt(290000, day, undefined, fixture)[0].progress, 0);
	const events = eventsAt(305000, night, undefined, fixture);
	assert.deepEqual(events[0], eventsAt(305000, day, rain, fixture)[0]);
	assert.equal(events[0].progress, 0.5);
	assert.equal(eventsAt(320000, day, rain, fixture).length, 0);
	assert.equal(eventsAt(305000, night, rain, fixture).length, 1);
	assert.equal(shotAt(eventsAt(325000, night, undefined, fixture)), null);
});

test('複合演出を最長の1件にまとめて、周の境界で重ねずに数える', () => {
	assert.equal(shotSeconds([]), 0);
	assert.equal(shotSeconds(['aurora', 'meteors']), 25);
	assert.equal(shotSeconds(['aurora', 'meteors', 'liner']), 30);
	assert.equal(shotOverlap(fixture, 0, 300000), 10000);
	assert.equal(shotOverlap(fixture, 300000, 600000), 20000);
	assert.equal(shotAt(eventsAt(300000, night, undefined, fixture))?.kind, 'liner');
});

test('予定表の再現性・前の時間枠の拾い直しと7種類の出現', () => {
	const kinds = new Set();
	for (let ms = 0; ms < 7200000; ms += 5000) {
		for (const [sky, weather] of [[night, undefined], [night, rain], [{ capsuleDay: 0.5, sunElevation: 0.02 }, undefined]] as const) {
			for (const e of eventsAt(ms, sky, weather)) {
				kinds.add(e.kind);
				assert.ok(e.progress >= 0 && e.progress < 1);
				assert.ok(eventsAt(e.endMs - 1, sky, weather).some(last => e.id === last.id));
			}
		}
	}
	assert.equal(kinds.size, 7);
});
