/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { schedulePeriod } from './schedule-intents.js';
import { dateRange } from './ja/bot-filters.js';
import { plannerTarget } from './ja/record-requests.js';
import { eventDraft, readInstruction } from './ja/intents.js';
import type { Intent } from './types.js';

const foodName = /(?:カレー|味噌汁|みそ汁|サラダ|クッキー|ケーキ|グラタン|パスタ|シチュー|ごはん|ご飯|チャーハン|炒飯|オムライス|卵焼き|唐揚げ|からあげ|スープ|サンドイッチ|ハンバーグ|うどん|ラーメン|弁当|おにぎり|そば|丼|パン|定食|鍋|餃子|煮物|料理)$/;
const categories = { 主菜: 'main', メイン: 'main', 副菜: 'side', スープ: 'soup', 汁物: 'soup', 主食: 'staple', デザート: 'dessert', おやつ: 'dessert' } as const;

export function mealJournalIntent(raw: string, now: Date): Intent | undefined {
	const { plain, balanced, words } = readInstruction(raw);
	const s = plain.replace(/[\s。！!、,]/gu, '');
	if (!balanced || !/朝食|昼食|夕食|夜食|食事|ごはん|ご飯|ランチ|おやつ|間食|朝飯|昼飯|夕飯|晩飯/.test(s)) return;
	if (/レシピ|ノート|投稿|タスク|予定|タイムライン|目標|学習|気持ち|気分|イシュー|通知|設定|@|開いて|起動/.test(s)) return;
	const preset = /テンプレ|定番|いつもの/.test(s);
	const read = /見せ|みせ|一覧|確認|教え|検索|探し|表示|ある[?？]|いつ[?？]|何を|[?？]$/.test(s);
	const level = /抜いた|食べ(?:られ)?なかった/.test(s) ? 'none' : /少しだけ|少なめ/.test(s) ? 'little' : /しっかり食べた/.test(s) ? 'ate' : undefined;
	const slot = /朝/.test(s) ? 'breakfast' : /昼|ランチ/.test(s) ? 'lunch' : /間食|おやつ|夜食/.test(s) ? 'snack' : /夕|晩|夜/.test(s) ? 'dinner' : undefined;
	if (!preset) {
		if (!level || !read) return;
		return { kind: 'meal', verb: 'list', list: true, level, slot, match: words[0], ...dateRange(s, now) };
	}
	if (words.length > 1 || /全て|全部|まとめて|他の人|しない|しなく|しなけれ|ないで|やめ|不要|以外|せず|代わり|したら|手順|方法/.test(s)) return { kind: 'unsupported' };
	const base: Intent = { kind: 'meal', option: 'mealTemplate', reference: words[0], slot };
	if (/削除|消し|修正|変え|編集|変更|取り消|登録|保存|作成|作って|追加/.test(s)) return { ...base, verb: 'open' };
	if (read || !/記録|食べた|食べました|使って/.test(s)) return { ...base, list: true, verb: 'list' };
	const span = dateRange(s, now);
	const time = eventDraft(s, '', now).time;
	return { ...base, verb: 'create', date: span.from || undefined, time: time || undefined,
		invalidDate: !!(span.invalid || span.from !== span.to || /明日|明後日|あした|あさって|先日|[月火水木金土日]曜/.test(s)),
		invalidTime: !time && /\d+(?:時|:)/.test(s) };
}

// 引用された料理名はそのまま扱う。補足欄で一行ずつ指定された場合も名前の中の「と」は残す。
export function menuNames(input: ReturnType<typeof readInstruction>, request = false): string[] {
	const { text, spans, words } = input;
	const names: string[] = [];
	const separator = !request && /[、,\n]/.test(text) ? /[、,\n]/ : /[、,]|(?<=[^と、,\s])と(?=.)/;
	let start = 0;
	for (let i = 0; i <= spans.length; i++) {
		const quote = spans[i];
		let part = text.slice(start, quote?.start).trim();
		const end = request && /買い物|買物|買い出し|材料/.test(part);
		if (request) {
			part = part.split(/買い物|買物|買い出し|材料/)[0].replace(/\s+/g, '')
				.replace(/^(?:hatask|ハタスク|はたすく)(?:の|で)?/i, '').replace(/\d+人(?:前|分)(?:の|で)?/, '')
				.replace(/(?:自分の|マイ)?レシピ(?:の|から|で)?/g, '').replace(/(?:の|で|から|用)$/, '');
		}
		if (i > 0) part = part.replace(/^と/, '');
		if (quote) part = part.replace(/と$/, '');
		names.push(...part.split(separator).map(t => t.trim()).filter(Boolean));
		if (end) return [...names, ...words.slice(i)];
		if (quote) {
			names.push(quote.value);
			start = quote.end;
		}
	}
	return names;
}

