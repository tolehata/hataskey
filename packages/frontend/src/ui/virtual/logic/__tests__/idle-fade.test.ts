/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 常に出すボタンは、3 秒操作がないと消え、触れると戻る（仕様 7.1）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { IdleFade } from '../idle-fade.js';

test('buttons show at first and hide after 3 seconds without input', () => {
	const f = new IdleFade();
	assert.equal(f.visible, true);
	f.update(2900);
	assert.equal(f.visible, true);
	f.update(200);
	assert.equal(f.visible, false);
});

test('any touch or pointer move brings them back and restarts the wait', () => {
	const f = new IdleFade();
	f.update(3500);
	f.poke();
	assert.equal(f.visible, true);
	f.update(2900);
	assert.equal(f.visible, true);
	f.update(200);
	assert.equal(f.visible, false);
});

test('they stay while a menu or panel is open, and the wait starts over when it closes', () => {
	const f = new IdleFade();
	f.update(10000, { hold: true });
	assert.equal(f.visible, true);
	f.update(2900);
	assert.equal(f.visible, true);
	f.update(200);
	assert.equal(f.visible, false);
});
