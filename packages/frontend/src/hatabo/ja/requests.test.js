/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { recentCancellation } from './commands.js';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { planRequests, splitRequests } from './requests.js';
const parse = (s, previous) => planRequests(s, previous, new Date(2026, 11, 15, 12));
test('一括依頼の順と引用内の区切りを守る', () => {
	const mixed = '明日15時に「絵本、読書会」の予定を追加して、通知設定を探して。あおいさんを検索';
	assert.deepEqual(
		parse(mixed).map((r) => r.intent.kind),
		['event', 'settings', 'users'],
	);
	assert.equal(parse(mixed)[0].intent.title, '絵本、読書会');
	assert.equal(splitRequests('「海と、空。春」の投稿を検索\n・イシューを作成').length, 2);
	assert.equal(parse('「夏」の投稿を検索してから「春」の投稿を検索').length, 2);
	assert.equal(parse('予定を入れて、ついでにカスタム絵文字を申請')[1].intent.kind, 'request');
});
test('追加は別の下書き。訂正は確認待ちの下書きだけに適用', () => {
	const prev = parse('明日15時に「読書会」の予定を追加')[0].intent;
	const fix = parse('やっぱり16時半に変更して', prev)[0];
	assert.equal(fix.revise, true);
	assert.equal(fix.intent.title, '読書会');
	assert.equal(fix.intent.time, '16:30');
	const another = parse('明後日も同じ予定を追加', prev)[0];
	assert.equal(another.intent.time, '15:00');
	assert.equal(another.intent.date, '2026-12-17');
	assert(!another.revise);
	assert.equal(parse('タイトルは「朝の会」', prev)[0].intent.title, '朝の会');
	assert.equal(parse('同じ内容でもう一件')[0].intent.kind, 'unknown');
	assert.equal(parse('明日15時に読書会', { kind: 'event', date: '', time: '', title: '' })[0].intent.title, '読書会');
});
test('曖昧な対象・検索語不足・未対応操作・件数超過には書き込み手順を作らない', () => {
	assert.equal(parse('夏を検索して')[0].intent.kind, 'chooseSearch');
	assert.equal(parse('何とかして')[0].intent.kind, 'unknown');
	assert.equal(parse('予定を全部削除して')[0].intent.kind, 'unsupported');
	assert.equal(parse('予定を追加しないで')[0].intent.kind, 'unsupported');
	assert.equal(parse('ユーザーを検索')[0].intent.query, '');
	assert.equal(parse('何ができる？')[0].intent.kind, 'help');
	assert.equal(parse('予定を追加\n'.repeat(14))[0].intent.kind, 'tooMany');
});
test('入力ミスを勝手に終日や別の日に補わない', () => {
	assert.equal(parse('明日25時に「面談」の予定を追加')[0].intent.invalidTime, true);
	assert.equal(parse('2/30に「面談」の予定を追加')[0].intent.invalidDate, true);
});
test('通知を返す。通知の設定検索や投稿本文と区別し、DMは会話の続きでも拒否する', () => {
	for (const s of [
		'通知を教えて',
		'今来てる通知をみせて',
		'通知ある？',
		'今の通知を見せて',
		'届いている通知',
		'通知きてる？',
		'未読通知',
		'新しい通知は？',
	]) {
		assert.equal(parse(s)[0].intent.kind, 'notifications', s);
	}
	const details = parse('最新の未読のリアクション通知を２件見せて')[0].intent;
	assert.deepEqual(details, { kind: 'notifications', type: 'reaction', status: 'unread', limit: 2, countOnly: false });
	assert(parse('通知は何件？')[0].intent.countOnly);
	assert.equal(parse('未読だけ', details)[0].intent.type, 'reaction');
	assert.equal(parse('返信だけ見せて', details)[0].intent.type, 'reply');
	assert.equal(parse('全部', details)[0].intent.status, 'all');
	assert.equal(parse('通知を読む')[0].intent.kind, 'notifications');
	assert.equal(parse('通知を既読にして')[0].intent.kind, 'unsupported');
	assert.equal(parse('通知の設定を探して')[0].intent.kind, 'settings');
	assert.equal(parse('「通知」のノートを検索')[0].intent.kind, 'posts');
	for (const s of [
		'今のDMを見せて',
		'@ao_sketchに「こんにちは」を送って',
		'ＤＭを教えて',
		'dm一覧',
		'あおいさんに「手紙」をDMして',
		'ダイレクトメッセージで送信',
		'@ao_sketch にメッセージを送って',
		'DMの通知は？',
		'個別チャットを開いて',
		'DMで「こんにちは」と投稿',
	]) {
		assert.equal(planRequests(s, { kind: 'task', verb: 'create' }, new Date(), { topic: 'chat' })[0].intent.kind, 'noDM', s);
	}
	assert.equal(parse('「DMが届いた」と投稿して')[0].intent.kind, 'note');
	assert.equal(parse('「通知を確認する」をタスクに追加')[0].intent.kind, 'task');
});

