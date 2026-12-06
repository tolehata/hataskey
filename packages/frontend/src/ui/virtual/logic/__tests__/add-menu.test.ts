/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ＋の追加メニューの項目と並び（add-menu.js）。本物の Hatask のスマホの追加メニューの 6 つに「ノートを書く」を足す。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { addItemsFor } from '../add-menu.js';

const ids = kind => addItemsFor(kind).map(i => i.id);
const REAL = ['event', 'todo', 'mood', 'meal', 'cooking', 'flower'];

test('every page offers the six real items and the note, each with an icon, a name, a short note and a page', () => {
	for (const kind of ['home', 'favorites', 'cal', 'todo', 'mood', 'meal', 'flowers', 'timeline', 'hatady', 'hatafeed', 'notifications']) {
		const items = addItemsFor(kind);
		assert.deepEqual([...items.map(i => i.id)].sort(), [...REAL, 'note'].sort(), kind);
		for (const i of items) assert.ok(i.icon && i.label && i.desc && i.kind, `${kind}:${i.id}`);
	}
	assert.deepEqual(addItemsFor('home').map(i => [i.label, i.desc, i.icon]), [
		['予定を追加', 'カレンダーに 1 件', 'calendar-plus'],
		['ToDo を書く', '今日のタスク', 'checkbox'],
		['きもちを記録', 'いまの気分', 'mood-smile'],
		['ごはんを記録', '朝・昼・夜', 'soup'],
		['料理を記録', '作ったレシピから', 'tools-kitchen-2'],
		['おはなの様子を見る', '育成の記録', 'flower'],
		['ノートを書く', 'タイムラインに投稿', 'pencil'],
	]);
});

test('the calendar page puts 予定を追加 first', () => {
	assert.equal(ids('cal')[0], 'event');
});

test('the meal page puts ごはん and 料理 first, in that order', () => {
	assert.deepEqual(ids('meal').slice(0, 2), ['meal', 'cooking']);
});

test('ToDo, きもち and おはな put their own item first', () => {
	assert.equal(ids('todo')[0], 'todo');
	assert.equal(ids('mood')[0], 'mood');
	assert.equal(ids('flowers')[0], 'flower');
});

test('the timeline page puts the note first', () => {
	assert.equal(ids('timeline')[0], 'note');
});

test('home and the other pages keep the real order with the note last', () => {
	for (const kind of ['home', 'favorites', 'hatady', 'hatafeed', 'notifications', 'unknown']) assert.deepEqual(ids(kind), [...REAL, 'note'], kind);
});

test('the rest keep the real order after the page’s own items', () => {
	assert.deepEqual(ids('meal'), ['meal', 'cooking', 'event', 'todo', 'mood', 'flower', 'note']);
	assert.deepEqual(ids('timeline'), ['note', ...REAL]);
});
