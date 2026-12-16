/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { interpret } from './intents.js';
const parse = (s) => interpret(s, new Date(2026, 11, 15, 19, 0));
test('Hatask date/time and title, including year boundary, without guessing missing dates', () => {
	assert.deepEqual(parse('Hataskのカレンダーに明日１５時に読書会の予定を追加して'), {
		kind: 'event',
		title: '読書会',
		date: '2026-12-16',
		time: '15:00',
	});
	assert.deepEqual(parse('来週の金曜 午後3時半に「映画」を予定に入れて'), { kind: 'event', date: '2026-12-25', time: '15:30', title: '映画' });
	assert.equal(parse('1月5日 10:20にランチの予定').date, '2027-01-05');
	assert.equal(parse('2027年2月30日に予定を追加').date, '');
	assert.equal(parse('12/31 25:30 に大掃除の予定').time, '');
	assert.deepEqual(parse('hataskのカレンダーに予定を追加'), { kind: 'event', title: '', date: '', time: '' });
});
test('issue, request and administrator actions stay separate', () => {
	assert.deepEqual(parse('HataFeedに「検索結果が空」のイシューを作成'), { kind: 'issue', title: '検索結果が空' });
	assert.deepEqual(parse('イシューを作成'), { kind: 'issue', title: '' });
	assert.deepEqual(parse('カスタム絵文字 :hatask_2: を追加申請して'), { kind: 'request', title: 'hatask_2' });
	assert.deepEqual(parse('カスタム絵文字に :ao: を追加'), { kind: 'add', title: 'ao' });
	assert.equal(parse('絵文字の申請場所へのリンク').kind, 'request');
	assert.equal(parse('設定の検索').kind, 'settings');
});
test('Japanese searches route to the appropriate source and retain just the query', () => {
	for (const [text, kind, query] of [
		['通知の設定を探す', 'settings', '通知'],
		['テーマ設定はどこ？', 'settings', 'テーマ'],
		['「夏」の投稿を検索', 'posts', '夏'],
		['海についてのノートを探して', 'posts', '海'],
		['投稿を検索：コーヒー', 'posts', 'コーヒー'],
		['「イシュー」の投稿を検索', 'posts', 'イシュー'],
		['あおいさんを検索', 'users', 'あおい'],
		['@ao_sketch を探して', 'users', 'ao_sketch'],
		['ユーザー検索 むぎ', 'users', 'むぎ'],
		['絵文字の設定を検索', 'settings', '絵文字'],
	]) assert.deepEqual(parse(text), { kind, query }, text);
	assert.equal(parse('こんにちは').kind, 'help');
});
test('links, polite requests and list lookups are not mistaken for titles', () => {
	assert.deepEqual(parse('イシューを作成：ログインできない'), { kind: 'issue', title: 'ログインできない' });
	assert.equal(parse('イシューの作成ウィザードへのリンクをください').title, '');
	assert.equal(parse('予定を追加したいです').title, '');
	assert.equal(parse('明日の予定を教えて').list, true);
	assert.deepEqual(parse('通知設定を開いて'), { kind: 'settings', query: '通知' });
	assert.deepEqual(parse('ユーザーを検索してほしい'), { kind: 'users', query: '' });
	assert.equal(parse('予定を追加できる場所はどこですか').title, '');
	assert.equal(parse('イシューの一覧を見せて').list, true);
	assert.equal(parse('明日15時からの予定を追加して').title, '');
});
