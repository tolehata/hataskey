/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isSendEnter, pagingStep } from '../keys.js';

test('a plain Enter sends', () => {
	assert.equal(isSendEnter({ key: 'Enter', isComposing: false, keyCode: 13 }), true);
});

test('the Enter that confirms a kana-kanji conversion does not send (Chrome: isComposing)', () => {
	assert.equal(isSendEnter({ key: 'Enter', isComposing: true, keyCode: 229 }), false);
});

test('the Enter that confirms a conversion does not send on Safari (isComposing is false, keyCode is 229)', () => {
	assert.equal(isSendEnter({ key: 'Enter', isComposing: false, keyCode: 229 }), false);
});

test('other keys do not send', () => {
	assert.equal(isSendEnter({ key: 'a', isComposing: false, keyCode: 65 }), false);
});

test('← and → turn the ring one page', () => {
	assert.equal(pagingStep({ key: 'ArrowRight' }), 1);
	assert.equal(pagingStep({ key: 'ArrowLeft' }), -1);
	assert.equal(pagingStep({ key: 'ArrowUp' }), 0);
});

test('arrows with Alt, Ctrl or Cmd are left to the browser (Alt+← goes back)', () => {
	assert.equal(pagingStep({ key: 'ArrowLeft', altKey: true }), 0);
	assert.equal(pagingStep({ key: 'ArrowRight', ctrlKey: true }), 0);
	assert.equal(pagingStep({ key: 'ArrowLeft', metaKey: true }), 0);
});

test('arrows do not turn the ring while a dialog or menu is open', () => {
	assert.equal(pagingStep({ key: 'ArrowRight' }, { blocked: true }), 0);
});
