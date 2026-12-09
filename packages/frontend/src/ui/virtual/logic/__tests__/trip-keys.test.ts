/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isBrowserKey } from '../trip-keys.js';

const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

test('browser shortcuts stay with the browser while the doors are moving', () => {
	// 再読み込み・アドレス欄・ページ内検索・タブの切り替え・戻る
	assert.equal(isBrowserKey(key('r', { metaKey: true })), true);
	assert.equal(isBrowserKey(key('r', { ctrlKey: true })), true);
	assert.equal(isBrowserKey(key('l', { metaKey: true })), true);
	assert.equal(isBrowserKey(key('f', { metaKey: true })), true);
	assert.equal(isBrowserKey(key('Tab', { ctrlKey: true })), true);
	assert.equal(isBrowserKey(key('ArrowLeft', { altKey: true })), true);
	// F キー（F5 の再読み込み・F12 の開発者ツール）
	assert.equal(isBrowserKey(key('F5')), true);
	assert.equal(isBrowserKey(key('F12')), true);
	assert.equal(isBrowserKey(key('F24')), true);
});

test('keys the app itself would act on are not browser keys', () => {
	for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Enter', ' ', 'Escape', 'a', 'F', '1', 'Home', 'PageDown']) {
		assert.equal(isBrowserKey(key(k)), false, k);
	}
	// Shift だけでは素通しにしない（Shift+Tab は焦点を動かす）
	assert.equal(isBrowserKey(key('Tab', { shiftKey: true })), false);
	assert.equal(isBrowserKey(key('F', { shiftKey: true })), false);
	// 名前が F で始まるだけのキーは F キーではない
	assert.equal(isBrowserKey(key('Fn')), false);
	assert.equal(isBrowserKey(key('F25')), false);
	assert.equal(isBrowserKey(key('F0')), false);
});

test('a malformed event is not a browser key', () => {
	assert.equal(isBrowserKey({}), false);
	assert.equal(isBrowserKey(null), false);
});