export function shoppingIntent(raw: string): Intent | undefined {
	const input = readInstruction(raw);
	const s = input.plain.replace(/[\s。！!]/gu, '');
	if (!input.balanced || !/買い物(?:リスト|メモ)|買物リスト|買い出し(?:リスト|メモ)|レシピ.*材料.*(?:まとめ|一覧に)/.test(s)) return;
	if (/タスク|予定|リストに追加|フォルダ|投稿|ノート|タイムライン|メッセージ|検索|ドライブ|通知|記録|@/.test(s)) return;
	if (/ないで|やめ|たら|せず|しない|まとめず|ずに|削除|消し|書き換え|追加|編集|保存|共有|他の人|外して|以外|を除/.test(s)) return { kind: 'unsupported' };
	const sizes = Array.from(s.matchAll(/([+-]?\d+(?:\.\d+)?)人(?:前|分)/g));
	if (sizes.length > 1) return { kind: 'unsupported' };
	const recipeNames = menuNames(input, true);
	return { kind: 'recipe', field: 'shopping', verb: 'list', list: true, count: sizes[0] ? Number(sizes[0][1]) : undefined, recipeNames };
}

function recipe(s: string, words: string[], changing: boolean, now: Date): Intent | undefined {
	const cooked = s.match(/^(?:昨日|きのう|今日|きょう|一昨日|おととい)?(?:の)?(?:朝食|朝ご飯|朝ごはん|朝|昼食|昼ご飯|昼ごはん|昼|夕食|夕飯|晩ご飯|晩ごはん|夜|おやつ)?(?:に)?(.{0,60}?)を?(?:作った|つくった|調理した)(?:よ|ので記録|と記録|のを記録|から記録|。?記録)?(?:して)?$/);
	const linked = /レシピ/.test(s);
	const cooking = /(?:料理|調理)(?:の)?(?:記録|履歴|ログ)|自炊(?:の)?(?:記録|履歴|ログ)|作った料理|作ったもの/.test(s);
	if (!linked && !cooking && !(cooked && (words[0] || foodName.test(cooked[1])))) return;
	const servings = s.match(/(\d+)人(?:前|分)/)?.[1];
	const minutes = s.match(/(\d+)分(?:間|で|かか|の|に|$)/)?.[1];
	const count = servings ? Number(servings) : undefined;
	const timeSpent = minutes ? Number(minutes) : undefined;
	const remove = changing && /消して|取り消し|削除|消去/.test(s);
	const edit = changing && /更新|修正|変更|変えて|にして|直して|改名/.test(s);
	const create = changing && /作成|追加|登録|記録して|を保存|書き留め|下書きにして/.test(s);
	if (cooking || cooked || linked && /作った|調理した|料理を記録/.test(s)) {
		const title = words[0] || cooked?.[1]?.replace(/を$/, '') || undefined;
		const verb = remove ? 'delete' : edit ? 'open' : changing && (create || !!cooked || /作ったと記録|作ったので記録/.test(s)) ? 'create' : 'list';
		const range = dateRange(s, now);
		const timing = eventDraft(s, '', now);
		const slot = /朝/.test(s) ? 'breakfast' : /昼/.test(s) ? 'lunch' : /夜|夕|晩/.test(s) ? 'dinner' : /おやつ|間食/.test(s) ? 'snack' : undefined;
		const cost = s.match(/(\d+)円/)?.[1];
		return { kind: 'cooking', verb, list: verb === 'list', ...range, title, match: title, count, minutes: timeSpent, slot, amount: cost ? Number(cost) : undefined,
			date: timing.date || range.from, time: timing.time, invalidTime: timing.invalidTime, invalidDate: timing.invalidDate,
			memo: /メモ/.test(s) ? words[1] : undefined, on: /hatadyにも/i.test(s), target: linked ? 'recipe' : undefined };
	}
	const shared = /共有|みんな|他の人/.test(s);
	const name = words[0] || s.match(/^(?:私の|自分の)?(.+?)のレシピ/)?.[1]?.replace(/^(?:私|自分|みんな|共有|おすすめ|人気|全て|すべて|新着|最近|\d+人分)$/, '') || undefined;
	const category = Object.entries(categories).find(([key]) => s.includes(key) && linked)?.[1];
	const append = /(?:材料|手順|作り方|タグ).*(?:追加|足して)/.test(s);
	const verb = remove ? 'delete' : append || edit && !create ? 'edit' : create ? 'create' : 'list';
	const changeName = /名前|名称|タイトル|改名/.test(s) || words.length > 1 && !/メモ|概要|説明|タグ|材料|手順/.test(s);
	if (/開いて|開く|画面へ/.test(s) || remove && /材料|手順|タグ|まとめて|一括|すべて|全て/.test(s)) return { kind: 'recipe', verb: 'open' };
	if (shared && verb !== 'list') return { kind: 'unsupported' };
	if (verb !== 'list' && /写真|共有|指定|公開|参照|参考|リンク|まとめて|一括|すべて|全て/.test(s)) return { kind: 'recipe', verb: 'open' };
	return { kind: 'recipe', verb, list: verb === 'list', target: shared ? 'shared' : 'mine', count, minutes: timeSpent, category,
		match: category && name && Object.hasOwn(categories, name) ? undefined : name, title: verb === 'create' ? name : changeName ? words[1] : undefined,
		description: /概要|メモ|説明/.test(s) ? words[1] : undefined, tag: /タグ/.test(s) ? words.at(-1) : undefined, status: /下書き/.test(s) ? 'draft' : undefined,
		field: /材料/.test(s) ? 'ingredients' : /手順|作り方/.test(s) ? 'steps' : undefined,
		input: /材料|手順|作り方/.test(s) ? words[1] : undefined, how: /追加|足して/.test(s) ? 'append' : undefined,
		by: /よく作|回数/.test(s) ? 'cooked' : /名前順|名前で/.test(s) ? 'title' : 'recent' };
}

