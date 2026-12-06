/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { QualityGovernor } from '../governor.js';
import { FramePacer } from '../loop.js';

const feed = (g, ms, count) => { let changed = 0; for (let i = 0; i < count; i++) if (g.frame(typeof ms === 'function' ? ms(g.state) : ms)) changed++; return changed; };
// 段を下げるほど軽くなる重さ（一番上 48ms → 一番下 24ms。下げる効果はあるが、目標の 16.7ms には届かない）
// 画面の更新（hz）ごとに FramePacer が描くと決めたコマだけを渡す（GPU は空いている）。段が変わった回数を返す
const paced = (g, hz, cap, seconds) => {
	const pacer = new FramePacer(); const v = 1000 / hz;
	let t = 0, last = null, changes = 0;
	while (t < seconds * 1000) { t += v; if (!pacer.shouldRender(t, cap)) continue; if (last != null && g.frame(t - last)) changes++; last = t; }
	return changes;
};
const TOP = { res: 1, post: 0, fireHz: 6 };
const heavy = st => 24 + 40 * (st.res - 0.6) + (st.post === 0 ? 6 : 0) + (st.fireHz === 6 ? 2 : 0);

test('steady frames at the target change nothing', () => {
	const g = new QualityGovernor({ targetMs: 16.7 });
	feed(g, 16, 600);
	assert.deepEqual(g.state, { res: 1, post: 0, fireHz: 6 });
});

test('slow frames lower the resolution in 0.1 steps, at most once per 1.5 s, down to 0.6', () => {
	const g = new QualityGovernor({ targetMs: 16.7 });
	let t = 0; const at = [];
	while (t < 16000) { const ms = heavy(g.state); t += ms; if (g.frame(ms)) at.push(t); }
	assert.equal(g.state.res, 0.6);
	for (let i = 1; i < 4; i++) assert.ok(at[i] - at[i - 1] >= 1500);
});

test('after the resolution bottoms out, post detail then the fire shadow rate go down', () => {
	const g = new QualityGovernor({ targetMs: 16.7 });
	feed(g, heavy, 2000);
	assert.deepEqual(g.state, { res: 0.6, post: 1, fireHz: 3 });
});

test('fast frames for 3 s bring things back in reverse order', () => {
	const g = new QualityGovernor({ targetMs: 16.7 });
	feed(g, heavy, 2000);
	feed(g, 8, 250);  // 2 秒: まだ戻さない
	assert.equal(g.state.fireHz, 3);
	feed(g, 8, 200);
	assert.equal(g.state.fireHz, 6);
	assert.equal(g.state.post, 1);
});

test('a pinned resolution is never changed', () => {
	const g = new QualityGovernor({ targetMs: 16.7 }); g.pinRes(true);
	feed(g, heavy, 2000);
	assert.deepEqual(g.state, { res: 1, post: 1, fireHz: 3 });
});

test('frames over 250ms and frames during hold are ignored', () => {
	const g = new QualityGovernor({ targetMs: 16.7 });
	feed(g, 400, 100);
	g.hold(1500); feed(g, 40, 30);  // 1.2 秒分は hold の中
	assert.equal(g.state.res, 1);
});

test('the target follows the fps cap', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 30 });
	feed(g, 30, 600);
	assert.equal(g.state.res, 1);
});

test('frames held at the display rate count as meeting the target, so things come back on a 60 Hz screen', () => {
	// 60Hz の画面では、余裕があってもコマの間隔は 16.7ms より短くならない
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, heavy, 2000);
	assert.equal(g.state.fireHz, 3);
	feed(g, 1000 / 60, 60 * 4);
	assert.equal(g.state.fireHz, 6);
});

test('a step up that fails soon after makes the next try wait twice as long', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, heavy, 2000);
	let t = 0;
	while (g.state.fireHz === 3 && t < 20000) { g.frame(1000 / 60); t += 1000 / 60; }
	assert.ok(t >= 3000 && t < 4500, `first try after ${t}ms`);
	for (let i = 0; i < 400 && g.state.fireHz === 6; i++) g.frame(40);
	assert.equal(g.state.fireHz, 3);
	t = 0;
	while (g.state.fireHz === 3 && t < 20000) { g.frame(1000 / 60); t += 1000 / 60; }
	assert.ok(t >= 6000 && t < 7500, `second try after ${t}ms`);
});

test('a hold after returning to the tab is not used up by the long first frame', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	g.hold(1500);
	g.frame(30000);  // 裏にいた間の長い1コマ
	feed(g, 40, 30); // まだ hold の中（1.2 秒）
	assert.equal(g.state.res, 1);
});

