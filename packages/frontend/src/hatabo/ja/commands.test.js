/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { planRequests } from './requests.js';
import { interruptWord, similarity } from './commands.js';
import { noteFilters } from './bot-filters.js';
const now = new Date(2026, 11, 15, 14);
const get = (s, ctx) => planRequests(s, ctx, now)[0].intent;
test('使い方や可否の質問は実行しない。停止語と本文を区別する', () => {
	for (const q of [
		'何ができる？',
		'なにできる',
		'どういうことができる？',
		'いま何が得意？',
		'使える機能は？',
		'Hatadyに何を頼める？',
		'タスク「家事」を完了にできる？',
		'やれることは？',
		'わからない',
		'ヘルプ',
		'機能を教えて',
		'何ならできる？',
		'どこまで頼める？',
		'得意なことは？',
		'あなたに頼めるのは何？',
		'何に対応してる？',
		'Hataskで出来る操作',
		'どのようなことに対応していますか',
		'対応している内容を教えて',
	]) {
		assert.equal(interruptWord(q), 'help', q);
		assert.equal(get(q).kind, 'help', q);
	}
	for (const q of ['やめて！', 'キャンセルしてください', 'ストップ', '中止', 'いったん止めて', 'Stop!', 'ちがう', 'それは違う']) assert(['wrong', 'stop'].includes(interruptWord(q)), q);
	for (const text of ['「止めて」をタスクに追加', '「何ができる？」と投稿して', '「ストップ」の投稿を検索']) assert.equal(interruptWord(text), '');
	assert.equal(get('「何ができる？」と投稿して').title, '何ができる？');
	for (const s of [
		'タスクを作らないで',
		'タスク「本を返す」を完了しないで',
		'タスクをすべて削除',
		'本棚のすべてを削除',
		'コレクションを全件削除',
	]) assert.equal(get(s).kind, 'unsupported', s);
});
test('急ぎは優先度。タスク名や締切を勝手に埋めない', () => {
	const empty = get('急ぎでタスクを作成');
	assert.equal(empty.title, '');
	assert.equal(empty.priority, '高');
	assert(!empty.date);
	const full = get('急ぎで明日までに切手を買うタスクを作成');
	assert.equal(full.title, '切手を買う');
	assert.equal(full.priority, '高');
	assert.equal(full.date, '2026-12-16');
	assert.equal(get('急ぎじゃない「風呂掃除」のタスクを作って').priority, '低');
	const rename = get('タスク「写真を整理する」の名前を変更');
	assert.equal(rename.match, '写真を整理する');
	assert(!rename.title);
	assert.equal(get('タスク名を「お花を買う」に変更').title, 'お花を買う');
	assert.deepEqual(
		planRequests('タスク「書類を整理」と「食器を洗う」を追加').map((x) => x.intent.title),
		['書類を整理', '食器を洗う'],
	);
	assert.equal(get('タスクを2件作成').kind, 'taskNames');
	assert.equal(get('明日朝にやることを追加').kind, 'task');
});
test('食事についての発言・希望・質問・修正を区別する', () => {
	for (const [input, slot, title, date] of [
		['昼にカレーを食べた', '昼', 'カレー', '2026-12-15'],
		['朝はパンを食べました', '朝', 'パン', '2026-12-15'],
		['昨日の晩ご飯にそばを食べた', '夜', 'そば', '2026-12-14'],
		['「お茶」と「ようかん」をおやつに食べたよ', '間食', 'お茶とようかん', '2026-12-15'],
	]) {
		const d = get(input);
		assert.deepEqual([d.kind, d.verb, d.slot, d.title, d.date], ['meal', 'create', slot, title, date], input);
	}
	assert.equal(get('コロッケ食べた').slot, '');
	assert.equal(get('朝飯は抜いた').level, '食べられなかった');
	assert.notEqual(get('カレー食べたい').kind, 'meal');
	assert.equal(get('今日の昼は何を食べた？').verb, 'list');
	assert.equal(get('今日の記録を見せて').kind, 'chooseRecord');
	assert.equal(get('今日の昼ごはんを「カレー」に修正').title, 'カレー');
	assert.equal(get('「カレーを食べた」とホームに投稿して').kind, 'note');
});
test('時刻、期間、目標、作品、タスクの修正を分ける', () => {
	const event = get('明日の予定「読書会」を明後日の16時に変更');
	assert.deepEqual([event.filterDate, event.date, event.time], ['2026-12-16', '2026-12-17', '16:00']);
	const direct = get('明日15時に会議を入れて');
	assert.equal(direct.title, '会議');
	assert.equal(direct.time, '15:00');
	assert.equal(get('「説明会」の予定を明日14時から15時半まで追加').end, '15:30');
	assert.equal(get('「説明会」の予定を明日14時から13時まで追加').invalidEnd, true);
	const log = get('学習記録「単語の復習」を2時間30分に変更');
	assert.equal(log.minutes, 150);
	assert(!log.time);
	assert.equal(log.match, '単語の復習');
	const week = get('今週の学習記録を見せて');
	assert.equal(week.from, '2026-12-14');
	assert.equal(week.to, '2026-12-20');
	assert.equal(get('英語を30分').subject, '英語');
	assert.equal(get('読書目標「今年は20冊」を20冊で作成').unit, '冊');
	assert.equal(get('「海辺の図書館」を75ページまで読んだ').page, 75);
	assert.equal(get('映画「海」の感想を「良かった」に変更').review, '良かった');
	assert.equal(get('本「海辺の図書館」を削除').verb, 'delete');
	assert.equal(get('ゲーム「冒険譚」のプレイを60分記録').verb, 'create');
	assert.equal(get('さっきの記録を削除', { kind: 'meal', committed: true, id: 'm-1' }).targetId, 'm-1');
});
test('指定されたノートの検索先を守り、引用した文字列を所定の範囲で扱う', () => {
	for (const query of [
		'人気の投稿を検索',
		'グローバルタイムラインのノート',
		'トレンドを見せて',
		'GTLの投稿を検索',
		'外部サーバーの投稿を読み込む',
		'global timelineを開いて',
	]) assert.equal(get(query).kind, 'blocked', query);
	const filter = noteFilters('2026/12/1から2026/12/10までのホームの@ao_sketchの「海」のノートを検索', now);
	assert.deepEqual([filter.who, filter.scope, filter.from, filter.to, filter.query], ['ao_sketch', 'home', '2026-12-01', '2026-12-10', '海']);
	assert.equal(noteFilters('2026/12/5から2026/11/1までを検索', now).invalid, true);
	assert.equal(noteFilters('ローカルタイムラインの@ao_sketch@example.orgの投稿を検索', now).host, 'example.org');
	assert(similarity('ノート検索に時間がかかる', '検索が遅い') > 0.53);
});
test('引用した本文や名前を変更せず、閉じていない引用を実行しない', () => {
	const body = 'Ａ＆Ｂ！　明日『何ができる？』\nやめて。タスクを削除';
	const text = '「' + body + '」とホームに投稿して';
	assert.equal(interruptWord(text), '');
	assert.equal(planRequests(text).length, 1);
	assert.equal(get(text).title, body);
	assert.equal(get('「「話題」を検索、テスト」と投稿して').title, '「話題」を検索、テスト');
	assert.equal(get('「確認中のタスクを削除').unclosed, true);
	assert.equal(get('タスク「未完了」を完了').match, '未完了');
	assert.equal(get('明日１５時に予定「ＡＢＣ　1️⃣」を追加').title, 'ＡＢＣ　1️⃣');
	assert.equal(get('明日１５時に予定「ＡＢＣ　1️⃣」を追加').time, '15:00');
	assert.equal(get('「待って！」のノートを検索').filters.query, '待って！');
	assert.deepEqual(
		planRequests('「提出、印刷」と「Ａ案」をタスクに追加').map((p) => p.intent.title),
		['提出、印刷', 'Ａ案'],
	);
});
test('対象の選択・除外・類似を伴う変更や削除を一件目の実行に読み替えない', () => {
	for (const text of [
		'タスク「本を返す」か「散歩」を削除',
		'「本を返す」や「散歩」のタスクを削除',
		'タスク「本を返す」以外を削除',
		'「本を返す」に似たタスクを削除',
		'「本を返す」と「散歩」のどちらかを完了',
		'映画「夜明け」または「海」を削除',
	]) {
		const plan = planRequests(text);
		assert.equal(plan.length, 1, text);
		assert.equal(plan[0].intent.ambiguous, true, text);
	}
	assert.deepEqual(
		planRequests('「本を返す」と「散歩」のタスクを完了').map((p) => p.intent.match),
		['本を返す', '散歩'],
	);
	const issue = get('優先度高で「端末の表示崩れ」のイシューを作成');
	assert.equal(issue.priority, '高');
	assert(!issue.verb);
	assert.equal(issue.title, '端末の表示崩れ');
	assert.equal(get('イシュー「端末の表示崩れ」の優先度を低に変更').verb, 'edit');
});
