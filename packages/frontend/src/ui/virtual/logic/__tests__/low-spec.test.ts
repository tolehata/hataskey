/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告（設計 4.8）：読み込みのあと 15 秒の猶予をおき、いちばん軽い設定でも 8 秒の平均が 5 fps 以下なら出す。自動の画質なら、先にいちばん軽い設定を試す
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createLowSpecWatch, isLowest, loadLowSpec, saveLowSpec, forgetLowSpec } from '../low-spec.js';
import { QualityGovernor } from '../governor.js';

/** fps で ms のあいだ描いて、返ってきた合図を集める */
function run(watch, { fps, ms, lowest = true, auto = false, low = false }) {
	const out = [];
	const dt = 1000 / fps;
	for (let t = 0; t < ms; t += dt) {
		const r = watch.frame({ dtMs: dt, lowest, auto, low });
		if (r) out.push(r);
	}
	return out;
}

test('at the lightest settings, after a 15 second grace, 8 seconds averaging 5 fps or less warns', () => {
	const w = createLowSpecWatch();
	assert.deepEqual(run(w, { fps: 4, ms: 15000 }), []); // 読み込みのあとの 15 秒は数えない（猶予）
	assert.deepEqual(run(w, { fps: 4, ms: 7500 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 1000 }), ['warn']);
});

test('a hold during the start grace does not shorten it', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 5000 });
	w.hold(); // 裏から戻った・画質を変えた（3 秒）。猶予の残り 10 秒より短いので、猶予のまま
	assert.deepEqual(run(w, { fps: 4, ms: 10000 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 7500 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 1000 }), ['warn']);
});

test('6 fps never warns', () => {
	const w = createLowSpecWatch();
	assert.deepEqual(run(w, { fps: 6, ms: 30000 }), []);
});

test('with automatic quality that is not yet the lightest, it first asks to try the lightest settings', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 15000, lowest: false, auto: true });
	assert.deepEqual(run(w, { fps: 4, ms: 8500, lowest: false, auto: true }), ['probe']);
	// 試したあとは数え直し（3 秒数えない）、いちばん軽い設定でもまだ遅ければ warn
	assert.deepEqual(run(w, { fps: 4, ms: 3000 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 8500 }), ['warn']);
});

test('settings chosen by hand that are not the lightest never warn', () => {
	const w = createLowSpecWatch();
	assert.deepEqual(run(w, { fps: 2, ms: 30000, lowest: false, auto: false }), []);
});

test('hold skips the next 3 seconds (after coming back from the background)', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 15000 });
	run(w, { fps: 4, ms: 6000 });
	w.hold();
	assert.deepEqual(run(w, { fps: 4, ms: 3000 }), []); // 数えない
	assert.deepEqual(run(w, { fps: 4, ms: 7500 }), []); // 前の 6 秒は捨てた
	assert.deepEqual(run(w, { fps: 4, ms: 800 }), ['warn']);
});

test('once warned (or dismissed), it never warns again', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 15000 });
	assert.deepEqual(run(w, { fps: 4, ms: 8500 }), ['warn']);
	assert.deepEqual(run(w, { fps: 1, ms: 60000 }), []);
	const d = createLowSpecWatch();
	d.dismiss();
	run(d, { fps: 4, ms: 15000 });
	assert.deepEqual(run(d, { fps: 1, ms: 60000 }), []);
});

test('the lightest settings are the low tier at half resolution or less (setting × automatic)', () => {
	assert.equal(isLowest({ tier: 'low', pixelRatio: 0.6, dynScale: 0.8 }), true); // 0.48
	assert.equal(isLowest({ tier: 'low', pixelRatio: 0.6, dynScale: 1 }), false); // 0.6
	assert.equal(isLowest({ tier: 'low', pixelRatio: 0.5, dynScale: 1 }), true);
	assert.equal(isLowest({ tier: 'medium', pixelRatio: 0.5, dynScale: 0.6 }), false);
});

test('the device is remembered once warned', () => {
	const mem = new Map();
	const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
	assert.equal(loadLowSpec(storage), false);
	saveLowSpec(storage);
	assert.equal(loadLowSpec(storage), true);
	const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
	assert.equal(loadLowSpec(broken), false);
	assert.doesNotThrow(() => saveLowSpec(broken));
});

