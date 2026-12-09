/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスの板を、上のナビ（左右のカプセル）と下のページの点のあいだに収める（page-top.js）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { pageFit } from '../page-top.js';

test('a page that already sits between the nav and the page dots stays as it is', () => {
	// 390×844 の縦長：板 77〜714、ナビの下＋12 は 75、点の上−8 は 796
	assert.deepEqual(pageFit({ topPx: 77, bottomPx: 714, clearTop: 75, clearBottom: 796, pxPerM: 280 }), { scale: 1, lift: 0 });
});

test('a page whose top reaches up under the nav is lowered just enough (lift in metres, downwards)', () => {
	// 375×667：板 58〜559 → 17px 下げる
	const f = pageFit({ topPx: 58, bottomPx: 559, clearTop: 75, clearBottom: 619, pxPerM: 222 });
	assert.equal(f.scale, 1);
	assert.ok(Math.abs(f.lift - 17 / 222) < 1e-9);
});

test('a page taller than the room between the nav and the dots shrinks to fit and fills that room', () => {
	// 844×390 の横長：板 21〜351（330px）、あき 71〜344（273px）
	const f = pageFit({ topPx: 21, bottomPx: 351, clearTop: 71, clearBottom: 344, pxPerM: 100 });
	assert.ok(Math.abs(f.scale - 273 / 330) < 1e-9);
	// 真ん中を 186 から 207.5 へ下げる
	assert.ok(Math.abs(f.lift - 21.5 / 100) < 1e-9);
});
