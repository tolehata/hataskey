/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告（設計 4.8）：いちばん軽い設定でも 5 秒の平均が 5 fps 以下なら出す。自動の画質なら、先にいちばん軽い設定を試す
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

test('at the lightest settings, 5 seconds averaging 5 fps or less warns', () => {
	const w = createLowSpecWatch();
	assert.deepEqual(run(w, { fps: 4, ms: 3000 }), []); // 読み込み直後の 3 秒は数えない
	assert.deepEqual(run(w, { fps: 4, ms: 4500 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 1000 }), ['warn']);
});

test('6 fps never warns', () => {
	const w = createLowSpecWatch();
	assert.deepEqual(run(w, { fps: 6, ms: 30000 }), []);
});

test('with automatic quality that is not yet the lightest, it first asks to try the lightest settings', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 3000, lowest: false, auto: true });
	assert.deepEqual(run(w, { fps: 4, ms: 5500, lowest: false, auto: true }), ['probe']);
	// 試したあとは数え直し（3 秒数えない）、いちばん軽い設定でもまだ遅ければ warn
	assert.deepEqual(run(w, { fps: 4, ms: 3000 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 5500 }), ['warn']);
});

test('settings chosen by hand that are not the lightest never warn', () => {
	const w = createLowSpecWatch();
	assert.deepEqual(run(w, { fps: 2, ms: 30000, lowest: false, auto: false }), []);
});

test('hold skips the next 3 seconds (after coming back from the background)', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 3000 });
	run(w, { fps: 4, ms: 4000 });
	w.hold();
	assert.deepEqual(run(w, { fps: 4, ms: 3000 }), []); // 数えない
	assert.deepEqual(run(w, { fps: 4, ms: 4500 }), []); // 前の 4 秒は捨てた
	assert.deepEqual(run(w, { fps: 4, ms: 800 }), ['warn']);
});

test('once warned (or dismissed), it never warns again', () => {
	const w = createLowSpecWatch();
	run(w, { fps: 4, ms: 3000 });
	assert.deepEqual(run(w, { fps: 4, ms: 5500 }), ['warn']);
	assert.deepEqual(run(w, { fps: 1, ms: 60000 }), []);
	const d = createLowSpecWatch();
	d.dismiss();
	run(d, { fps: 4, ms: 3000 });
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
	run(w, { fps: 2, ms: 3000, lowest: false, low: true });
	assert.deepEqual(run(w, { fps: 2, ms: 5500, lowest: false, low: true }), ['floor']);
	assert.deepEqual(run(w, { fps: 2, ms: 3000 }), []); // 下げたあとは数え直す
	assert.deepEqual(run(w, { fps: 2, ms: 5500 }), ['warn']);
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
		assert.ok(at < 40000, `${fps} fps warned at ${Math.round(at)} ms`);
	}
});

test('a single long stall (a sleeping laptop, a debugger) is not counted, and the next 3 seconds are skipped', () => {
	// 5 秒の数えが終わって数え直した直後に固まると、1 コマだけで「5 秒で 1 コマ」になってしまう（8 秒＝3 秒数えない＋5 秒）
	for (const [lowest, auto, before] of [[false, true, 8010], [true, false, 8010], [true, false, 6700], [true, false, 13010]]) {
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
	// 長いコマは 1 コマ 500ms までしか数えないので、まだ 2 秒は数えない
	assert.deepEqual(run(w, { fps: 4, ms: 6000 }), []);
	assert.deepEqual(run(w, { fps: 4, ms: 1500 }), ['warn']);
});

test('a remembered device that now runs well is forgotten, and a still slow one stays remembered', () => {
	const good = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(good, { fps: 30, ms: 12000 }), []); // 3 秒数えず、10 秒の平均を待つ
	assert.deepEqual(run(good, { fps: 30, ms: 1500 }), ['forget']);
	assert.deepEqual(run(good, { fps: 30, ms: 60000 }), [], 'only once');
	const slow = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(slow, { fps: 4, ms: 60000 }), [], 'no warn and no probe while rechecking');
	const middling = createLowSpecWatch({ recheck: true });
	assert.deepEqual(run(middling, { fps: 8, ms: 60000 }), [], 'between 5 and 10 fps it stays remembered');
});
