/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { eventDraft, stripPrompt, readInstruction } from './intents.js';
import { dateRange } from './bot-filters.js';
import { libraryIntent } from './library.js';
import { mealStatement } from './record-requests.js';

// 定型の指示から操作案を作る。対象の特定・権限判定・承認・実行は分けて行う。
const commandText = readInstruction;
const helpPatterns = [
	/何(?:が|を|か|まで|なら|に|にでも)?(?:でき|してくれ|得意|やれ|やって|頼め|使え|お願いでき|対応|使える|サポート)/,
	/(?:どんな|どういう|どのような)(?:こと|操作|機能|依頼|しごと|仕事|使い方|お願い|相談|サービス|命令|コマンド)/,
	/(?:どこ|どの程度)まで(?:でき|対応|頼め|任せ|お願い|操作)/,
	/(?:頼める|できる|やれる|使える|お願いできる|やってくれる|対応できる|得意な)(?:こと|機能|操作|範囲|作業|依頼|コマンド|のは何)/,
	/(?:対応(?:する|している|してる|可能な)|利用できる|使える)(?:機能|操作|依頼|内容|範囲|コマンド)/,
	/(?:機能|コマンド|操作)(?:の)?一覧|(?:機能|コマンド)(?:について|を)?(?:教えて|知りたい|見せて|紹介して|説明して)|(?:機能|コマンド)(?:には|は)?何/,
	/何者|何にも対応|使い方|どう(?:やって|すれば)使|(?:使い道|自己紹介)(?:を?して|を?教えて)?$/,
	/^(?:助けて|できる|何してる|教えて|よくわからない|わからない|わかりません|分からない|使ってみたい|help|ヘルプ|機能|コマンド)$/,
	/(?:追加|検索|編集|登録|作成|削除|変更|修正|記録|相談|完了|復元|入力|投稿|リノート|頼むこと|お願い)(?:すること)?(?:って|は|も|が|に)?(?:でき(?:る|ます)|可能)/,
];

// 引用した本文の外だけを調べ、非公開の「公開」や本人限定を既定の公開範囲に読み替えない。
function privateAudience(plain) {
	const s = plain.replace(/\s+/gu, '').replace(/(?:フォロワー|ローカル|サーバー内)限定公開/gu, '');
	if (/(?:私|わたし|僕|ぼく|自分|本人|自分自身)(?:に|の|が|から)?(?:だけ|のみ|限定|以外|しか|限り|限って)/u.test(s)) return true;
	if (/(?:ほか|他)の(?:人|ユーザー|方)(?:に|から|が)(?:は|も)?見(?:え|せ|られ)ない/u.test(s)) return true;
	return /非公開|プライベート|自分用|公開(?:は|に)?(?:しない|せず)|誰にも(?:見|公開)|限定公開(?!範囲)|private\b/iu.test(s);
}

