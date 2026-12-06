/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 濃さを目標へ 0.6 秒の時定数で寄せ、小さな変化は書かない（小さなUI 仕様 5.5）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { easeToward, changedEnough, aheadToward, holdPeak, easeSafer } from '../ease-toward.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('one time constant covers 1 - 1/e of the way', () => {
	assert.ok(Math.abs(easeToward(0, 1, 600) - (1 - Math.exp(-1))) < 1e-6);
	assert.ok(Math.abs(easeToward(0, 1, 300, 300) - (1 - Math.exp(-1))) < 1e-6);
	assert.equal(easeToward(0.4, 0.4, 16), 0.4);
});

test('small changes are not written', () => {
	assert.equal(changedEnough(0.5, 0.505, 0.01), false);
	assert.equal(changedEnough(0.5, 0.52, 0.01), true);
	assert.equal(changedEnough(undefined, 0.3, 0.01), true);
});

// 書くのは刻みごとなので、書いた値は今の値より最大 1 刻み遅れる。目標の側へ 1 刻み先回りして書く
test('the written value runs one step ahead toward the target', () => {
	assert.equal(aheadToward(0.534, 0.545, 0.01), 0.544);
	assert.equal(aheadToward(0.5, 0.3, 0.01), 0.49);
});

test('the written value never passes the target', () => {
	assert.equal(aheadToward(0.541, 0.545, 0.01), 0.545);
	assert.equal(aheadToward(0.545, 0.545, 0.01), 0.545);
});

test('within one step the target itself is returned, exactly', () => {
	// 目標は細かい端数を持つことがある（文字の影は暗さ / 0.88）。丸めると「目標に着いた」が見分けられず、最後の分が書かれない
	const t = 0.05 / 0.88;
	assert.equal(aheadToward(0.05, t, 0.01), t);
});

// 焚き火の明かりのゆらぎで、後ろの明るさは数 % 上下する。少し前までのいちばん明るい値に合わせ、ゆらぐたびに足りなくならないようにする
test('the brightest value of the hold window is kept', () => {
	const samples = [];
	assert.equal(holdPeak(samples, 0.050, 0, 1600), 0.050);
	assert.equal(holdPeak(samples, 0.044, 400, 1600), 0.050);
	assert.equal(holdPeak(samples, 0.046, 800, 1600), 0.050);
});

test('a peak older than the hold window is let go', () => {
	const samples = [];
	holdPeak(samples, 0.050, 0, 1600);
	holdPeak(samples, 0.044, 400, 1600);
	assert.equal(holdPeak(samples, 0.045, 2000, 1600), 0.045);
	assert.equal(samples.length, 2);
});

// 読みやすくなる向き（濃くする・照りを弱める）は速く、薄くする向きはゆっくり寄せる
test('moving toward the safer side uses the quick time constant', () => {
	// 暗さは大きいほど読みやすい（safer = +1）。上げるときは 200ms
	near(easeSafer(0.2, 0.4, 200, +1, 200, 600), 0.4 - 0.2 / Math.E);
	// 照りは小さいほど読みやすい（safer = -1）。下げるときは 200ms
	near(easeSafer(0.4, 0.2, 200, -1, 200, 600), 0.2 + 0.2 / Math.E);
});

test('moving toward the lighter side keeps the slow time constant', () => {
	near(easeSafer(0.4, 0.2, 600, +1, 200, 600), 0.2 + 0.2 / Math.E);
	near(easeSafer(0.2, 0.4, 600, -1, 200, 600), 0.4 - 0.2 / Math.E);
});

test('moving toward the lighter side is also capped in speed, so a big drop eases out calmly', () => {
	// 0.4 → 0 を 0.6 秒の時定数で寄せると 0.2 秒で 0.11 動くが、1 秒に 0.2 まで（0.2 秒で 0.04）に抑える
	near(easeSafer(0.4, 0, 200, +1, 200, 600, 0.2), 0.36);
	// 小さな差は、時定数のまま（上限に届かない）
	near(easeSafer(0.1, 0.09, 200, +1, 200, 600, 0.2), 0.09 + 0.01 * Math.exp(-1 / 3));
	// 読みやすくなる向きには上限をかけない
	near(easeSafer(0, 0.4, 200, +1, 200, 600, 0.2), 0.4 - 0.4 / Math.E);
});