function replyStatus(word: string): NonNullable<Intent['expectedStatus']> {
	if (/^(?:不参加|欠席|辞退|参加しない|行かない|断って)$/.test(word)) return 'declined';
	if (/^(?:検討|未定|保留)$/.test(word)) return 'maybe';
	return 'going';
}

// 「参加で」と「参加できますか」は途中まで同じ。回答の末尾と、変更元の指定を一緒に確認する。
function sharedReply(s: string) {
	const reply = s.match(/(不参加|欠席|辞退|参加しない|行かない|断って|検討|未定|保留|出席|参加|行く|行きます)(?:で|と|に|へ)?(?:回答|返信|返事|変更|訂正|修正|変え|お願い)?(?:する|します|して|て|したい|です)?(?:ください|下さい|ほしい|ね)?$/);
	if (!reply || reply.index == null) return;
	const prefix = s.slice(0, reply.index);
	const previous = prefix.match(/(不参加|欠席|辞退|未定|保留|検討|参加|出席)から$/);
	const rest = previous ? prefix.slice(0, previous.index) : prefix;
	if (/参加(?!確認)|欠席|出席|辞退|未定|検討|保留|行かな|行く|しない|やめ|でき|出来|以外|どちら|どっち|もしも|なら|たら|[?？]/.test(rest)) return;
	return { status: replyStatus(reply[1]), expectedStatus: previous ? replyStatus(previous[1]) : undefined };
}

