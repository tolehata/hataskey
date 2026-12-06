/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りのカード（4 枚まで）の選び方と並べ方

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { FAVORITE_DEFAULT, FAVORITE_MAX, normalizeFavorites, toggleFavorite, moveFavorite, nudgeFavorite } from '../favorites.js';

const AV = ['quick', 'calendar', 'stats', 'plan', 'todo', 'feeling', 'flowers', 'meal'];

test('the default is calendar, todo, feeling and flowers, up to four', () => {
	assert.deepEqual(FAVORITE_DEFAULT, ['calendar', 'todo', 'feeling', 'flowers']);
	assert.equal(FAVORITE_MAX, 4);
});

test('unknown, repeated and extra ids are dropped', () => {
	assert.deepEqual(normalizeFavorites(['todo', 'x', 'todo', 'calendar', 'feeling', 'flowers', 'meal'], AV), ['todo', 'calendar', 'feeling', 'flowers']);
	assert.deepEqual(normalizeFavorites(['meal', 3, null, 'plan'], AV), ['meal', 'plan']);
});

test('nothing saved gives the default', () => {
	assert.deepEqual(normalizeFavorites(null, AV), FAVORITE_DEFAULT);
	assert.deepEqual(normalizeFavorites('todo', AV), FAVORITE_DEFAULT);
	assert.deepEqual(normalizeFavorites(['x', 'y'], AV), FAVORITE_DEFAULT);
	assert.deepEqual(normalizeFavorites(null, AV.filter(id => id !== 'flowers')), ['calendar', 'todo', 'feeling']);
});

test('a fifth card cannot be added', () => {
	const four = ['calendar', 'todo', 'feeling', 'flowers'];
	assert.deepEqual(toggleFavorite(four, 'meal'), four);
	assert.deepEqual(toggleFavorite(['todo'], 'meal'), ['todo', 'meal']);
});

test('toggling removes a chosen card', () => {
	assert.deepEqual(toggleFavorite(['calendar', 'todo', 'feeling', 'flowers'], 'todo'), ['calendar', 'feeling', 'flowers']);
	assert.deepEqual(toggleFavorite(['todo'], 'todo'), []);
});

test('move and nudge reorder, and the ends stay put', () => {
	const L = ['a', 'b', 'c', 'd'];
	assert.deepEqual(moveFavorite(L, 0, 2), ['b', 'c', 'a', 'd']);
	assert.deepEqual(moveFavorite(L, 3, 0), ['d', 'a', 'b', 'c']);
	assert.deepEqual(moveFavorite(L, 0, 4), L);
	assert.deepEqual(moveFavorite(L, -1, 1), L);
	assert.deepEqual(nudgeFavorite(L, 'a', -1), L);
	assert.deepEqual(nudgeFavorite(L, 'd', 1), L);
	assert.deepEqual(nudgeFavorite(L, 'b', 1), ['a', 'c', 'b', 'd']);
	assert.deepEqual(nudgeFavorite(L, 'c', -1), ['a', 'c', 'b', 'd']);
	assert.deepEqual(nudgeFavorite(L, 'x', 1), L);
});

test('cancelling an edit leaves the saved list alone', () => {
	const saved = Object.freeze(['calendar', 'todo', 'feeling', 'flowers']);
	let draft = nudgeFavorite(saved, 'todo', -1);
	draft = toggleFavorite(draft, 'feeling');
	draft = moveFavorite(draft, 2, 0);
	draft = toggleFavorite(draft, 'meal');
	assert.deepEqual(draft, ['flowers', 'todo', 'calendar', 'meal']);
	assert.deepEqual(saved, ['calendar', 'todo', 'feeling', 'flowers']);
	assert.notEqual(nudgeFavorite(saved, 'a', 1), saved);
	assert.notEqual(toggleFavorite(saved, 'meal'), saved);
});
