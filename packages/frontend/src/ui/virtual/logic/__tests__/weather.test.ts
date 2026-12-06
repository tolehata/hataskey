/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { seasonOf, WeatherDirector, pickWeather, weatherWeights, PICK_RAMP_MS } from '../weather.js';
import { createRng } from '../rng.js';

const run = (wd, ms, step = 100) => { for (let t = 0; t < ms; t += step) wd.update(step); };

test('seasonOf maps months to seasons', () => {
	assert.equal(seasonOf(3), 'spring');
	assert.equal(seasonOf(12), 'winter');
	assert.equal(seasonOf(2), 'winter');
	assert.equal(seasonOf(8), 'summer');
	assert.equal(seasonOf(10), 'autumn');
});

test('January picks snow about half the time', () => {
	const rng = createRng(7);
	let snow = 0;
	for (let i = 0; i < 1000; i++) if (pickWeather(1, rng) === 'snow') snow++;
	assert.ok(snow >= 450 && snow <= 650, `snow ${snow}`);
});

test('each month has weights that add up to one, and out-of-season weather never appears', () => {
	// 雪は冬（12〜2 月）、桜は 3〜4 月、落ち葉は 10〜11 月だけ
	const only = { snow: [12, 1, 2], sakura: [3, 4], leaves: [10, 11] };
	for (let m = 1; m <= 12; m++) {
		const w = weatherWeights(m);
		const sum = Object.values(w).reduce((a, b) => a + b, 0);
		assert.ok(Math.abs(sum - 1) < 1e-9, `month ${m} sums to ${sum}`);
		for (const [kind, months] of Object.entries(only)) {
			if (!months.includes(m)) assert.equal(w[kind] ?? 0, 0, `${kind} in month ${m}`);
		}
	}
});

test('in its peak month the season\'s own weather comes up more often than clear skies', () => {
	const peak = [[1, ['snow']], [4, ['sakura']], [6, ['rainLight', 'rainHeavy']], [11, ['leaves']]];
	for (const [m, kinds] of peak) {
		const w = weatherWeights(m);
		const own = kinds.reduce((a, k) => a + (w[k] ?? 0), 0);
		assert.ok(own > w.clear, `month ${m}: ${own} vs clear ${w.clear}`);
	}
	// 夏（7〜8 月）は夕立の強い雨が、春より出やすい
	assert.ok(weatherWeights(8).rainHeavy > (weatherWeights(4).rainHeavy ?? 0));
});

test('the weather drifts only among the month\'s own kinds', () => {
	let sakura = 0;
	for (let seed = 1; seed <= 40; seed++) {
		const wd = new WeatherDirector({ month: 4, rng: createRng(seed) });
		const seen = new Set([wd.state.kind]);
		for (let t = 0; t < 3 * 3600000; t += 10000) {
			wd.update(10000);
			seen.add(wd.state.kind);
		}
		assert.ok(!seen.has('snow') && !seen.has('leaves'), `seed ${seed}: ${[...seen]}`);
		if (seen.has('sakura')) sakura++;
	}
	// 4 月は、ほとんどの日に桜が舞う
	assert.ok(sakura >= 30, `sakura on ${sakura} of 40`);
});

test('a fixed heavy rain is half strength at 45 seconds and full at 90', () => {
	const wd = new WeatherDirector({ month: 7, rng: createRng(1) });
	wd.setFixed('rainHeavy');
	run(wd, 45000);
	assert.equal(wd.state.kind, 'rainHeavy');
	assert.ok(wd.state.intensity >= 0.4 && wd.state.intensity <= 0.6, `intensity ${wd.state.intensity}`);
	run(wd, 45000);
	assert.ok(Math.abs(wd.state.intensity - 1) < 1e-6);
});

test('changing the weather mid-ramp fades out from where it is, then swaps', () => {
	const wd = new WeatherDirector({ month: 7, rng: createRng(1) });
	wd.setFixed('rainHeavy');
	run(wd, 45000);
	const before = wd.state.intensity;
	wd.setFixed('snow');
	wd.update(100);
	assert.ok(wd.state.intensity < before && wd.state.intensity > 0, 'starts fading, does not vanish');
	assert.equal(wd.state.kind, 'rainHeavy');
	let sawZeroBeforeSnow = false;
	for (let i = 0; i < 2000 && wd.state.kind !== 'snow'; i++) {
		wd.update(100);
		if (wd.state.intensity === 0) sawZeroBeforeSnow = true;
	}
	assert.equal(wd.state.kind, 'snow');
	assert.ok(sawZeroBeforeSnow || wd.state.intensity < 0.01);
	let prev = wd.state.intensity;
	wd.setFixed(null);
	for (let i = 0; i < 3000; i++) {
		wd.update(100);
		assert.ok(Math.abs(wd.state.intensity - prev) < 0.02, `jump at ${i}`);
		prev = wd.state.intensity;
	}
});

test('a weather picked from the menu replaces the current one within a few seconds, then later changes drift slowly again', () => {
	const wd = new WeatherDirector({ month: 7, rng: createRng(1) });
	wd.setFixed('rainHeavy');
	run(wd, 90000);
	assert.ok(Math.abs(wd.state.intensity - 1) < 1e-6);
	assert.ok(PICK_RAMP_MS > 0 && PICK_RAMP_MS <= 8000, `PICK_RAMP_MS ${PICK_RAMP_MS}`);
	wd.setFixed('snow', { rampMs: PICK_RAMP_MS });
	// 1 秒で目に見えて弱まる
	run(wd, 1000);
	assert.ok(wd.state.intensity < 0.95, `intensity ${wd.state.intensity}`);
	// 選んでから PICK_RAMP_MS で入れ替わり、もう PICK_RAMP_MS で強さいっぱい
	run(wd, PICK_RAMP_MS - 1000 + 100);
	assert.equal(wd.state.kind, 'snow');
	run(wd, PICK_RAMP_MS);
	assert.ok(Math.abs(wd.state.intensity - 1) < 1e-6, `intensity ${wd.state.intensity}`);
	// 速いのは選んだ 1 回だけ：次の移り変わりはいつもの 90 秒
	wd.setFixed('clear');
	run(wd, 45000);
	assert.equal(wd.state.kind, 'snow');
	assert.ok(wd.state.intensity >= 0.4 && wd.state.intensity <= 0.6, `intensity ${wd.state.intensity}`);
});

test('the wind eases toward its target over 20 seconds without jumps', () => {
	const wd = new WeatherDirector({ month: 1, rng: createRng(3) });
	wd.setFixed('wind');
	let prev = wd.state.wind.strength;
	for (let i = 0; i < 200; i++) {
		wd.update(100);
		assert.ok(Math.abs(wd.state.wind.strength - prev) < 0.01);
		prev = wd.state.wind.strength;
	}
	assert.ok(Math.abs(wd.state.wind.strength - 0.7) < 0.05, `wind ${wd.state.wind.strength}`);
});

test('clear weather always has zero intensity', () => {
	const wd = new WeatherDirector({ month: 5, rng: createRng(2) });
	wd.setFixed('clear');
	run(wd, 200000);
	assert.equal(wd.state.kind, 'clear');
	assert.equal(wd.state.intensity, 0);
});
