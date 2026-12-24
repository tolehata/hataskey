/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { smallTalkReply } from './smalltalk.js';
import { planRequests } from './requests.js';

const now = new Date(2026, 11, 23, 13);
const intent = (s, state = {}) => planRequests(s, null, now, state)[0].intent;
function talk(state = {}) {
	return raw => {
		const d = intent(raw, state);
		expect(d.kind, raw).toBe('chat');
		const reply = smallTalkReply(d, state);
		state = reply.next;
		return reply;
	};
}

describe('ひとことの会話', () => {
	test.each(['なにこれ', 'なにこれ？', 'え、なにこれｗ', 'なんだこれ', 'これ何？', 'これは何？', 'ここどこ', 'ここは何するところ？', '意味わからん'])('「%s」には自分の説明をする', s => {
		expect(intent(s).topic, s).toBe('what');
		expect(smallTalkReply(intent(s)).text).toMatch(/HATabo/);
	});
	test('直前がダジャレやしりとりなら、「なにこれ」はそのことだと受け取る', () => {
		const joke = talk();
		joke('ダジャレを言って');
		expect(joke('なにこれ').text).toMatch(/ダジャレです/);
		expect(joke('もう一つ').text).toMatch(/いっすね|カレー/);
		const game = talk();
		game('しりとり');
		expect(game('なにこれ').text).toMatch(/しりとりです/);
	});
	test.each([
		['まじ？', 'really'], ['マジで？', 'really'], ['へぇ', 'isee'], ['www', 'laugh'], ['やばｗ', 'wow'], ['すげー', 'wow'], ['かわいいね', 'cute'],
		['なんで？', 'why'], ['何歳？', 'age'], ['どこ住み？', 'where'], ['今日誕生日なんだ', 'birthdayMine'], ['誕生日おめでとう', 'congrats'],
		['寒い', 'cold'], ['今日寒いね', 'cold'], ['寂しい', 'sad'], ['むかつく', 'angry'], ['だるい', 'lazy'], ['仕事行きたくない', 'duty'], ['試験勉強つらい', 'duty'],
		['テスト終わった！', 'dutyDone'], ['頭痛い', 'sick'], ['地震あった？', 'quake'], ['メリークリスマス', 'christmas'], ['よいお年を', 'yearend'],
		['ゲーム負けた', 'gameResult'], ['ゲーム楽しい', 'gameWin'], ['旅行行きたい', 'wantgo'], ['もう寝るわ', 'sleep'], ['おみくじ', 'fortune'],
		['Hataskって何？', 'about'], ['Hatadyってなに', 'about'], ['HATaboってなに', 'about'], ['聞いてる？', 'listening'], ['にゃーん', 'meow'],
	])('「%s」を %s として受け取る', (s, topic) => {
		const d = intent(s);
		expect(d).toMatchObject({ kind: 'chat', topic, settled: true });
		const reply = smallTalkReply(d);
		expect(reply.text.length).toBeGreaterThan(0);
		// 選べる返事も、必ず会話として続く。
		for (const choice of reply.choices) expect(intent(choice, reply.next).kind, choice).toBe('chat');
	});
	test('日付と時刻、かんたんな計算に答える', () => {
		vi.useFakeTimers({ now });
		try {
			expect(smallTalkReply(intent('今何時？')).text).toMatch(/^13時00分/);
			expect(smallTalkReply(intent('今日何曜日？')).text).toMatch(/2026年12月23日（水）/);
		} finally {
			vi.useRealTimers();
		}
		for (const [s, answer] of [['1+1は？', '2 '], ['12×3', '36 '], ['10-4は？', '6 '], ['7÷2=', '3.5 '], ['1.5かける2', '3 '], ['3割る0', '0で割る']]) {
			expect(smallTalkReply(intent(s)).text.startsWith(answer), s).toBe(true);
		}
		expect(intent('12-25').topic).not.toBe('sum');
	});
	test('しりとりで言葉を確かめ、「ん」・繰り返し・違う音を見分ける', () => {
		const say = talk();
		expect(say('しりとりしよう').text).toMatch(/「り」から/);
		expect(say('ごりら').text).toMatch(/「り」から始まる/);
		expect(say('林檎').text).toMatch(/ひらがなかカタカナ/);
		const first = say('リス');
		expect(first.text).toMatch(/^「す/);
		const word = first.next.word;
		expect(say(word).text).toMatch(/から始まる|もう出ています/);
		expect(say(word.replace(/ー/g, '').at(-1) + 'ん').text).toMatch(/私の勝ち/);
	});
	test('近況は言葉を拾って返し、知らない質問には知ったふりをしない', () => {
		const say = talk();
		expect(say('髪切った').text).toMatch(/^髪切ったんですね/);
		expect(say('新しいスマホ買ったよ').text).toMatch(/^新しいスマホ買ったんですね/);
		expect(say('フランス革命は何年に起きたの？').text).toMatch(/わかりません|引き出し/);
		for (const s of ['推しのライブ当たった', '隣の部屋がうるさい']) expect(say(s).text, s).not.toMatch(/印象に残ったこと/);
	});
	test.each(['本読んだ', '映画見たんだ', 'アニメ見た'])('「%s」を記録の一覧と取り違えない', s => {
		expect(intent(s).kind).toBe('chat');
	});
	test('話の途中の「あなたは？」や行きたい場所は、続いている話題の返事になる', () => {
		const say = talk();
		say('雑談しよう');
		say('話題を出して');
		expect(say('海に行きたい').text).toMatch(/休日/);
		expect(say('あなたは？').text).toMatch(/本屋さん/);
		expect(say('どういうこと？').text).toMatch(/わかりにくくて/);
	});
	test('アプリの話や依頼は、雑談として流さない', () => {
		for (const [s, kind] of [
			['タスク「寒い」を追加', 'task'], ['「なにこれ」と投稿して', 'note'], ['「死にたい」を検索', 'chooseSearch'], ['昼にカレーを食べた', 'meal'],
			['今日は英語を30分勉強した', 'log'], ['何ができる？', 'help'], ['わからない', 'help'], ['通知が来ない', 'unknown'], ['トマト', 'unknown'],
			['トレンドの投稿を見せて', 'blocked'], ['やめて', 'unsupported'],
		]) expect(intent(s).kind, s).toBe(kind);
		for (const s of ['ボタンが押せない', '画面が固まった', '絵文字が出てこない']) expect(intent(s).kind, s).not.toBe('chat');
	});
	test('つらさが深い発言には冗談や遊びを挟まず、人につながる窓口を伝える', () => {
		for (const s of ['死にたい', 'もう消えたい', '仕事がつらくて死にたい', '生きていたくないです', 'もう疲れました\n死にたいです']) {
			const d = planRequests(s, null, now, {}).map(r => r.intent).find(it => it.topic === 'crisis');
			expect(d, s).toBeDefined();
			const reply = smallTalkReply(d);
			expect(reply.text).toMatch(/0120-061-338/);
			expect(reply.choices).toEqual([]);
			const next = smallTalkReply(intent('うん', reply.next), reply.next);
			expect(next.text).toMatch(/話せる人/);
			expect(next.choices).toEqual([]);
			expect(intent('なぞなぞ', reply.next).topic).toBe('riddle');
		}
	});
	test('長い繰り返しの入力でも照合が止まらない', () => {
		const start = performance.now();
		for (const s of ['だよね'.repeat(33), 'めっちゃ'.repeat(24) + '!', 'www'.repeat(33), 'あ'.repeat(100), '今日'.repeat(50)]) intent(s);
		expect(performance.now() - start).toBeLessThan(1000);
	});
});
