/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createLeaveWatch } from '../page-leave.js';

test('staying on the same page never counts as leaving', () => {
	const w = createLeaveWatch(0);
	assert.equal(w.update({ target: 0, dragging: false }), false);
	assert.equal(w.update({ target: 0, dragging: false }), false);
});

test('starting to drag the pages counts as leaving once, right away', () => {
	const w = createLeaveWatch(0);
	assert.equal(w.update({ target: 0, dragging: true }), true);
	// なぞっている間は、もう数えない
	assert.equal(w.update({ target: 0, dragging: true }), false);
	assert.equal(w.update({ target: 0, dragging: false }), false);
});

test('a new target page (keys, dots, a link) counts as leaving once', () => {
	const w = createLeaveWatch(0);
	assert.equal(w.update({ target: 3, dragging: false }), true);
	assert.equal(w.update({ target: 3, dragging: false }), false);
	assert.equal(w.update({ target: 4, dragging: false }), true);
});

test('a drag that lands on another page counts only once', () => {
	const w = createLeaveWatch(0);
	assert.equal(w.update({ target: 0, dragging: true }), true);
	assert.equal(w.update({ target: 1, dragging: true }), false);
	assert.equal(w.update({ target: 1, dragging: false }), false);
});
