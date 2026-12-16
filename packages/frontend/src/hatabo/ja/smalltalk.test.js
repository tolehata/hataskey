/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { smallTalkIntent, smallTalkReply } from './smalltalk.js';
import { planRequests } from './requests.js';
const intent = (s, state) => planRequests(s, null, new Date(2026, 11, 15, 13), state)[0].intent;
test('挨拶やねぎらい、休憩や食べ物の話から書き込みを始めない', () => {
	for (const s of [
		'こんにちは！',
		'おはよー',
		'こんばんは',
		'おやすみなさい',
		'ありがとう！',
		'助かった',
		'今日は疲れた',
		'ただいま',
		'雑談しよう',
		'最近元気？',
		'お腹すいた',
		'今日の夜ご飯何食べようかな',
		'AIですか？',
		'明日の天気は？',
		'ダジャレを言って',
	]) {
		const d = intent(s);
		assert.equal(d.kind, 'chat', s);
		assert(!d.verb);
		assert(smallTalkReply(d).text.length > 0, s);
	}
	assert.match(smallTalkReply(intent('AIですか？')).text, /AIではありません/);
	assert.match(smallTalkReply(intent('明日の天気は？')).text, /確認できません/);
	for (const [s, k] of [
		['「こんにちは」と投稿して', 'note'],
		['タスク「おやすみ」を追加', 'task'],
		['昼にカレーを食べた', 'meal'],
		['今の気分を記録', 'mood'],
		['「ありがとう」のノートを検索', 'posts'],
		['何ができる？', 'help'],
		['トレンドの投稿を検索', 'blocked'],
	]) {
		assert.equal(intent(s).kind, k, s);
	}
});
test('なぞなぞの出題、ヒント、正解、次の問題とじゃんけんを文脈に合わせて返す', () => {
	let state = {};
	const turn = (raw) => {
		const d = intent(raw, state);
		assert.equal(d.kind, 'chat', raw);
		const reply = smallTalkReply(d, state);
		state = reply.next;
		return reply.text;
	};
	assert(!smallTalkIntent('トマト'));
	assert.match(turn('なぞなぞ'), /文房具/);
	assert.match(turn('ヒント'), /芯/);
	assert.match(turn('えんぴつ！'), /正解/);
	assert.match(turn('もう一問'), /赤い野菜/);
	assert.match(turn('答えは？'), /トマト/);
	assert.match(turn('じゃんけん'), /グー/);
	assert.match(turn('パー'), /勝ち/);
	assert.match(turn('もう一回'), /ぽん/);
	assert.match(turn('ちょき'), /あいこ/);
	assert.match(turn('お腹すいた'), /おやつ/);
	assert.match(turn('おやつ'), /たい焼き/);
	assert.match(turn('あんこ'), /あんこ派/);
	assert.notEqual(turn('お疲れ様'), turn('お疲れ様'));
});

test('日常会話の表記ゆれや続く発言では、予定や食事、コレクションを変更しない', () => {
	for (const s of [
		'こんにちは〜👋',
		'おはよ〜☀️',
		'今日は雨だね',
		'ねぇ',
		'仕事で疲れちゃった',
		'少し話を聞いて',
		'のんびり雑談',
		'君の好きな食べ物は？',
		'今日の夜ご飯なに食べようかな',
		'カレーが好き',
		'最近ゲームにハマってる',
		'今何してるの？',
		'あなたの趣味は？',
		'あなたの好きな色は？',
		'今日もがんばったよ',
		'眠れなかった',
		'おつかれさまでした',
		'こんばんは！',
		'お腹空いた〜',
		'面白い話して',
		'ひまだよー',
	]) {
		const d = intent(s);
		assert.equal(d.kind, 'chat', s);
		assert(!d.verb);
		const reply = smallTalkReply(d);
		assert(reply.text?.length > 0, s);
		for (const action of reply.choices) assert.equal(smallTalkIntent(action, reply.next)?.kind, 'chat', action);
	}
	assert.equal(intent('おはよう、今日の予定を教えて').kind, 'event');
	assert.equal(intent('「なぞなぞ」と「じゃんけん」をタスクに追加').kind, 'task');
});
test('なぞなぞの途中でもヘルプ・中断・外部投稿制限・明示的な依頼を優先する', () => {
	const q = smallTalkReply(intent('なぞなぞ')).next;
	assert.equal(intent('消しゴム', q).topic, 'miss');
	assert.equal(intent('わからない', q).topic, 'solution');
	assert.equal(intent('わからない').kind, 'help');
	assert.equal(intent('何ができる？', q).kind, 'help');
	assert.equal(intent('ストップ', q).kind, 'unsupported');
	assert.equal(intent('グローバルタイムラインの投稿を見せて', q).kind, 'blocked');
	assert.equal(intent('タスク「掃除」を追加', q).kind, 'task');
	assert.equal(intent('昼にカレーを食べた', q).kind, 'meal');
});