test('when lowering does not make frames faster (a 30 fps cap from the browser), everything comes back and stays up for a while', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	let t = 0, restoredAt = null;
	while (t < 20000) { t += 1000 / 30; g.frame(1000 / 30); if (restoredAt == null && g.state.fireHz === 3) restoredAt = -1; if (restoredAt === -1 && g.state.res === 1) restoredAt = t; }
	assert.ok(restoredAt > 0, 'went down to the bottom and came back');
	assert.deepEqual(g.state, { res: 1, post: 0, fireHz: 6 });
	// 30 秒は、下げ直さない
	let changes = 0;
	while (t < restoredAt + 29000) { t += 1000 / 30; if (g.frame(1000 / 30)) changes++; }
	assert.equal(changes, 0);
});

test('when lowering does make frames faster, it stays lowered', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, heavy, 3000);
	assert.deepEqual(g.state, { res: 0.6, post: 1, fireHz: 3 });
});

test('a new quality setting forgets that lowering did not help', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, 1000 / 30, 400);  // 下げても速くならず、戻した
	assert.equal(g.state.res, 1);
	g.setTarget(1000 / 60);
	feed(g, heavy, 60);
	assert.ok(g.state.res < 1);
});

test('frames paced on 75, 90, 100, 144 and 165 Hz screens are not read as slow', () => {
	// 60Hz の倍数でない画面では、上限どおりに描くためにコマの間隔が交互に変わる（90Hz で 11.1ms と 22.2ms など）
	for (const cap of [60, 30]) {
		for (const hz of [60, 75, 90, 100, 120, 144, 165]) {
			const g = new QualityGovernor({ targetMs: 1000 / cap });
			assert.equal(paced(g, hz, cap, 120), 0, `${hz} Hz, cap ${cap}`);
			assert.deepEqual(g.state, TOP);
		}
	}
});

test('on a 100 Hz screen, things lowered earlier come back once frames are on time', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, heavy, 2000);
	assert.equal(g.state.fireHz, 3);
	paced(g, 100, 60, 60);
	assert.deepEqual(g.state, TOP);
});

test('a quality change in the middle of lowering starts again from the top, so a browser cap still gets everything back', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	for (let i = 0; i < 2000 && g.state.res > 0.7; i++) g.frame(1000 / 30);
	assert.equal(g.state.res, 0.7);
	g.setTarget(1000 / 60);
	g.hold();
	assert.deepEqual(g.state, TOP);
	feed(g, 1000 / 30, 30 * 60 * 15);  // 15 分
	assert.deepEqual(g.state, TOP);
});

test('after lowering did not help, a steady browser cap never starts another round', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, 1000 / 30, 30 * 20);  // 下げて、無駄だったので戻した
	assert.deepEqual(g.state, TOP);
	assert.equal(feed(g, 1000 / 30, 30 * 60 * 10), 0);  // 10 分
	assert.deepEqual(g.state, TOP);
});

test('after lowering did not help, a clearly heavier load is still lowered', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, 1000 / 30, 30 * 20);
	// 上限の 33ms より 1 割以上遅く、下げると速くなる重さ（一番上 60ms → 一番下 30ms）
	const heavier = st => 30 + 50 * (st.res - 0.6) + (st.post === 0 ? 8 : 0) + (st.fireHz === 6 ? 2 : 0);
	feed(g, heavier, 1500);
	// 床（33ms）の 1 割増しより速くなった所で止まる
	assert.equal(g.state.res, 0.6);
	assert.equal(g.state.post, 1);
});

test('when the browser cap goes away, lowering works again', () => {
	const g = new QualityGovernor({ targetMs: 1000 / 60 });
	feed(g, 1000 / 30, 30 * 20);
	feed(g, 1000 / 60, 60 * 5);  // 目標どおりのコマが来た（上限が外れた）
	// 上限の 33ms より速いが、目標の 16.7ms には遅い重さ（一番上 26ms）
	const lighter = st => 14 + 20 * (st.res - 0.6) + (st.post === 0 ? 3 : 0) + (st.fireHz === 6 ? 1 : 0);
	feed(g, lighter, 600);
	assert.ok(g.state.res < 1);
});

test('toFloor drops straight to the bottom (lowest resolution, post and fire shadow down), unless the resolution is pinned', () => {
	const g = new QualityGovernor({ targetMs: 16.7 });
	g.toFloor();
	assert.deepEqual(g.state, { res: 0.6, post: 1, fireHz: 3 });
	// 下限でもまだ苦しいとき、下げ始めた記録がないので、全部戻すことはしない
	feed(g, 40, 400);
	assert.deepEqual(g.state, { res: 0.6, post: 1, fireHz: 3 });
	const pinned = new QualityGovernor({ targetMs: 16.7 });
	pinned.pinRes(true);
	pinned.toFloor();
	assert.deepEqual(pinned.state, { res: 1, post: 1, fireHz: 3 });
});

