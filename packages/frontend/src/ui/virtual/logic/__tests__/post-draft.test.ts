/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createDraftKeeper } from '../post-draft.js';

test('a draft kept when the form closes comes back the next time, once', () => {
	const k = createDraftKeeper();
	k.keep({ text: '書きかけ', cw: null, replyId: null });
	assert.deepEqual(k.take(null), { text: '書きかけ', cw: null, replyId: null });
	assert.equal(k.take(null), null);
});

test('an empty form keeps nothing (only spaces count as empty too)', () => {
	const k = createDraftKeeper();
	k.keep({ text: '  ', cw: null, replyId: null });
	assert.equal(k.take(null), null);
	k.keep({ text: '', cw: ' 注意 ', replyId: null });
	assert.deepEqual(k.take(null), { text: '', cw: ' 注意 ', replyId: null });
});

test('a reply draft comes back only for the same note, and waits otherwise', () => {
	const k = createDraftKeeper();
	k.keep({ text: 'お返事', cw: null, replyId: 'n1' });
	assert.equal(k.take(null), null);
	assert.equal(k.take('n2'), null);
	assert.equal(k.take('n1').text, 'お返事');
});

test('posting clears the kept draft', () => {
	const k = createDraftKeeper();
	k.keep({ text: '書きかけ', cw: null, replyId: null });
	k.clear();
	assert.equal(k.take(null), null);
});

test('closing an empty form does not throw away a reply draft waiting for another note', () => {
	const k = createDraftKeeper();
	k.keep({ text: 'お返事', cw: null, replyId: 'n1' });
	assert.equal(k.take(null), null);
	k.keep({ text: '', cw: null, replyId: null });
	assert.equal(k.take('n1').text, 'お返事');
});