test('挨拶から話題をつなぎ、知らない話題でも無関係な操作を始めない', () => {
	for (const phrase of [
		'おはようございます',
		'おはようございます〜☀️',
		'こんにちは、元気？',
		'ねえ、ちょっと話そう',
		'今日もお疲れ様',
		'話し相手になって',
	]) {
		assert.equal(intent(phrase).kind, 'chat', phrase);
	}
	const state = smallTalkReply(intent('雑談しよう')).next;
	const reply = smallTalkReply(intent('旅先で珍しい花を見かけたよ', state), state);
	assert.equal(reply.next.topic, 'dialogue');
	assert.match(reply.text, /お出かけ/);
	assert(reply.choices.every((c) => smallTalkIntent(c, reply.next)?.kind === 'chat'));
	assert.equal(intent('設定を探して', state).kind, 'settings');
	assert.equal(intent('タスク「明日の準備」を作成', state).kind, 'task');
	assert.equal(intent('「こんにちは」と投稿して', state).kind, 'note');
});

test('お話ししよう、話そうよなどの誘いは会話の入口になる', () => {
	for (const s of [
		'お話ししよう',
		'お話しよう！',
		'お話ししよ〜',
		'お話しましょう',
		'お話ししましょう',
		'お話しませんか',
		'お話ししませんか？',
		'ちょっとお話ししませんか',
		'ねえ、お話ししようよ',
		'お話がしたい',
		'お話ししたい',
		'お話しして',
		'おはなししよう',
		'おはなししよー',
		'お話でもしようか',
		'お話をしよう',
		'おしゃべりしましょう',
		'雑談しよっ',
		'ちょっと雑談しない？',
		'話そうよ',
		'少し話しませんか',
		'私とお話ししよう',
		'はなそー',
		'一緒にお話しよっか',
		'ちょっとお話しできる？',
	]) {
		const d = intent(s);
		assert.equal(d.kind, 'chat', s);
		assert.equal(d.topic, 'chat', s);
		assert(smallTalkReply(d).choices.includes('話題を出して'), s);
	}
	for (const [s, k] of [
		['「お話ししよう」と投稿して', 'note'],
		['「お話ししよう」のタスクを作成', 'task'],
		['「お話ししよう」を検索', 'chooseSearch'],
		['お話ししようという投稿を検索', 'posts'],
		['何ができる？', 'help'],
	]) assert.equal(intent(s).kind, k, s);
});