export function hataskIntent(raw: string, d: Intent, now: Date): Intent | undefined {
	if (d.recent || !['event', 'task', 'meal', 'chooseRecord', 'chooseSearch', 'posts', 'unknown', 'chat', 'launch', 'unsupported', 'session'].includes(d.kind)) return;
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.replace(/[\s。！!、,]/gu, '').replace(/^(?:hatask|はたすく)(?:で|の|に)?/i, '');
	if (!balanced || /(?:投稿|ノート|タイムライン|イシュー|絵文字|メッセージ|設定|ユーザー|検索範囲|リノート|のタスク|をタスク|という予定)/.test(s)) return;
	const changing = !/(?:[?？]|しない|しなくて|やめ|いらない|不要|やらない|禁止|しないで|方法|やり方|できる|出来る|たら|するには|予定です|する予定|しません|教えて|見せて|確認したい)/.test(s);
	const calendar = /予定|イベント|カレンダー|スケジュール/.test(s);
	const shared = /共有|(?<!非)公開|招待|出欠|参加確認|メンバー限定|参加者|シェア/.test(s);
	if ((calendar && shared && !/レシピ|ランキング/.test(s)) || /出欠(?:の)?回答/.test(s)) {
		// 共有は Hatask 本体で宛先と公開範囲を確認してから保存する。
		const create = changing && /新規|作成|作って|登録|追加|入れて|予定にして/.test(s) && !/編集|変更|削除|取り消|参加者を追加|メンバーを追加/.test(s);
		if (create) {
			const timing = eventDraft(s, '', now);
			return { kind: 'sharedEvent', verb: 'draft', title: words[0], date: timing.date || undefined, time: timing.time || undefined, end: d.end,
				visibility: /公開/.test(s) && !/非公開|公開範囲|指定|限定|だけ|招待|メンバー|@/.test(s) ? 'public' : 'specified',
				allDay: /終日|一日中/.test(s), on: /出欠|参加確認/.test(s) && !/なし|不要|オフ/.test(s) };
		}
		const status = /欠席|辞退|不参加|参加しない|行かない|断って/.test(s) ? 'declined' : /検討|未定|保留/.test(s) ? 'maybe' : /出席|参加する|参加します|参加予定の|参加で|に参加$|行く|行きます/.test(s) ? 'going' : undefined;
		const pending = /未回答|返事(?:を|が)?して(?:い)?な|回答(?:を|が)?して(?:い)?な|出欠(?:を)?出して(?:い)?な|未返信/.test(s);
		const totals = /人数|何人|何名|内訳|集計|出欠状況|参加状況/.test(s);
		const answered = !!status && /回答した|返事した|にした|自分が|私が|参加予定の|一覧/.test(s);
		if (pending || totals || answered) {
			return { kind: 'sharedEvent', verb: 'list', list: true, match: words[0], field: pending ? 'pending' : totals ? 'totals' : 'answered',
				status, by: /自分(?:が|の)主催|私(?:が|の)主催|主催している/.test(s) ? 'me' : undefined, ...schedulePeriod(s, now) };
		}
		const response = (changing || /に参加しない$/.test(s)) ? sharedReply(s) : undefined;
		const close = changing && /締め切|締切|受付終了|参加確認を終了|再開/.test(s);
		const verb = response ? 'rsvp' : close ? 'close' : /作成|登録|追加|編集|削除|変更|予定にして|保存|共有して|共有したい|公開して|公開したい|公開に|招待して|シェア/.test(s) ? 'open' : 'list';
		const host = s.match(/@([a-z0-9_]+)(?=の|さん|主催|が|による|$)/i)?.[1];
		const mine = /(?:私|自分)(?:の|が)(?:主催|共有予定)/.test(s);
		const target = plannerTarget(s, now);
		if (response || close) {
			if (!target || words.length > 1 || (s.includes('@') && (!host || s.split('@').length !== 2)) ||
				(!host && !mine && /主催|さんの|さんが|さん主催/.test(s)) || (host && mine) || (response && close)) return { kind: 'unsupported' };
		}
		return { kind: 'sharedEvent', verb, list: verb === 'list', match: words[0], ...response, by: host ? '@' + host : mine ? 'me' : undefined,
			on: !/再開/.test(s), ...schedulePeriod(s, now), ...target };
	}
	if (/タスク|todo|やること/i.test(s)) return;
	if (/ランキング|順位|何位/.test(s) && /hatask|はたすく|花|宴|ログイン|阻止|雫/i.test(plain)) {
		const off = /不参加|参加をやめ|参加しない|非表示|抜け|外して|辞退/.test(s);
		const toggle = (changing || /参加をやめ|参加しない$/.test(s)) && (off || /参加する|参加します|参加して|に参加$|参加したい/.test(s));
		return { kind: 'ranking', verb: toggle ? 'configure' : 'list', list: !toggle, on: !off,
			term: /今日|本日/.test(s) ? 'day' : /週/.test(s) ? 'week' : 'month',
			field: /阻止/.test(s) ? 'block' : /宴/.test(s) ? 'utage' : /ログイン/.test(s) ? 'login' : /花/.test(s) ? 'flower' : undefined,
			countOnly: /順位|何位|自分の/.test(s) };
	}
	if (/(?:みんな|皆|他の人|公開中|共有)(?:の)?(?:お?花|ガーデン)/.test(s) && !/花壇|かだん|雫|しずく|注いで|水やり|水を|水あげ|育て|季節|種|収穫して|変え|公開範囲/.test(s)) {
		return { kind: 'gardens', list: true, verb: 'list', query: words[0], by: /古い/.test(s) ? 'oldest' : 'newest', page: Number(s.match(/(\d+)ページ/)?.[1] ?? '1') };
	}
	return recipe(s, words, changing, now);
}