test('forgetting the device stops the warning at the next start (for checking)', () => {
	const mem = new Map();
	const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
	saveLowSpec(storage);
	forgetLowSpec(storage);
	assert.equal(loadLowSpec(storage), false);
	const broken = { getItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
	assert.doesNotThrow(() => forgetLowSpec(broken));
});

// ── 最後の読み手の指摘（C1・I1）──

test('at the low tier above half resolution, a slow device first asks to drop the resolution to the floor, then warns', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 2, ms: 15000, lowest: false, low: true });
	assert.deepEqual(run(w, { fps: 2, ms: 8500, lowest: false, low: true }), ['floor']);
	assert.deepEqual(run(w, { fps: 2, ms: 3000 }), []); // 下げたあとは数え直す
	assert.deepEqual(run(w, { fps: 2, ms: 8500 }), ['warn']);
});

test('with the real governor, devices under 4 fps still reach the lightest settings and are warned', () => {
	// main.js と同じ配り方：probe ＝ 低の段（倍率 0.6）にして自動の解像度を下限へ、floor ＝ 自動の解像度を下限へ
	for (const [fps, auto] of [[1, true], [2, true], [3, true], [3.9, true], [4.5, true], [2, false]]) {
		const g = new QualityGovernor({ targetMs: 1000 / 60 });
		const w = createLowSpecWatch();
		let tier = auto ? 'medium' : 'low';
		let got = null;
		let at = 0;
		const dt = 1000 / fps;
		for (let t = 0; t < 120000 && got !== 'warn'; t += dt) {
			g.frame(dt);
			const pixelRatio = tier === 'low' ? 0.6 : 1;
			const r = w.frame({ dtMs: dt, lowest: isLowest({ tier, pixelRatio, dynScale: g.state.res }), auto, low: tier === 'low' });
			if (r === 'probe') { tier = 'low'; g.setTarget(1000 / 30); g.toFloor(); }
			if (r === 'floor') g.toFloor();
			if (r) { got = r; at = t; }
		}
		assert.equal(got, 'warn', `${fps} fps (auto ${auto})`);
		// 猶予の 15 秒は 1 コマ 500ms までしか数えないので、1 fps では 30 秒かかる。そこから試す・下げるを経ても 1 分ほどで届く
		assert.ok(at < 65000, `${fps} fps warned at ${Math.round(at)} ms`);
	}
});

test('a single long stall (a sleeping laptop, a debugger) is not counted, and the next 3 seconds are skipped', () => {
	// 8 秒の数えが終わって数え直した直後に固まると、1 コマだけで「8 秒で 1 コマ」になってしまう（23 秒＝15 秒の猶予＋8 秒）
	for (const [lowest, auto, before] of [[false, true, 23010], [true, false, 23010], [true, false, 19700], [true, false, 31010]]) {
		const w = createLowSpecWatch();
		run(w, { fps: 60, ms: before, lowest, auto });
		assert.equal(w.frame({ dtMs: 6000, lowest, auto }), null, `lowest ${lowest} after ${before} ms`);
		assert.deepEqual(run(w, { fps: 4, ms: 3000, lowest, auto }), [], 'skipped after the stall');
		assert.deepEqual(run(w, { fps: 60, ms: 30000, lowest, auto }), []);
	}
});

test('the start hold is not used up by a couple of long shader-compile frames', () => {
	const w = createLowSpecWatch();
	w.frame({ dtMs: 1500, lowest: true, auto: false });
	w.frame({ dtMs: 1500, lowest: true, auto: false });
	// 長いコマは 1 コマ 500ms までしか数えないので、猶予はまだ 14 秒残る（そのあと 8 秒数える）
	assert.deepEqual(run(w, { fps: 4, ms: 21000 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 1500 }), ['warn']);
});

test('a remembered device gets the same grace: one that now runs well is forgotten, one still slow is warned, one in between stays remembered', () => {
	// 覚えた端末も、起動の前には窓を出さない。読み込んで猶予をおいてから、10 秒の平均で見直す
	const good = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(good, { fps: 30, ms: 24000 }), []); // 15 秒の猶予のあと、10 秒の平均を待つ
	assert.deepEqual(run(good, { fps: 30, ms: 1500 }), ['forget']);
	assert.deepEqual(run(good, { fps: 30, ms: 60000 }), [], 'only once');
	const slow = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(slow, { fps: 4, ms: 24500 }), []);
	assert.deepEqual(run(slow, { fps: 4, ms: 1000 }), ['warn']);
	assert.deepEqual(run(slow, { fps: 1, ms: 60000 }), [], 'only once');
	const slowAuto = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(slowAuto, { fps: 4, ms: 26000, lowest: false, auto: true }), ['probe'], 'not yet the lightest: try the lightest settings first');
	const middling = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(middling, { fps: 8, ms: 60000 }), [], 'between 5 and 10 fps it stays remembered');
});