test('話題とこちらからの問いを覚え、短い自由回答や「あなたは？」で会話を終わらせない', () => {
	let state = {};
	const turn = (raw, re) => {
		const d = intent(raw, state);
		assert.equal(d.kind, 'chat', raw);
		const reply = smallTalkReply(d, state);
		assert.doesNotMatch(reply.text, /苦手|答えられません|対応していません/);
		assert.match(reply.text, re);
		state = reply.next;
		for (const label of reply.choices) assert.equal(intent(label, state).kind, 'chat', label);
	};
	turn('雑談をしよう。', /のんびり/);
	turn('なにもしてないかな', /お休み/);
	turn('海に行きたい', /休日/);
	turn('あなたは？', /本屋さん/);
	turn('最近はゲームにハマってるよ', /ゲーム/);
	turn('最近は原神かな', /ゲーム/);
	turn('一人でのんびりプレイすることかな', /自分のペース/);
	turn('そっちは？', /冒険ゲーム/);
	turn('ほかの話がしたい', /どこへ/);
	turn('コーヒーが好きなんだ', /コーヒー/);
	turn('香りかな', /香り/);
	turn('君は？', /ほうじ茶/);
	turn('今日は仕事が忙しくてね', /大変/);
	turn('話を聞いて', /聞いています/);
	turn('上司がしんどい', /休める/);
	for (const [s, k] of [
		['タスクを見せて', 'task'],
		['「好きな本」の投稿を探して', 'posts'],
		['昼にカレーを食べた', 'meal'],
		['今日は英語を30分勉強した', 'log'],
		['トレンドの投稿を見せて', 'blocked'],
		['何ができる？', 'help'],
	]) {
		assert.equal(intent(s, state).kind, k, s);
	}
});

test('短い返答からゲームや音楽の感想を続け、質問を投げ返しても操作に迷い込まない', () => {
	let state = {};
	const turn = (s, expected) => {
		const d = intent(s, state);
		assert.equal(d.kind, 'chat', s);
		const r = smallTalkReply(d, state);
		state = r.next;
		assert.match(r.text, expected, s);
		assert.doesNotMatch(r.text, /苦手|答えられ|依頼の内容/);
	};
	turn('お話ししよう。', /話しましょう/);
	turn('何の話する？', /お休み/);
	turn('ゲームしてる', /ゲーム/);
	turn('ひとりで', /ペース/);
	turn('RPGが好き', /RPG/);
	turn('ゲームって何が好き？', /私なら/);
	turn('よくわからない', /行きたい/);
	turn('今日は何してたの？', /おしゃべり/);
	turn('趣味の話しよう', /夢中/);
	turn('音楽かな', /音楽/);
	turn('あなたの好きな音楽は？', /私|選ぶ/);
	assert.equal(intent('ゲームの一覧を見せて', state).kind, 'media');
	assert.equal(intent('通知を教えて', state).kind, 'notifications');
	assert.equal(intent('何ができる？', state).kind, 'help');
	turn('またね', /また/);
	assert.equal(intent('ぜんぜん別のこと', state).kind, 'unknown');
});
test('雑談中の近況や好みを記録の作成や画面遷移と取り違えない', () => {
	const state = smallTalkReply(intent('お話ししよう。')).next;
	for (const phrase of [
		'読みたい本がいっぱい',
		'好きな映画を教えて',
		'君のことを教えて',
		'日本語を勉強してる',
		'お寿司を食べたい',
		'今夜のご飯はラーメンかな',
		'気分が良くない',
		'今日はどんな気分？',
		'やることがなかった',
		'旅行の予定を考えてた',
		'最近タスクが多いんだ',
		'本を読んだ',
	]) {
		const d = intent(phrase, state);
		assert.equal(d.kind, 'chat', phrase);
		assert(!d.verb);
		assert(smallTalkReply(d, state).text);
	}
	for (const [phrase, kind] of [
		['今の気分を記録', 'mood'],
		['お昼にお寿司を食べた', 'meal'],
		['今日の学習記録を見せて', 'log'],
		['タスク「本を読んだ」を追加', 'task'],
		['明日の予定を教えて', 'event'],
	]) {
		assert.equal(intent(phrase, state).kind, kind, phrase);
	}
});
test('好きな映画と読みたい本を区別し、相手に聞き返すときも直前の話題を使う', () => {
	let state = {};
	const turn = (s) => {
		const r = smallTalkReply(intent(s, state), state);
		state = r.next;
		return r.text;
	};
	turn('雑談をしよう。');
	assert.match(turn('読みたい本がいっぱい'), /どんな本/);
	assert.match(turn('あなたは？'), /最初の一文/);
	assert.match(turn('好きな映画を教えて'), /映画/);
	turn('映画');
	assert.match(turn('あなたは？'), /観終わったあと/);
	assert.match(turn('好きな本を教えて'), /読み終わって/);
});
