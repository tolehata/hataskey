/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction, interpret } from './intents.js';
import { noteFromSuffix, commandIntent, interruptWord } from './commands.js';
import { preferenceIntent } from './preference-intents.js';
import { settingIntent } from './setting-intents.js';
import { smallTalkIntent } from './smalltalk.js';
import { noteFilters, restrictedPrompt } from './bot-filters.js';
import { recordDetails } from './record-requests.js';
import { talkIsRequest } from './dialogue.js';
import { casualStatement } from './everyday.js';

// 入力を端末内で依頼の列に分解する。ここでは書き込まない。
export const batchSize = 12;
// 引用した複数の名前に同じ指示を適用できる。改名前後の名前やイシューとコメントは分割しない。
const requestText = readInstruction;

function sharedRequests(raw) {
	const { plain: data, spans, balanced } = requestText(raw);
	if (
		!balanced ||
		spans.length < 2 ||
		!/タスク|やること|予定|イシュー|教科|科目|読みたい本|本棚|todo/i.test(data) ||
		!/登録|追加|作成|完了|削除|クローズ|入れて|作って|済みに|復元/.test(data) ||
		/変更|修正|編集|名前|タイトル|コメント|メモ|説明|著者|削除しない|以外|どちら|どっち|どれか|いずれか|片方|または|あるいは/.test(data)
	) return [raw];
	if (spans.some((part, i) => i && !/^\s*(?:と|、|,|および|それと|と、)\s*$/.test(raw.slice(spans[i - 1].end, part.start)))) return [raw];
	const head = raw.slice(0, spans[0].start);
	const tail = raw.slice(spans.at(-1).end).replace(/^(?:を|の)?(?:\d+|[一二三四五六七八九十])(?:個|つ|件)(?:とも|ずつ)?/, 'を');
	return spans.map((part) => head + raw.slice(part.start, part.end) + tail);
}

const suffixPost = noteFromSuffix;
const preferenceEnd = /(?:にして|変えて|切り替えて|入れ替えて|並べ替えて|並び替えて|移動して|上げて|下げて|ピン留めして|解除して|してください)$/;
const parsePreference = preferenceIntent;

