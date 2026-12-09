/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知の一覧のタブ・フィルタ・日付の見出し（notify-filter.js）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { NOTIFY_TABS, NOTIFY_TYPES, categoryOf, filterNotifications, groupByDay } from '../notify-filter.js';

const n = (id, type, extra = {}) => ({ id, type, at: 0, ...extra });
const list = [
	n('reply', 'reply'),
	n('dm', 'mention', { visibility: 'specified' }),
	n('mention', 'mention'),
	n('reaction', 'reaction'),
	n('follow', 'follow'),
	n('diary', 'hatady'),
	n('todo', 'hatask'),
	n('feed', 'hataFeed'),
];
const ids = a => a.map(x => x.id);

test('the seven tabs are the real ones, in the real order, with their icons', () => {
	assert.deepEqual(NOTIFY_TABS.map(t => [t.id, t.label, t.icon]), [
		['all', 'すべて', 'bell'],
		['mention', 'メンション', 'at'],
		['direct', 'ダイレクト', 'mail'],
		['standard', '標準', 'message'],
		['hatady', 'Hatady', 'book-2'],
		['hatask', 'Hatask', 'flower'],
		['hataFeed', 'HataFeed', 'message-report'],
	]);
});

test('each notification belongs to one category', () => {
	assert.deepEqual(list.map(categoryOf), ['mention', 'direct', 'mention', 'standard', 'standard', 'hatady', 'hatask', 'hataFeed']);
});

test('a tab shows its own notifications; mentions include direct ones and standard includes both, as in the real app', () => {
	assert.deepEqual(ids(filterNotifications(list, { tab: 'all', excluded: [] })), ids(list));
	assert.deepEqual(ids(filterNotifications(list, { tab: 'mention', excluded: [] })), ['reply', 'dm', 'mention']);
	assert.deepEqual(ids(filterNotifications(list, { tab: 'direct', excluded: [] })), ['dm']);
	assert.deepEqual(ids(filterNotifications(list, { tab: 'standard', excluded: [] })), ['reply', 'dm', 'mention', 'reaction', 'follow']);
	assert.deepEqual(ids(filterNotifications(list, { tab: 'hatask', excluded: [] })), ['todo']);
});

test('types turned off in the filter are not shown in any tab', () => {
	assert.deepEqual(ids(filterNotifications(list, { tab: 'all', excluded: ['reaction', 'hatask'] })), ['reply', 'dm', 'mention', 'follow', 'diary', 'feed']);
	assert.deepEqual(ids(filterNotifications(list, { tab: 'hatask', excluded: ['hatask'] })), []);
});

test('every type the mock makes can be turned off in the filter', () => {
	const types = new Set(NOTIFY_TYPES.map(t => t.id));
	for (const x of list) assert.ok(types.has(x.type), x.type);
	for (const t of NOTIFY_TYPES) assert.ok(['standard', 'hatady', 'hatask', 'hataFeed'].includes(t.group), t.id);
});

test('the list is split under 今日, 昨日 and the date, newest first', () => {
	const now = new Date(2026, 11, 4, 22, 0).getTime();
	const at = (d, h) => new Date(2026, 11, d, h, 0).getTime();
	const items = [n('a', 'reply', { at: at(4, 21) }), n('b', 'follow', { at: at(4, 8) }), n('c', 'hatask', { at: at(3, 23) }), n('d', 'hatady', { at: at(2, 10) })];
	assert.deepEqual(groupByDay(items, now).map(g => [g.label, ids(g.items)]), [['今日', ['a', 'b']], ['昨日', ['c']], ['12月2日', ['d']]]);
	assert.deepEqual(groupByDay([], now), []);
});

test('groupByDay takes the heading texts from outside, and falls back to the Japanese ones', () => {
	const now = new Date(2026, 11, 7, 12, 0).getTime();
	const days = [{ at: new Date(2026, 11, 7, 9, 0).getTime() }, { at: new Date(2026, 11, 6, 9, 0).getTime() }, { at: new Date(2026, 11, 3, 9, 0).getTime() }];
	assert.deepEqual(groupByDay(days, now).map(g => g.label), ['今日', '昨日', '12月3日']);
	const labels = { today: 'Today', yesterday: 'Yesterday', date: d => `${d.getMonth() + 1}/${d.getDate()}` };
	assert.deepEqual(groupByDay(days, now, labels).map(g => g.label), ['Today', 'Yesterday', '12/3']);
});
