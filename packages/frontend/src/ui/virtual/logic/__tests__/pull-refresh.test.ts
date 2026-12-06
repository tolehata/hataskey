/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 引っ張ってリロード（pull-refresh.js）：本物の navbar-pull-refresh.ts と同じ伸び方・見え方・離したあとの戻り方。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PULL_READY, pullHeight, pullVisual, pullPrompt, PullGesture } from '../pull-refresh.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
/** 16ms ずつ進める。終わったら（idle になったら）止める */
const runUntilIdle = (g, ms, step = 16) => {
	let t = 0;
	for (; t < ms && g.state.phase !== 'idle'; t += step) g.tick(step);
	return t;
};
/** 上から dy だけ下に引く（はじめの 7px の遊びを越えてから） */
const pull = (g, dy, { x = 100, y = 100 } = {}) => {
	assert.equal(g.begin({ x, y, scrollTop: 0 }), true);
	g.move({ x, y: y + 8, scrollTop: 0 });
	g.move({ x, y: y + dy, scrollTop: 0 });
};

test('the capsule stretches like the real one: quickly at first, never past 110px', () => {
	assert.equal(pullHeight(0), 0);
	assert.equal(pullHeight(-40), 0);
	assert.ok(near(pullHeight(155), 110 * (1 - Math.exp(-1))));
	assert.ok(pullHeight(600) < 110 && pullHeight(600) > 100);
	assert.equal(PULL_READY, 120);
});

test('as it stretches the tabs fade and lift, and the prompt and its arrow turn in', () => {
	const rest = pullVisual(0);
	assert.equal(rest.navOpacity, 1);
	assert.equal(rest.promptOpacity, 0);
	assert.equal(rest.shift, 0);
	assert.equal(rest.turn, 0);
	// 離せばリロードする所（120px 引いた高さ）で、タブは消えきり、矢印は半回転
	const ready = pullVisual(pullHeight(PULL_READY));
	assert.ok(near(ready.navOpacity, 0));
	assert.ok(near(ready.promptOpacity, 1));
	assert.ok(near(ready.shift, -4));
	assert.ok(near(ready.turn, 180));
	assert.ok(near(pullVisual(200).turn, 180));
});

test('the prompt says what letting go will do', () => {
	assert.deepEqual(pullPrompt('pulling'), { text: '引っ張ってリロード', icon: 'arrow-down' });
	assert.deepEqual(pullPrompt('ready'), { text: '離してリロード', icon: 'arrow-down' });
	assert.deepEqual(pullPrompt('refreshing'), { text: 'リロード中', icon: 'refresh' });
	assert.deepEqual(pullPrompt('returning'), { text: '引っ張ってリロード', icon: 'arrow-down' });
});

test('a pull starts only at the top of the list, and only after a 7px downward move', () => {
	const g = new PullGesture();
	assert.equal(g.begin({ x: 0, y: 0, scrollTop: 40 }), false);
	assert.equal(g.begin({ x: 0, y: 0, scrollTop: 0 }), true);
	// 7px 未満は、まだ引いていない（押しただけ・揺れ）
	assert.equal(g.move({ x: 0, y: 5, scrollTop: 0 }), false);
	assert.equal(g.state.phase, 'idle');
	// 下へ 7px を越えたら、この引きを取る（呼ぶ側は、ここからスクロールを止める）
	assert.equal(g.move({ x: 0, y: 60, scrollTop: 0 }), true);
	assert.equal(g.state.phase, 'pulling');
	assert.ok(near(g.state.height, pullHeight(60)));
	g.move({ x: 0, y: 130, scrollTop: 0 });
	assert.equal(g.state.phase, 'ready');
});

test('a sideways swipe or an upward drag is left to the page, not taken as a pull', () => {
	const side = new PullGesture();
	side.begin({ x: 0, y: 0, scrollTop: 0 });
	assert.equal(side.move({ x: 30, y: 10, scrollTop: 0 }), false);
	assert.equal(side.state.phase, 'idle');
	// 取られなかったので、続けて下に引いても始まらない（押し直すまで）
	assert.equal(side.move({ x: 30, y: 80, scrollTop: 0 }), false);
	const up = new PullGesture();
	up.begin({ x: 0, y: 100, scrollTop: 0 });
	assert.equal(up.move({ x: 0, y: 80, scrollTop: 0 }), false);
	assert.equal(up.state.phase, 'idle');
});

test('letting go before the line springs back without reloading', () => {
	const g = new PullGesture();
	pull(g, 80);
	assert.equal(g.release(), false);
	assert.equal(g.state.phase, 'returning');
	const t = runUntilIdle(g, 2000);
	assert.equal(g.state.phase, 'idle');
	assert.equal(g.state.height, 0);
	assert.ok(t <= 1100 + 16, `returned in ${t}ms`);
});

test('letting go past the line reloads, springs back, and stays reloading until the new notes arrive', () => {
	const g = new PullGesture();
	pull(g, 160);
	assert.equal(g.release(), true);
	assert.equal(g.state.phase, 'refreshing');
	for (let t = 0; t < 1500; t += 16) g.tick(16);
	// 戻りきっても、届くまではリロード中
	assert.equal(g.state.height, 0);
	assert.equal(g.state.phase, 'refreshing');
	g.fetched();
	assert.equal(g.state.phase, 'idle');
	// 先に届いたときは、戻りきってから終わる
	const h = new PullGesture();
	pull(h, 160);
	h.release();
	h.fetched();
	assert.equal(h.state.phase, 'refreshing');
	runUntilIdle(h, 2000);
	assert.equal(h.state.phase, 'idle');
});

test('a cancelled pull (Esc, the window losing focus) never reloads', () => {
	const g = new PullGesture();
	pull(g, 200);
	assert.equal(g.release({ cancelled: true }), false);
	assert.equal(g.state.phase, 'returning');
});

test('with reduced motion the capsule returns in a straight 140ms instead of a spring', () => {
	const g = new PullGesture({ motion: false });
	pull(g, 160);
	const start = g.state.height;
	g.release();
	g.tick(70);
	assert.ok(near(g.state.height, start / 2, 1e-6), `half way ${g.state.height}`);
	g.tick(70);
	assert.equal(g.state.height, 0);
});

test('holding is true from the press until the finger lifts or the pull is given up', () => {
	const g = new PullGesture();
	assert.equal(g.holding, false);
	g.begin({ x: 0, y: 0, scrollTop: 0 });
	assert.equal(g.holding, true);
	g.move({ x: 0, y: 50, scrollTop: 0 });
	g.release();
	assert.equal(g.holding, false);
	// 横に払って手放したときも
	const side = new PullGesture();
	side.begin({ x: 0, y: 0, scrollTop: 0 });
	side.move({ x: 40, y: 5, scrollTop: 0 });
	assert.equal(side.holding, false);
});