function splitRequests(input, previous) {
	const { text: source, spans, balanced } = requestText(input.trim());
	if (!balanced) return [source];
	// 引用符なしの単独の投稿でも記号や全角文字を保つ。
	const post = suffixPost(input);
	if (post && !/[\n;；]|(?:して|せて|追加|作成|変更|削除|検索|記録|投稿|教えて|完了|見せて|お願い)[、,，。]/.test(post.title)) return [input.trim()];
	// 検索 is also a sidebar item. Keep a full, validated list of positions together.
	if (/[、,]/.test(source) && parsePreference(source, previous)?.how === 'sequence') return [source];
	let nextSpan = 0;
	const parts = [];
	let segment = '';
	const flush = () => {
		const s = segment
			.trim()
			.replace(/^(?:[-・*]|\d+(?:[)、]|\.(?!\d)))\s*/, '')
			.replace(/^(?:(?:そして|続いて|ついでに|追加で|それから|あとで|あと|次に|さらに)[、, ]*)+/, '');
		if (s) parts.push(s);
		segment = '';
	};
	for (let i = 0; i < source.length; i++) {
		const c = source[i];
		if (spans[nextSpan]?.start === i) {
			const part = spans[nextSpan++];
			segment += source.slice(i, part.end);
			i = part.end - 1;
			continue;
		}
		if (/[、,]/u.test(c) && /お気に(?:入り|いり)/.test(segment) && /フォルダ/.test(segment) && /^(?:色|カラー)(?:を|は|:|=)/u.test(source.slice(i + 1).trimStart())) {
			segment += ' ';
			continue;
		}
		// 一つの依頼に付けたフォーム項目は、読点や改行があっても同じ依頼に残す。
		if (/[、,\n。]/u.test(c) && /^(?:優先度|カテゴリ(?:ー)?|説明|内容|本文|一言|ひとこと|感想|備考|著者|作者|メモ)(?:を|は|に|が|:|=)?\s*(?:[「『“"]|高|中|低)/u.test(source.slice(i + 1).trimStart())) {
			segment += ' ';
			continue;
		}
		if (/[\n;。]/u.test(c)) {
			flush();
			continue;
		}
		if (
			/[、,]/.test(c) &&
			(preferenceEnd.test(segment) ||
				/(?:検索|探|追加|入れて|申請|作成|登録|調べ|表示|見せて|教えて|お願い|完了|変更|記録した|記録して|削除|修正|登録して)/.test(segment))
		) {
			flush();
			continue;
		}
		const next = source.slice(i, i + 9).match(/^(?:してから|して次に|そして|それから|ついでに|あわせて|さらに|続いて)/);
		if (next && (preferenceEnd.test(segment) || /(?:検索|探|追加|申請|作成|登録|見せて|教えて|変更|移動|入れ替え)/.test(segment))) {
			flush();
			i += next[0].length - 1;
			continue;
		}
		segment += c;
	}
	flush();
	return parts.flatMap(sharedRequests);
}

// 通知を確認する依頼をタスク名などの自由回答より優先する。検索語の引用と投稿本文は解析しない。
function inboxIntent(raw, previous) {
	const { plain, balanced } = requestText(raw);
	if (!balanced) return;
	const s = plain.replace(/[\s。!?、.]+/gu, '');
	const preferences = /設定|通知音|ミュート|プッシュ通知/.test(s);
	const toSomeone =
		/(?:@[a-z0-9_]+|さん|くん|ちゃん)(?:宛て|宛)?に.{0,40}(?:送信|送って|送る|送れ|送ろう)/i.test(s) && !/ノート|投稿|リノート|ポスト/.test(s);
	const direct =
		toSomeone ||
		/(?:^|[^a-z])dm(?![a-z])|ダイレクト(?:メッセージ|チャット|メール|で|を|に)|個別(?:の)?(?:チャット|メッセージ)|プライベートメッセージ|メッセージ|チャット(?!ボット)(?:を|で|一覧|履歴|送|見|み)/i.test(
			s,
		);
	if (direct && (!preferences || /送信|送っ|送る|書い|返信|転送|読んで|見せて|みせて/.test(s))) return { kind: 'noDM' };
	const followUp =
		previous?.kind === 'notifications' &&
		/^(?:そのうち|その中で|じゃあ|では|次は)?(?:未読|既読|未確認|まだ読んでない|リアクション|返信|リプライ|最新|直近|全部|すべて|何件|何個|いくつ|\d+件)(?:の|だけ|が|は|も|を|で|に|分|新しい順に|\d+件|何件|ありますか|ある|見せて|みせて|教えて|出して|表示して|確認して|お願い|ください|にして)*$/.test(
			s,
		);
	if (
		preferences ||
		(!followUp && !/通知/.test(s)) ||
		/タスク|予定|イシュー|記録|ノート(?:を|の)?(?:検索|作成|投稿)|投稿(?:して|する|を検索)|絵文字|調べたい設定/.test(s)
	) return;
	if (/削除|取り消し|消して|既読に|未読に|解除|オンに|オフに|変更|送信|送って|更新して|停止/.test(s)) return { kind: 'unsupported' };
	if (
		!followUp &&
		!/(?:通知(?:は|ある|きてる|来てる|来た|がある|一覧|だけ|だして|ください|お願い|ない|を|何件)?$|教えて|おしえて|みせて|見せて|確認|表示|ある|あります|きて|届い|来て|きた|来た|何件|何個|いくつ|どんな|内容|詳細|中身|一覧|読む|読んで|出して|開いて|知りたい|見たい|みたい|チェック|見れる|見られ|直近|最新|未読|既読|\d+件)/.test(
			s,
		)
	) return;
	const narrowed = followUp && !/全部|すべて/.test(s);
	const status = /未読|未確認|まだ見てない|まだ読んでない/.test(s) ? 'unread' : /既読/.test(s) ? 'read' : narrowed ? previous.status : 'all';
	const type = /リアクション/.test(s) ? 'reaction' : /返信|リプライ/.test(s) ? 'reply' : narrowed ? previous.type : 'all';
	const limit = Number(s.match(/(\d+)件/)?.[1] || 0);
	return { kind: 'notifications', status, type, limit, countOnly: !limit && /何件|何個|いくつ|件数|通知の?(?:未読)?数/.test(s) };
}

function planRequests(text, previous = null, now = new Date(), chatState = {}) {
	const casual = smallTalkIntent;
	const parse = interpret;
	const filters = { noteFilters, restrictedPrompt };
	const command = commandIntent;
	const details = recordDetails;
	const parts = splitRequests(text, previous);
	if (parts.length > batchSize) return [{ raw: text, intent: { kind: 'tooMany', parts } }];
	const plan = [];
	let context = previous;
	for (const raw of parts.length ? parts : [text.trim()]) {
		const { plain: clean, words, balanced } = requestText(raw);
		let intent = parse(raw, now),
			revise = false;
		const similar = /同じ(?:もの|内容|予定|条件|時間|感じ)|もう(?:一|1)件|それも|でもう一度/.test(clean);
		const change = /変更|訂正|直して|やっぱり|にして|^タイトルは|^予定名は|^名前は/.test(clean);
		const quoted = words[0];
		const dateWord = /今日|きょう|明日|あした|明後日|あさって|[月火水木金土日]曜|\d{1,2}[月\/.-]\d{1,2}/.test(clean);
		const timeWord = /\d{1,2}(?:時|:\d{1,2})/.test(clean);
		const dateOnly = /^(?:日付は|日時は|時刻は|時間は|明日|あした|明後日|あさって|今日|来週|今週|午[前後]|\d)/.test(clean);
		const inbox = inboxIntent(raw, context);
		const note = suffixPost(raw);
		const pref = note ? null : parsePreference(raw, context);
		// Misskey のテーマは、Hataskey のテーマ（look）より先に見る。ほかの設定の依頼は、アプリの依頼に当たらなかったときだけ（resolve.ts の enrichRequest）
		const setting = note ? null : settingIntent(raw);
		const chat = casual(raw, chatState);
		const action = chat || note ? null : command(raw, context, now);
		const countOnly =
			!quoted &&
			action?.kind === 'task' &&
			action.verb === 'create' &&
			clean.match(/(?:タスク|todo|やること)(?:を|が)?\s*([0-9]+|[一二三四五六七八九十])(?:つ|件|個)/i);
		const control = interruptWord;
		const interruption = control(raw, chatState);
		if (inbox?.kind === 'noDM' && !(pref?.section === 'menu' && /左メニュー|サイド(?:バー|メニュー)|左上の機能/.test(raw) && !/[「『@]|送信|送って|読んで|見せて/.test(raw))) {
			intent = inbox;
		} else if (action?.declined) {
			intent = action;
		} else if (context?.kind === 'recipe' && context.field === 'shopping' && !words.length &&
			/^(?:じゃあ|次は|それを|やっぱり|人数を)?\d+人(?:分|前)(?:で|に|にして|でお願い|で見せて|に変えて|に変更して)?[!?。]*$/.test(clean)) {
			intent = { ...context, count: Number(clean.match(/\d+/)[0]) };
		} else if (context?.kind === 'contentList' && context.app === 'across' && !words.length &&
			/^(?:じゃあ|次は|そのうち)?(?:hatask|hatady|hatafeed|全アプリ|すべて|全部)(?:だけ|のみ|に戻して|だけに絞って|だけ見せて|に絞って)[!?。]*$/i.test(clean)) {
			const field = clean.match(/hatask|hatady|hatafeed/i)?.[0].toLowerCase() ?? 'all';
			intent = { ...context, field, page: 1, position: undefined, ids: undefined };
		} else if (context?.kind === 'contentList' && context.ids && !words.length &&
			/^(?:その中の|上から)?(?:[0-9]+|[一二三四五六七八九十])(?:番目|件目|つ目|番)(?:を)?(?:開いて|ひらいて|開く|開きたい)(?:ください|ほしい)?[!?。]*$/.test(clean)) {
			const n = clean.match(/\d+|[一二三四五六七八九十]/)[0];
			intent = { ...context, position: /^\d/.test(n) ? Number(n) : '一二三四五六七八九十'.indexOf(n) + 1 };
		} else if (['issueQuery', 'contentList'].includes(context?.kind) && !context.countOnly && !words.length &&
			/^(?:次の?ページ|前の?ページ|続き|[0-9]+ページ目)(?:(?:を|に|へ)?(?:見せて|みせて|教えて|表示して|進んで|戻って))?[!?。]*$/.test(clean)) {
			const number = clean.match(/^(\d+)ページ目/);
			const page = number ? Number(number[1]) : (context.page ?? 1) + (clean.startsWith('前') ? -1 : 1);
			intent = { ...context, page };
		} else if (inbox?.kind === 'notifications' && pref?.kind === 'displayOption' &&
			(pref.key === 'showUnreadNotificationsCount' || pref.key === 'showReplyInNotification') &&
			!/(?:設定|オン|オフ|有効|無効|非表示|隠|off|on)/i.test(clean)) {
			// 「未読通知の数を表示して」は通知を調べる依頼。表示設定には触れない。
			intent = inbox;
		} else if (setting?.misskeyTheme) {
			intent = setting;
		} else if (pref && pref.kind !== 'look') {
			// 並べ替えではタイムライン名だけを使い、投稿は取得しない。
			intent = pref;
		} else if (filters.restrictedPrompt(raw)) {
			intent = { kind: 'blocked' };
		} else if (!balanced) {
			intent = { kind: 'unsupported', unclosed: true };
		} else if (note) {
			intent = note;
		} else if (inbox) {
			intent = inbox;
		} else if (interruption === 'help') {
			intent = { kind: 'help', topic: raw };
		} else if (interruption) {
			intent = { kind: 'unsupported' };
		} else if (pref) {
			intent = pref;
		} else if (chat) {
			intent = chat;
		} else if (countOnly) {
			const count = Number(countOnly[1]) || '〇一二三四五六七八九十'.indexOf(countOnly[1]);
			intent = count > 0 && count <= batchSize ? { kind: 'taskNames', count, priority: action.priority } : { kind: 'unsupported' };
		} else if (action) {
			intent = action;
		} else if (/削除|消去|取り消して|しないで|やめて|やめたい|キャンセル|予約投稿|パスワード|退会|(?:投稿|送信)して/.test(clean)) {
			intent = { kind: 'unsupported' };
		} else if (/^(?:こんにちは|ヘルプ|help|何ができ|できること|使い方)/i.test(clean)) {
			intent = { kind: 'help' };
		} else if ((similar || change) && !context && intent.kind === 'help') {
			intent = { kind: 'unknown', contextMissing: true };
		} else if (
			context?.kind === 'event' &&
			!context.list &&
			(similar || change || (dateOnly && (!context.date || !context.title))) &&
			['help', 'event'].includes(intent.kind)
		) {
			const fresh = parse(raw + ' 予定', now);
			const title = quoted || (!context.title && !change && !similar ? fresh.title : context.title);
			intent = { kind: 'event', title, date: dateWord ? fresh.date : context.date, time: timeWord ? fresh.time : context.time };
			revise = !similar;
		} else if (
			context &&
			['issue', 'add', 'request'].includes(context.kind) &&
			!context.list &&
			(change || similar) &&
			['help', context.kind].includes(intent.kind)
		) {
			const title = quoted || raw.match(/(?:タイトルは|名前は)\s*(.+)/)?.[1] || context.title;
			intent = { ...context, title };
			revise = !similar;
		} else if (
			context &&
			['settings', 'users', 'posts'].includes(context.kind) &&
			intent.kind === 'help' &&
			(!context.query || /も(?:探|検索)|^続けて|^次は/.test(raw))
		) {
			intent = { kind: context.kind, query: quoted || raw.replace(/^(?:次は|続けて)|も(?:検索|探して).*$/g, '').trim() };
		} else if (similar && context && intent.kind === 'help') {
			intent = { ...context };
		} else if ((intent.kind === 'posts' || intent.kind === 'help') && /検索|探して|さがして/.test(clean) && !/ノート|投稿|ポスト/.test(clean)) {
			intent = { kind: 'chooseSearch', query: intent.query || quoted || '' };
		} else if (intent.kind === 'help') {
			intent = { kind: 'unknown', contextMissing: similar || change };
		}
		if (['users', 'chooseSearch', 'unknown'].includes(intent.kind) && /タイムライン|ホーム|ローカル|(?:^|[^a-z])(?:htl|ltl)|検索範囲/i.test(clean)
			&& /検索|探して|調べて|見せて|読んで/.test(clean) && !/ユーザ(?:ー)?(?:ー)?を(?:検索|探)|アカウント|設定|フォロー/.test(clean)) {
			intent = { kind: 'posts' };
		}
		if (intent.kind === 'posts') {
			const options = filters.noteFilters(raw, now);
			if (!options.query && intent.query && !options.from && !options.to && !options.who && !options.host) options.query = intent.query;
			intent = { kind: 'posts', query: options.query, filters: options };
		}
		if (intent.kind === 'event' && !intent.list) {
			if (timeWord && !intent.time) intent.invalidTime = true;
			if (dateWord && !intent.date) intent.invalidDate = true;
		}
		const inConversation = chatState.topic && !['bye', 'night'].includes(chatState.topic);
		const isAppRequest = talkIsRequest;
		// 雑談で本や食事、予定に言及しただけでは操作しない。明示された依頼や記録の定型文は受け付ける。
		const everyday =
			!quoted &&
			!intent.statement &&
			['book', 'log', 'media', 'meal', 'task', 'event', 'issue', 'request', 'subject'].includes(intent.kind) &&
			!/照会|確認|みせて|見たい|読み上げ|振り返|表示|何件|進捗|お願い|hatask|hatady|hatafeed|入れといて|保存|読了|終わった/i.test(clean) &&
			((intent.kind === 'media' && intent.list) ||
				/好き|ハマって|観た|の話|が趣味|したい|食べたい|なかった|決めてない|してる|してた|いっぱい|たくさん|読んだ|考えて|かわいい|んだ|かな|だよ|だね|いいね|いいよね|だった/.test(
					clean,
				));
		// 会話を始めていなくても、「髪切った」のような近況は依頼の失敗ではなく雑談として受け取る。
		const watched = intent.kind === 'media' && intent.list && /(?:[見観みやっ]た|[んい]だ)(?:んだ|よ|の|ー|よー)*[!！。]*$/.test(clean);
		const statement = !quoted && !context && (intent.kind === 'unknown' || watched) && !['bye', 'night'].includes(chatState.topic) && casualStatement(clean.replace(/[\s。、,.!?！？…♪〜~♡]+/gu, ''));
		if ((inConversation || statement) && !isAppRequest(clean) && !revise && (intent.kind === 'unknown' || everyday || watched)) {
			intent =
				chatState.topic === 'riddle' && chatState.index != null && /^[ぁ-んァ-ン一-龠ー]{1,20}[!！?？]*$/.test(raw)
					? { kind: 'chat', topic: 'miss', index: chatState.index }
					: {
							kind: 'chat',
							topic: 'dialogue',
							turn: 'continue',
							speech: raw
								.slice(0, 240)
								.normalize('NFKC')
								.replace(/[\s。、,.!?…♪〜~♡]+/gu, ''),
							asked: /[?？]\s*$/.test(raw),
						};
		}
		intent = details(intent, raw, now);
		if (!['chat', 'help', 'unsupported', 'unknown', 'chooseSearch', 'blocked', 'noDM'].includes(intent.kind)) context = intent;
		plan.push({ raw, intent, revise });
	}
	return plan;
}

export { planRequests, splitRequests };