test('「と投稿」の前の文は日付やアプリ操作でなく本文として扱う', () => {
	const note = (raw, previous) => planRequests(raw, previous, new Date(), { topic: 'dialogue' })[0].intent;
	for (const s of [
		'今日はいい天気だね、と投稿',
		'「今日はいい天気だね」と投稿',
		'今日はいい天気だね　と投稿して',
		'今日はいい天気だね、って投稿して！',
	]) {
		const d = note(s);
		assert.equal(d.kind, 'note', s);
		assert.equal(d.verb, 'create');
		assert.equal(d.title, '今日はいい天気だね');
	}
	const d = note('明日１５時、コーヒー飲みたい！☕️、とフォロワー限定で投稿');
	assert.equal(d.title, '明日１５時、コーヒー飲みたい！☕️');
	assert.equal(d.visibility, 'followers');
	assert.equal(note('こんにちは、とホームに投稿して').visibility, 'home');
	assert.equal(note('昼にカレーを食べた、と投稿').kind, 'note');
	assert.equal(note('タスクを追加したよ、と投稿').title, 'タスクを追加したよ');
	assert.equal(note('グローバルの投稿を読み込んで、と投稿').kind, 'blocked');
	assert.notEqual(note('今日はいい天気だね、と投稿しないで').verb, 'create');
	assert.deepEqual(
		planRequests('タスク「買い物」を作成、今日はいい天気だね、と投稿').map((s) => s.intent.kind),
		['task', 'note'],
	);
});

test('HATaboの直前参照では取り消しと否定、引用、停止を分ける', () => {
	const prev = { kind: 'event', committed: true, id: 'e25' };
	for (const s of [
		'いまの予定を取り消し',
		'さっき入れた予定をキャンセル',
		'今の予定を取り消して',
		'先ほど追加したイベントを取消し',
		'そのスケジュールを取り消してほしい',
	]) {
		assert.equal(recentCancellation(s), 'event', s);
		assert.equal(parse(s, prev)[0].intent.targetId, 'e25', s);
	}
	for (const s of ['いまのを取り消し', '今の取り消して', 'さっきの、やっぱりキャンセル', 'それを取り消して', '直前のやつはなかったことにして']) {
		assert.equal(recentCancellation(s), 'last', s);
	}
	for (const s of [
		'いまの予定を取り消さないで',
		'今のをキャンセルしないで',
		'「さっきのを取り消し」と投稿',
		'さっきの予定を削除する方法',
		'止めて',
		'別の予定にして',
	]) {
		assert.equal(recentCancellation(s), null, s);
	}
	assert.equal(parse('いまの予定を取り消し、と投稿', prev)[0].intent.title, 'いまの予定を取り消し');
});
test('HATaboの書き出しと管理者・DMの記録を混同しない', () => {
	for (const s of [
		'会話ログを書き出して',
		'チャットボットの会話履歴をエクスポート',
		'ハタボのログをダウンロード',
		'HATaboの会話をテキストで書き出し',
	]) {
		assert.equal(parse(s)[0].intent.target, 'hatabo', s);
	}
	assert.equal(parse('管理者用の会話ログを書き出して')[0].intent.kind, 'unsupported');
	assert.equal(parse('DMの会話ログを書き出して')[0].intent.kind, 'noDM');
});
test('ノートの公開範囲と本文の境界、直前の確認と削除して編集を区別する', () => {
	const parseOne = (raw, previous) => parse(raw, previous)[0].intent;
	const scoped = parseOne('フォロワー限定で「空は青い :star: #朝」と投稿');
	assert.equal(scoped.visibility, 'followers');
	assert.equal(scoped.title, '空は青い :star: #朝');
	assert.equal(parseOne('ホームで会おう、と投稿').title, 'ホームで会おう');
	assert.equal(parseOne('公開で「フォロワー限定の意味」と投稿').visibility, 'public');
	const previous = { kind: 'note', verb: 'create', committed: true, id: 'test-note' };
	const check = parseOne('いまの投稿を確認', previous);
	assert(check.list);
	assert.equal(check.targetId, 'test-note');
	const change = parseOne('この投稿を「訂正」に編集', check);
	assert.equal(change.title, '訂正');
	assert.equal(change.targetId, 'test-note');
	assert.equal(change.verb, 'edit');
	for (const cmd of ['削除して編集', '削除して再編集', '編集して削除']) {
		const remove = parseOne('今のノートを' + cmd, previous);
		assert(remove.redraft);
		assert.equal(remove.verb, 'delete');
		assert.equal(remove.targetId, 'test-note');
	}
	assert(!parseOne('今のノートを削除', previous).redraft);
	assert.equal(parseOne('今の投稿を削除しないで', previous).kind, 'unsupported');
	assert.equal(parseOne('「削除して編集」と投稿').verb, 'create');
	assert.equal(parseOne('グローバルの投稿を確認').kind, 'blocked');
	assert.equal(parseOne('トレンドのノートを削除して編集').kind, 'blocked');
	assert.equal(parseOne('自分の投稿を見せて').list, true);
});
test('省略した取り消しは依頼全体が一致した場合だけ扱う', () => {
	for (const raw of ['いまのなしで', '今のを取消', 'それを無しにして', 'さっきのやっぱりなし']) assert.equal(parse(raw)[0].intent.kind, 'cancelRecent', raw);
	for (const raw of ['今の予定を取り消さないで', '今のをなしにしないで', 'さっきの予定をキャンセルしないで']) assert(!parse(raw)[0].intent.verb, raw);
});
