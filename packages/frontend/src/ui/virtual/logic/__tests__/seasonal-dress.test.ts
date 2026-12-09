/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { dressFor, DRESSES } from '../seasonal-dress.js';

const d = (m, day) => new Date(2026, m - 1, day, 12, 0);

test('each event starts and ends on its first and last day', () => {
	const cases = [
		['newYear', [1, 1], [1, 7], [12, 31], [1, 8]],
		['valentine', [2, 7], [2, 14], [2, 6], [2, 15]],
		['tanabata', [7, 1], [7, 7], [6, 30], [7, 8]],
		['halloween', [10, 18], [10, 31], [10, 17], [11, 1]],
		['christmas', [12, 1], [12, 25], [11, 30], [12, 26]],
	];
	for (const [id, first, last, before, after] of cases) {
		assert.equal(dressFor(d(...first)), id, `${id} first day`);
		assert.equal(dressFor(d(...last)), id, `${id} last day`);
		assert.notEqual(dressFor(d(...before)), id, `${id} day before`);
		assert.notEqual(dressFor(d(...after)), id, `${id} day after`);
	}
});

test('the event changes at local midnight, not noon', () => {
	assert.equal(dressFor(new Date(2026, 11, 25, 23, 59)), 'christmas');
	assert.equal(dressFor(new Date(2026, 11, 26, 0, 0)), null);
	assert.equal(dressFor(new Date(2027, 0, 1, 0, 0)), 'newYear');
});

test('ordinary days have no dress', () => {
	for (const [m, day] of [[3, 15], [5, 5], [8, 20], [9, 10], [12, 28]]) assert.equal(dressFor(d(m, day)), null);
});

test('today (2 December) is Christmas', () => {
	assert.equal(dressFor(new Date(2026, 11, 2, 9, 0)), 'christmas');
});

test('every event has a Japanese name for the menu and debug', () => {
	for (const id of ['newYear', 'valentine', 'tanabata', 'halloween', 'christmas']) assert.ok(DRESSES[id]?.label);
});