// 「…、と投稿」の前は本文。予定やタスクとして解釈したり、本文から公開範囲を決めたりしない。
function noteFromSuffix(raw) {
	const match = raw
		.trim()
		.match(
			/(?:[、,，]\s*)?(と|って|を)\s*(?:いう内容で\s*)?((?:(?:ホーム|公開|パブリック|フォロワー(?:限定(?:公開)?|のみ)?|ローカル(?:のみ|限定(?:公開)?)|サーバー内(?:のみ|限定(?:公開)?)?|連合なし)(?:に|で|へ|、)?\s*){0,2})(?:投稿|ノート|ポスト)(?:して(?:ほしい|ください|下さい|くれる|くれ|ね)?|する|したい|したいです|お願い(?:します)?)?[。!！.]*$/u,
		);
	if (!match) return;
	const input = raw.trim().slice(0, match.index).trim();
	// 引用の直前にある公開範囲だけを取り出す。「ホームで会おう、と投稿」などの本文は切り取らない。
	const prefix =
		input.match(
			/^(?:(?:ホーム|公開|パブリック|フォロワー(?:限定(?:公開)?|のみ)?|ローカル(?:のみ|限定(?:公開)?)|サーバー内(?:のみ|限定(?:公開)?)?|連合なし)(?:に|で|へ|、)\s*){1,2}(?=[「『"“])/u,
		)?.[0] || '';
	const body = input.slice(prefix.length);
	const parsed = commandText(body);
	if (!parsed.balanced || !body) return;
	const quoted = parsed.words.length === 1 && !parsed.plain.trim();
	// 「を投稿」は本文が明示された場合だけ扱い、「画像を投稿」などを本文扱いしない。
	if (match[1] === 'を' && !quoted) return;
	if (!quoted && /(?:^|[ \u3000])(?:指名|宛て|予約投稿)|^@[\w_]+@|^(?:投稿|ノート|ポスト)[:：]|(?:投稿|ポスト|ノート)しないで/.test(body)) return;
	const scope = prefix + match[2];
	const visibility = privateAudience(commandText(raw).plain) ? 'private' : /フォロワー/.test(scope)
		? 'followers'
		: /ホーム/.test(scope)
			? 'home'
			: /公開|パブリック/.test(scope)
				? 'public'
				: undefined;
	return {
		kind: 'note',
		verb: 'create',
		title: quoted ? parsed.words[0] : body,
		visibility,
		localOnly: /連合なし|ローカル|サーバー内/.test(scope),
	};
}

// 文全体が取り消しの依頼のときだけ直前の操作を参照する。引用・否定・条件を取り除かない。
function recentCancellation(raw) {
	const text = raw
		.normalize('NFKC')
		.replace(/[\s、,。!]+/gu, '')
		.replace(/^(?:すみません|ごめん(?:なさい)?|あっ?|ちょっと)?(?:やっぱり|やっぱ)?/, '')
		.replace(/やっぱり|やっぱ/gu, '');
	const match = text.match(
		/^(?:(?:たった)?(?:いま|今|さっき|先ほど|先程|直前|直近|最後|ひとつ前|一つ前|1つ前|前回|今しがた|いましがた)(?:の|に)?(?:(?:作成|追加|登録|入力|設定|予約)(?:した|してもらった)|作った|入れた|いれた|頼んだ|お願いした)?|それ|これ|その|この)(?:方の)?(予定|スケジュール|イベント)?(?:の|の方|やつ|もの|分|件|内容|操作|依頼|登録|追加|作成|を|は){0,4}(?:取り?消(?:し|す|したい)?|とりけし|キャンセル|中止|削除|消して|なかったことに|なかった事に|なし|無し|取り下げ)(?:して|て|で|にして|したい|する|を)?(?:ください|下さい|ほしい|ほしいです|くれる|くれ|お願い(?:します)?|です|ね)?$/u,
	);
	return match ? (match[1] ? 'event' : 'last') : null;
}

function interruptWord(raw, chatState) {
	const value = raw
		.normalize('NFKC')
		.trim()
		.replace(/[!。?、.\s]+$/gu, '')
		.replace(/\s+/gu, '')
		.toLowerCase();
	const loose = commandText(value)
		.plain.replace(/\s+/gu, '')
		.replace(/出来/g, 'でき')
		.replace(/なに|ナニ/g, '何')
		.replace(/事/g, 'こと');
	if (chatState?.topic === 'riddle' && chatState.index != null && /^(?:わからない|わかりません|分からない)$/.test(value)) return '';
	if (
		chatState?.topic &&
		!['bye', 'night'].includes(chatState.topic) &&
		/^(?:(?:よく)?(?:分からない|わからない|わかりません|わかんない)|(?:え+っ?)?(?:それ)?(?:は|って)?どういう(?:こと|意味))$/.test(loose)
	) return '';
	if (helpPatterns.some((pattern) => pattern.test(loose)) && !noteFromSuffix(raw)) return 'help';
	if (/^(?:違う|ちがう|違います|それは?違う|そうじゃない|間違ってる|間違い|ちがいます|違った|想定と違う)$/.test(value)) return 'wrong';
	if (
		/^(?:一旦|いったん|やっぱり|もう|全部|処理を|応答を|ここで)?(?:やめて|やめる|止めて|とめて|やめ|ストップ|すとっぷ|中断|中止|停止|キャンセル|取り消し|取り消して|stop|cancel)(?:して|ください|ほしい|下さい|くれ|ほしいです|してほしい|してください)?$/.test(
			value,
		)
	) return 'stop';
	return '';
}

// 引用内の語や単独の「さっきのを取り消して」は停止の指示に含めない。
// 依頼を分割して順に処理すると、末尾の撤回に気づく前に書き込んでしまう。
function cancelsBatch(raw) {
	if (!/やっぱ|やめ|止め|とめて|ストップ|すとっぷ|中断|中止|停止|キャンセル|消|なしに|なかったこと|違|ちが|そうじゃ|stop|cancel/i.test(raw)) return false;
	const { plain, balanced } = commandText(raw);
	if (!balanced || recentCancellation(raw) || noteFromSuffix(raw)) return false;
	const parts = plain.split(/[、,。;!\n]+|(?:してから|そして|続いて|それから)|(?=やっぱ)/u).map(s => s.trim()).filter(Boolean);
	return parts.length > 1 && parts.some((part, index) => {
		const word = interruptWord(part);
		return word === 'stop' || word === 'wrong' || (index > 0 && !!recentCancellation(part)) ||
			/^やっぱり?(?:追加|作成|登録|変更|実行|完了|削除)?(?:しないで|入れないで|作らないで|やめて|キャンセル)/.test(part);
	});
}

// 引用を除いた指示部分だけを調べる。「登録したい」と「登録したよ」を区別し、
// 「登録したタスクを見せて」などの後続の依頼や、食事・学習の記録文は残す。
function plannerStatement(plain, context) {
	const text = plain.replace(/\s+/gu, '').replace(/[.!?。…]+$/gu, '');
	if (!/タスク|todo|やること|予定|スケジュール|カレンダー|イベント|今日|明日|明後日|\d時/i.test(text) &&
		!['task', 'event', 'subtask', 'folder'].includes(context?.kind)) return false;
	if (/(?:し|入れ|いれ|作ら|つくら|変え|消さ|移さ|終わらせ|登録せ|追加せ|作成せ|削除せ)(?:ない|なくて|ずに|ません|ないで)|(?:し|入れ|いれ|作り|変え)たく(?:は)?(?:ない|ありません)|(?:して|入れて|作って)ほしく(?:ない|ありません)/u.test(text)) return true;
	if (/(?:わけ|訳|つもり|気|必要)(?:で?は|じゃ|が)?(?:ない|ありません)|(?:完了|達成|登録|作成|追加|変更|削除)して(?:い|は|いは)?(?:ない|ません|なかった)|終わって(?:い|は|いは)?(?:ない|ません|なかった)/u.test(text)) return true;
	return /(?:(?:登録|追加|作成|変更|編集|移動|削除|修正|完了)(?:した|しました|してある|済み)|入れた|いれた|入れました|作った|作りました|未完了)(?:んだ|んです|です|だ|だよ|よ|よね|ね|けど|のに)?$/u.test(text);
}

function commandIntent(raw, context, now) {
	const { words: parts, plain, spans, balanced } = commandText(raw);
	const s = plain.trim();
	const first = parts[0] || '',
		second = parts[1] || '';
	const denied = { kind: 'unsupported' };
	if (!balanced) return denied;
	const literal = noteFromSuffix(raw);
	if (literal) return literal;
	const recent = recentCancellation(raw);
	if (recent) {
		if (recent === 'event' && context?.kind === 'event' && context.committed && context.verb !== 'delete') {
			return { kind: 'event', verb: 'delete', targetId: context.id, recent };
		}
		return { kind: 'cancelRecent', recent };
	}
	if (plannerStatement(s, context)) return { ...denied, declined: true };
	const mutation = /変更|編集|修正|削除|消して|消去|作成|完了|復元|取り消|追加|登録|クローズ|申請|移動|名前を変|直して|リネーム|キャンセル|中止/;
	if (
		mutation.test(s) &&
		(/以外|除いて|除く|どちら|どっち|どれか|いずれか|片方|または|あるいは|ほかの|他のもの|似た|似てい|含むもの/.test(s) ||
			spans.some((part, i) => i && /^\s*(?:か|や|か、|かまたは|とか|もしくは|\/)\s*$/.test(raw.slice(spans[i - 1].end, part.start))) ||
			(parts.length > 1 && /削除|消して|消去|完了|クローズ|復元/.test(s) && !/しおり|読書メモ|内容メモ/.test(s)))
	) return { ...denied, ambiguous: true };
	if (
		/取り?消さない|キャンセルしない|消さない|削除しない|取り?消す(?:方法|には|なら|とき)|しない(?:で|よう|こと|$)|したくない|やめたい|しなくて|追加せず|削除せず|してほしくない|作れる|消せる|作りますか|しないと|しないこと|やめて|パスワード|退会|無断で|承認を飛ば|実行しない|作らない|消さないで|せずに|削除禁止/.test(
			s,
		)
	) return denied;
	if (/設定|settings?/i.test(s) && !/削除|消して/.test(s)) return null;
	if (
		/(?:食べた|食べました|たべた|食事|食べられた)(?:か|もの|物|の|[?？])/.test(s) &&
		/見せて|照会|確認|教えて|履歴|[?？]/.test(s) &&
		!/投稿|ノート|タスク|イシュー/.test(s)
	) {
		const range = dateRange;
		const { from, to, invalid } = range(s, now);
		const slot = /朝/.test(s) ? '朝' : /昼|ランチ/.test(s) ? '昼' : /夕|夜|晩/.test(s) ? '夜' : /間食|おやつ/.test(s) ? '間食' : '';
		return { kind: 'meal', verb: 'list', list: true, slot, match: first, from, to, invalidDate: invalid };
	}
	const library = libraryIntent;
	const meal = mealStatement;
	const statement = meal(raw, now);
	if (statement) return statement;
	const special = library(raw, now);
	if (special) return special;
	if (/気分|きもち|気持ち|ムード/.test(s) && !/投稿|ノート/.test(s)) return { kind: 'mood', list: /一覧|確認|見せ|照会|教えて|履歴|振り返り/.test(s) };
	if (/ご飯|ごはん|食事|朝食|昼食|夕食|昼飯|夕飯|晩飯|朝飯|間食|夜食|おやつ/.test(s) && !/投稿|ノート|タスク|予定|イシュー/.test(s)) {
		const range = dateRange;
		const { from, to, invalid } = range(s, now);
		const slot = /間食|おやつ/.test(s) ? '間食' : /朝/.test(s) ? '朝' : /昼/.test(s) ? '昼' : /夕|夜|晩/.test(s) ? '夜' : '';
		const level = /食べられな|抜いた|食べなか/.test(s) ? '食べられなかった' : /少し|ちょっと/.test(s) ? '少しだけ' : '食べられた';
		const list = /一覧|照会|教えて|見せ|振り返|確認|履歴|検索|何を食べ|どのくらい/.test(s);
		const verb = list ? 'list' : /削除|消して/.test(s) ? 'delete' : /変更|修正|編集/.test(s) ? 'edit' : 'create';
		if (verb === 'delete' && /すべて|全部|全件/.test(s)) return denied;
		const value = { kind: 'meal', verb, list, from, to, invalidDate: invalid, slot };
		if (verb === 'create' || /食べ|抜いた|少し|ちょっと/.test(s)) value.level = level;
		if (verb === 'create') {
			value.date = from || eventDraft('今日', '', now).date;
			value.title =
				first || s.match(/(?:朝食|昼食|夕食|夕飯|朝飯|昼飯|晩飯|ご飯|ごはん|間食|おやつ)(?:に|は|で)\s*(.+?)(?:を|と)?(?:食べ|記録)/)?.[1] || '';
			if (from && to && from !== to) value.invalidDate = true;
		} else if (!list) {
			const replacement = verb === 'edit' && !second && /[」』”"]\s*(?:に|へ)(?:修正|編集|変更|変え)/.test(raw);
			value.match = replacement ? '' : first;
			value.title = replacement ? first : second;
		}
		return value;
	}
	const following =
		/さっき|直前|いまの|今の|その|それ|これを|先ほど|最後に(?:追加|作成|登録|作った|記録)|この(?:予定|タスク|本|イシュー|記録|ノート|投稿|ポスト)/u.test(
			s,
		);
	const create = /作成|登録|追加|作って|入れて|記録して|投稿して|つくって|書いて|作りたい|つくりたい|やることに|タスクにして|メモして/.test(s);
	const correcting = /変更|名前を変|訂正|訂正して|名前は|タイトルは|修正|編集|更新|直して|に変え|ずら|移動|延期|やっぱり|リネーム/.test(s);
	const undoDelete = /削除.*(?:間違|誤|戻|復元|取り消)|(?:誤|間違).*?(?:消し|削除)|復元|元に戻して/.test(s);
	const remove = /削除|消して|消去|取り?消(?:して|し$)|中止|キャンセル|(?:間違|誤).*?(?:作成|作っ|追加)/.test(s);
	if (remove && /全部|まとめて|すべて|全て|全件|一括/.test(s)) return denied;
	const list = /一覧|確認|見せ|探し|見る|表示|調べ|教えて|検索|ある[?？]|似た|重複/.test(s) && !create && !remove && !correcting;
	const reopen = /未完了|未達成|完了を取り消|やり直し|再開|開き直|再オープン|オープンに戻/.test(s);
	const done = !reopen && /完了|済みに|終わっ|終えた|達成|チェックを入れ|クローズ|閉じて|読了|読み終/.test(s);
	let kind = '';
	if (/リノート|renote|\bRN\b/i.test(s)) kind = 'note';
	else if (/タスク|todo|やること|To Do/i.test(s)) kind = 'task';
	else if (/イシュー|issue/i.test(s)) kind = 'issue';
	else if (/絵文字.*(?:申請|リクエスト)/.test(s) && (remove || list)) kind = 'request';
	else if (/学習目標|読書目標|目標|ゴール/.test(s)) kind = 'goal';
	else if (/(?:教科|科目)(?:名)?を|(?:教科|科目)の(?:一覧|名前)|^教科|^科目/.test(s) && !/学習記録|勉強記録/.test(s)) kind = 'subject';
	else if (
		/(?:^|の)本\s*(?:を|の|に|$)|本棚|書籍|本を|本(?:の|\s)+(?:追加|削除|作成|登録|編集|著者|名前|タイトル|変更)|読了|読み終|ページ(?:まで|目|進)|蔵書|積読|読みたい本|読んでいる本|読書中の本|本の(?:名前|タイトル)/.test(
			s,
		)
	) kind = 'book';
	else if (
		/学習|勉強|読書記録|読書ログ|hatady|分(?:間)?読ん|(?:英語|数学|理科|社会|日本語|プログラミング|国語|歴史|読書)(?:を)?\s*\d+(?:分|時間)/i.test(
			s,
		) &&
		!/ノート|投稿|絵文字/.test(s)
	) kind = 'log';
	else if (/予定|スケジュール|カレンダー|イベント/.test(s)) kind = 'event';
	else if (/投稿|ノート|ポスト/.test(s) || (first && /つぶやいて/.test(s))) kind = 'note';
	else if (following || (correcting && context?.committed) || /間違|誤って/.test(s)) kind = context?.kind || '';
	if (
		!kind &&
		/記録|ログ/.test(s) &&
		!/ノート|投稿|検索|外部|ログイン|チャット/.test(s) &&
		/追加|作成|編集|修正|削除|変更|見せて|確認|教えて|一覧|ある[?？]/.test(s)
	) return { kind: 'chooseRecord', input: raw };
	if (
		!kind &&
		!/ノート|投稿|メッセージ|検索|探し|調べ/.test(s) &&
		/(今日|明日|明後日|今週|来週|曜|\d{1,2}[月/.-]\d{1,2})/.test(s) &&
		/入れて|入れといて|いれて|スケジュールして|(?:時|時半|:\d+)に.+(?:会議|面談|打ち合わせ|ミーティング|診察|読書会)$/.test(s)
	) {
		return eventDraft(s.replace(/入れといて|いれて|スケジュールして/, '入れて'), first, now);
	}
	if (
		following &&
		context?.committed &&
		context.kind === kind &&
		(!first || (correcting && !second && !/(?:タスク|予定|記録|本)\s*[「『"“]/.test(raw))) &&
		['meal', 'media', 'session', 'memo', 'bookmark', 'log', 'book', 'subject', 'task', 'event', 'goal'].includes(kind)
	) {
		if (remove || undoDelete) return { kind, verb: undoDelete ? 'restore' : 'delete', targetId: context.id };
		if (correcting) {
			const d = { kind, verb: 'edit', targetId: context.id };
			const fresh = eventDraft(s, '', now);
			if (fresh.date) d.date = fresh.date;
			if (fresh.time) d.time = fresh.time;
			if (first) d.title = first;
			if (/分|時間/.test(s) && ['log', 'session'].includes(kind)) d.minutes = Number(s.match(/(\d+)時間/)?.[1] || 0) * 60 + Number(s.match(/(\d+)分/)?.[1] || 0);
			if (kind === 'media' && /\d+点/.test(s)) d.rating = Number(s.match(/(\d+)点/)[1]);
			return d;
		}
	}
	if (!['event', 'task', 'issue', 'note', 'request', 'book', 'log', 'goal', 'subject'].includes(kind)) return null;
	if (
		kind === 'note' &&
		list &&
		!/設定|リノート|タイムライン|検索範囲|@[a-z0-9_]|さんの|サーバー/i.test(s) &&
		(/自分の|私の|自分が|私が|自分で/.test(s) || /確認/.test(s) || following)
	) {
		const range = dateRange;
		const { from, to, invalid } = range(s, now);
		const targetId = following && !first && context?.kind === 'note' && (context.committed ? context.id : context.targetId);
		return { kind, verb: 'list', list: true, match: first, by: '@me', from, to, invalidDate: invalid, ...(targetId ? { targetId } : {}) };
	}
	if (kind === 'note' && !/リノート|renote|\bRN\b/i.test(s) && (list || /検索|探す|探して|タイムライン/.test(s))) return null;
	if (
		kind === 'note' &&
		!create &&
		!correcting &&
		!remove &&
		!/リノート|renote|\bRN\b|投稿する|投稿したい|つぶやいて|ノートして|投稿お願い/i.test(s)
	) return null;
	if (
		(kind === 'event' || kind === 'issue') &&
		!correcting &&
		!remove &&
		!done &&
		!reopen &&
		!/コメント|追記/.test(s) &&
		(!/優先度/.test(s) || create)
	) {
		if (!list || (!first && !/似た|重複/.test(s))) return null;
	}
	// 提案そのものの修正には、もとの下書きを引き続き使う。
	if (
		correcting &&
		!context?.committed &&
		context?.kind === kind &&
		!context.list &&
		(/^やっぱり|^タイトルは|^予定名は|^名前は/.test(s) || (!first && kind === 'event')) &&
		!following
	) return null;
	let verb = 'create';
	if (list) verb = 'list';
	else if (kind === 'note' && /リノート|renote|\bRN\b/i.test(s)) verb = 'renote';
	else if (undoDelete && kind !== 'issue' && kind !== 'note' && kind !== 'request') verb = 'restore';
	else if (reopen) verb = 'reopen';
	else if (remove) verb = 'delete';
	else if (kind === 'issue' && /コメント|追記/.test(s)) verb = 'comment';
	else if (kind === 'book' && /(?:お気に入り|おすすめ)(?:に|を|から)|(?:非公開|公開|フォロワー(?:限定)?|読書中|積読)にして/.test(s) &&
		(!create || /(?:お気に入り|おすすめ)に追加/.test(s))) verb = 'edit';
	else if (kind === 'book' && /ページ(?:まで|目|進)|読了|読み終/.test(s) && !create) verb = 'progress';
	else if (done && !create) verb = 'complete';
	else if (correcting || (kind === 'issue' && !create && /優先度/.test(s))) verb = 'edit';
	else if (!create && !first && !/投稿する|投稿したい|つぶやいて|ノートして|記録|分|時間|冊|読みたい/.test(s)) verb = 'list';
	if (kind === 'note' && verb === 'list') return null;
	if (['complete', 'reopen'].includes(verb) && !['task', 'goal', 'issue', 'book'].includes(kind)) return denied;
	if (kind === 'issue' && verb === 'edit' && /名前|タイトル|本文|説明/.test(s)) return denied;
	if (kind === 'request' && verb !== 'delete' && verb !== 'list') return denied;
	const time = eventDraft(s, '', now);
	const date = time.date;
	const actionOnly = /^(?:さっき|その|いまの|今の|この|先ほど|直前|それ|やっぱり|名前を|タイトルを|本文を|名前は|タイトルは)|間違|誤って/.test(
		s,
	);
	const stripped = stripPrompt(
		s
			.replace(
				/hatask|hatady|hatafeed|カレンダー|予定|スケジュール|タスク|やること|todo|学習記録|勉強記録|記録帳|教科名?|科目名?|目標|書籍|本棚|読書記録|読了|イシュー|ノート|リノート|投稿|ポスト|^\s*@[\w_]+/gi,
				' ',
			)
			.replace(
				/(?:未)?完了(?:に|した|して)?|終わった|済みにして|削除(?:して)?|消して|に変更(?:して)?|編集(?:して)?|修正(?:して)?|取消し|一覧|見せて|教えて|表示|検索|クローズ|開き直して|復元|してください|(?:今日|明日|明後日|昨日)(?:まで|に)?|(?:午前|午後)?\d+時(?:半|(?:\d+分)?)|\d+:\d+|期限|優先度[高中低]|(?:フォロワー|ホーム|サーバー内|ローカル)(?:限定|のみ)?|公開(?:で)?|指名|^[ \u3000]+|して$|する$/g,
				' ',
			),
	).trim();
	const inherited =
		actionOnly &&
		context?.kind === kind &&
		context.committed &&
		(!first || (!second && verb === 'edit' && !/(?:を|の)(?:変更|編集|削除|修正|完了|復元)/.test(raw)));
	const oneValueChange = verb === 'edit' && !!first && !second && /名前を|タイトルを|本文を|に変更|に直して/.test(s) && !date && !time.time;
	const d = { kind, verb };
	if (verb === 'create') d.title = first || stripped;
	else {
		d.targetId = inherited ? context.id : undefined;
		d.match = (oneValueChange && inherited ? '' : first) || (!inherited && !actionOnly && stripped.length > 1 ? stripped : '');
		if (verb === 'edit' && kind !== 'issue') d.title =
				second ||
				((inherited || (oneValueChange && /名前を|タイトルを|本文を/.test(s) && /(?:名前|タイトル|本文)(?:を|は)\s*[「『"“]/.test(raw))) && first
					? first
					: '');
		if (oneValueChange && d.title === first) d.match = '';
		if (kind === 'issue' && verb === 'comment') {
			d.comment = second || (!first ? '' : inherited ? first : '');
			if (inherited && !second) d.match = '';
		}
	}
	if (verb === 'list') {
		d.list = true;
		d.match = first;
		d.similar = /似た|重複/.test(s);
		if (kind === 'task' && /未完了|未達成|残って|まだ終わ/.test(s)) d.onlyDone = false;
		else if (kind === 'task' && /完了|終了|済み/.test(s)) d.onlyDone = true;
	}
	if (['event', 'task', 'log', 'goal'].includes(kind)) {
		if (date) d.date = date;
		if (time.time) d.time = time.time;
		if (!time.time && /\d{1,2}(?:時(?!間)|:\d{1,2})/.test(s)) d.invalidTime = true;
		if (!date && /\d{1,2}[月/.-]\d{1,2}/.test(s)) d.invalidDate = true;
	}
	if (kind === 'task' || kind === 'issue') {
		const priority = s.match(/(?:優先度(?:を|は)?\s*|優先度[:=])([高中低])|([高中低])優先度/);
		if (priority) d.priority = priority[1] || priority[2];
	}
	if (kind === 'note') {
		if (verb !== 'create') {
			const dates = dateRange(s, now);
			if (dates.from) d.from = dates.from;
			if (dates.to) d.to = dates.to;
			if (dates.invalid) d.invalidDate = true;
		}
		if (verb === 'delete' && /(?:削除|消去)して(?:から)?(?:再)?編集|編集して(?:から)?削除|消して(?:再)?編集/.test(s)) d.redraft = true;
		if (following && context?.kind === 'note' && !second && (!first || verb === 'edit') && verb !== 'create') {
			const id = context.committed ? context.id : context.list && context.targetId;
			if (id) {
				d.targetId = id;
				d.match = '';
				if (verb === 'edit' && first) d.title = first;
			}
		}
		d.host = s.match(/@[a-z0-9_]+@([a-z0-9_.-]+)/i)?.[1];
		d.by = s.match(/@([a-z0-9_]+)/i)?.[1] || s.match(/([ぁ-んァ-ン一-龠]{1,16})さんの/)?.[1];
		if (/自分の|私の/.test(s)) d.by = '@me';
		if (verb === 'renote' && !first) d.match = '';
		if (verb === 'create' || verb === 'renote') {
			d.visibility = privateAudience(s) ? 'private' : /指名|ダイレクト|宛て/.test(s)
				? 'specified'
				: /フォロワー|フォロワ/.test(s)
					? 'followers'
					: /ホーム/.test(s)
						? 'home'
						: /公開|パブリック/.test(s)
							? 'public'
							: undefined;
			d.localOnly = /連合なし|連合しない|ローカル(?:のみ|限定)|サーバー内/.test(s);
			if (d.visibility === 'specified') d.recipient = d.by;
			if (verb === 'create' && !first) d.title = raw.match(/(?:本文|投稿|ノート)[:：]\s*(.+)/)?.[1] || stripped;
		}
		if (verb === 'edit' && privateAudience(s)) d.visibility = 'private';
		if (verb === 'edit' && /公開範囲|公開に|フォロワー限定に/.test(s)) return denied;
	}
	if (kind === 'log' || kind === 'goal') {
		const duration = s.replace(/(?:午前|午後)?\d+時(?!間)(?:半|\d+分?)?/g, ' ');
		const hours = Number(duration.match(/(\d+)時間/)?.[1] || 0),
			mins = Number(duration.match(/(\d+)分/)?.[1] || 0);
		if (hours || mins || /\d+分/.test(duration)) d.minutes = hours * 60 + mins + (/時間半/.test(duration) ? 30 : 0);
		if (verb === 'create' && kind === 'log') {
			const subject =
				s.match(/(?:教科|科目)[:=]\s*([^\s]+)/)?.[1] ||
				s.match(/(英語|数学|国語|理科|社会|歴史|科学|物理|読書|地理|プログラミング|日本語|情報|生物|化学)/)?.[1];
			d.subject = subject || (/^(?:英語|数学|国語|理科|社会|歴史|科学|物理|読書|地理|プログラミング|日本語|情報|生物|化学)$/.test(first) ? first : '');
			d.title = first || subject || '';
		}
		if (kind === 'log') {
			if (/非公開|自分のみ/.test(s)) d.visibility = 'private';
			else if (/フォロワー/.test(s)) d.visibility = 'followers';
			else if (/公開/.test(s)) d.visibility = 'public';
		}
		if (kind === 'goal') {
			if (/長期/.test(s)) d.term = '長期';
			const unit = /冊|回/.exec(s);
			if (unit) {
				d.unit = unit[0];
				d.amount = Number(s.match(/(\d+)(?:冊|回)/)?.[1] || 0);
			}
			if (d.minutes) {
				d.unit = '分';
				d.amount = d.minutes;
			}
		}
	}
	if (kind === 'book') {
		const total = s.match(/(?:全\s*)?(\d+)\s*(?:ページ|頁)/);
		if (total) d[/まで|目|進ん|読ん/.test(s) ? 'page' : 'total'] = Number(total[1]);
		if (/読了|読み終/.test(s)) d.status = '読了';
		else if (/積読/.test(s)) d.status = '積読';
		else if (/読みたい/.test(s)) d.status = '読みたい';
		if (verb === 'create' && second) d.author = second;
	}
	return d;
}

function similarity(a, b) {
	const norm = (s) =>
		String(s || '')
			.normalize('NFKC')
			.toLowerCase()
			.replace(/時間がかかる|重たい|遅くなる|動作が重い|遅い|重い/gu, '遅延')
			.replace(/出来ない|エラーになる|失敗する/gu, 'できない')
			.replace(/[をはがのに\s\p{P}\p{S}]/gu, '');
	const x = norm(a),
		y = norm(b);
	if (!x || !y) return 0;
	if (x === y) return 1;
	if (Math.min(x.length, y.length) < 2) return 0;
	if (x.includes(y) || y.includes(x)) return 0.85;
	const pairs = (s) => new Set([...s].slice(1).map((c, i) => s[i] + c));
	const left = pairs(x),
		right = pairs(y);
	return (2 * [...left].filter((t) => right.has(t)).length) / (left.size + right.size);
}

export { commandIntent, similarity, interruptWord, noteFromSuffix, recentCancellation, cancelsBatch };
