/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色の空いた所を軽く押したか（tap-hide.js）。0.25 秒以内に離し、8px 以上動かさなかったときだけ。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isLightTap, pressOnlyCloses } from '../tap-hide.js';

test('a quick tap without moving counts', () => {
	assert.equal(isLightTap({ downAt: 1000, upAt: 1120, dx: 2, dy: -3 }), true);
	assert.equal(isLightTap({ downAt: 0, upAt: 250, dx: 0, dy: 0 }), true);
});

test('holding longer than 0.25 s does not count', () => {
	assert.equal(isLightTap({ downAt: 0, upAt: 251, dx: 0, dy: 0 }), false);
});

test('moving 8px or more (swiping or looking around) does not count', () => {
	assert.equal(isLightTap({ downAt: 0, upAt: 100, dx: 8, dy: 0 }), false);
	assert.equal(isLightTap({ downAt: 0, upAt: 100, dx: 6, dy: 6 }), false);
	assert.equal(isLightTap({ downAt: 0, upAt: 100, dx: 5, dy: 5 }), true);
});

test('a press while writing a note only puts the keyboard away; it does not hide the chrome', () => {
	// 最後の読み手の I5：入力欄を開いて書いている（フォーカスがある）ときの軽い押しは、閉じるだけ
	assert.equal(pressOnlyCloses({ composing: true }), true);
	assert.equal(pressOnlyCloses({ popup: true }), true);
	assert.equal(pressOnlyCloses({ hidden: true }), true);
	assert.equal(pressOnlyCloses({ idle: true }), true);
	assert.equal(pressOnlyCloses({}), false, 'with nothing open, a light tap hides the chrome');
});

