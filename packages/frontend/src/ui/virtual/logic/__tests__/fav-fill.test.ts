/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りの柱を枠いっぱいに使う決め方（fav-fill.js）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { fillPlan, cardParts } from '../fav-fill.js';

test('short cards are stretched to the bottom of the column, leaving the same margin as the sides', () => {
	assert.deepEqual(fillPlan({ avail: 678, natural: 434, pad: 16 }), { fill: true, minHeight: 662 });
});

test('cards that already reach the bottom keep their size and scroll', () => {
	assert.deepEqual(fillPlan({ avail: 678, natural: 662, pad: 16 }), { fill: false });
	assert.deepEqual(fillPlan({ avail: 678, natural: 900, pad: 16 }), { fill: false });
});

test('a column that is not laid out yet is left alone', () => {
	assert.deepEqual(fillPlan({ avail: 0, natural: 434, pad: 16 }), { fill: false });
});

test('a list card keeps its heading at the top and makes its rows taller', () => {
	const kids = [{ head: true, cls: 'top' }, { head: false, cls: 'row' }, { head: false, cls: 'row' }, { head: false, cls: 'row' }];
	assert.deepEqual(cardParts(kids), ['', 'grow', 'grow', 'grow end']);
});

test('a card with a heading centers the rest below the heading', () => {
	const kids = [{ head: true, cls: 'h' }, { head: false, cls: 'plant' }, { head: false, cls: 'name' }, { head: false, cls: 'water' }];
	assert.deepEqual(cardParts(kids), ['end', '', '', 'end']);
});

test('a card with a single block is centered', () => {
	assert.deepEqual(cardParts([{ head: true, cls: 'row' }]), ['start end']);
});

test('a card without a heading centers all of its blocks', () => {
	assert.deepEqual(cardParts([{ head: false, cls: 'a' }, { head: false, cls: 'b' }]), ['start', 'end']);
	assert.deepEqual(cardParts([]), []);
});
