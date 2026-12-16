/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import type { Intent } from './types.js';

export function roadmapIntent(raw: string): Intent | undefined {
	const { plain, balanced, words, spans, text } = readInstruction(raw);
	const s = plain.toLowerCase().replace(/[\s。!、]/g, '');
	if (!balanced || !/ロードマップ|roadmap/.test(s) || /タイムライン|投稿|ノート|メッセージ|dm|トレンド|グローバル|@|絵文字|開いて|開きたい|開く|ひらいて|起動|呼び出し|立ち上げ|移動して/.test(s)) return;
	const hasProject = /プロジェクト/.test(s) && words.length > 0 && /プロジェクト(?:名)?(?:は|の)?$/.test(text.slice(0, spans[0].start).trim());
	const project = hasProject ? words[0] : undefined;
	const query = words[hasProject ? 1 : 0];
	const create = /作成|追加|登録|載せて|のせて/.test(s);
	if (words.length > (hasProject ? 2 : 1) || /変更|消し|削除|更新して|じゃなく|要らない|不要|しない|ないで|せず|たら|やめ|予定に追加|カレンダー|タスク/.test(s) ||
		create && (!/予定|改善案|計画/.test(s) || /[?]|できる|確認|検索/.test(s))) return { kind: 'unsupported' };
	const status = /次の?アップデート|次回|次の更新/.test(s) ? 'next' : /対応中|進行中|進捗/.test(s) ? 'active' :
		/今後|計画中|対応予定/.test(s) ? 'planned' : /完了|済み|解決/.test(s) ? 'done' : undefined;
	return { kind: 'contentList', app: 'roadmap', list: !create, action: create ? 'new' : undefined, verb: create ? 'create' : 'list',
		project, status, title: create ? query : undefined, query: create ? undefined : query, countOnly: /件数|何件|いくつ|集計|内訳/.test(s) };
}

function status(s: string) {
	if (/未解決|未完了|対応が必要/.test(s)) return 'active';
	if (/受付終了|クローズ|閉じた/.test(s) && !/含め|含む|も入れ/.test(s)) return 'closed';
	if (/解決済|解決した|対応済/.test(s)) return 'resolved';
	if (/次回修正確定/.test(s)) return 'nextFixConfirmed';
	if (/次回修正予定/.test(s)) return 'nextFixPlanned';
	if (/監視中/.test(s)) return 'monitoring';
	if (/対応中|進行中|作業中/.test(s)) return 'inProgress';
	if (/対応予定/.test(s)) return 'planned';
	if (/見送り/.test(s)) return 'wontfix';
	if (/用途不明/.test(s)) return 'unknown';
	if (/受付中|オープン/.test(s)) return 'open';
	return 'all';
}

function category(s: string) {
	if (/不具合|バグ/.test(s)) return 'bug';
	if (/新機能|機能要望|機能の提案/.test(s)) return 'featureRequest';
	if (/改善/.test(s)) return 'improvement';
	if (/採用要望|採用依頼/.test(s)) return 'adoptionRequest';
	if (/ベータ機能/.test(s)) return 'betaFeature';
	if (/その他/.test(s)) return 'other';
	return;
}

// 条件・並び順の語と紛れないよう、引用符がないときは検索語の区切りが明らかな部分だけ使う。
function keyword(plain: string) {
	const subject = plain.trim().replace(/^(?:hatafeed|ハタフィード|はたふぃーど)(?:で|の|から)?\s*/i, '');
	const value = subject.match(/キーワード\s*(?:は|:|=)?\s*(.+?)(?:で|を)(?:探し|検索|含む)/)?.[1] ??
		subject.match(/(?:イシュー|issue|課題)(?:から|で|の中から)\s*(.+?)(?:を|で)(?:検索|探し)/i)?.[1] ??
		subject.match(/^(.+?)を含(?:む|んだ)(?=.*(?:イシュー|issue|課題))/i)?.[1];
	return value?.trim() || undefined;
}

export function feedbackQueryIntent(raw: string): Intent | undefined {
	const { plain, words, balanced, text, spans } = readInstruction(raw);
	const s = plain.replace(/[\s。！!、]/g, '');
	if (!balanced || /#\d|通知|投稿|ノート|タイムライン|@|返信|新規作成|作成して|追加して|編集して|削除して|申請して|取り下げて|取り消して|変更して|似て|類似/.test(s)) return;
	if (/絵文字|emoji/i.test(s)) {
		if (!/申請|リクエスト/.test(s)) return;
		const field = /何(?:個|回|件).*?(?:でき|出来|可能)|あと何|あといくつ|申請枠|残り|残って|リセット|復活|上限/.test(s) ? 'quota' :
			/カテゴリ/.test(s) && /一覧|見せ|みせ|何が|教え|表示|使える/.test(s) ? 'categories' :
			/(?:変更|画像更新|取り下げ)(?:の)?申請/.test(s) && /履歴|一覧|状況|状態|どうな|確認|見せ|みせ/.test(s) ? 'changes' : undefined;
		if (field) return { kind: 'request', verb: 'list', list: true, field, match: words[0] };
		return;
	}
	const feed = /hatafeed|はたふぃーど|ハタフィード/i.test(s);
	const scope = /イシュー|issue|課題/i.test(s);
	if (!(scope || feed && category(s))) return;
	const count = /件数|統計|集計|何件|内訳|いくつ/.test(s);
	if (!count && !/一覧|見せ|みせ|表示|検索|探し|教え|多い順|古い順|新しい順|順に|並べ|確認|ある[?？]/.test(s)) return;
	if (/コメント|賛同/.test(s) && !/(?:コメント|賛同)(?:が|の|数の?|の数が|の数の)?(?:多い)?順|コメントを含|コメントから/.test(s)) return;
	const projectIndex = spans.findIndex((span: { start: number; end: number }) => /プロジェクト(?:名)?\s*(?:は|が|の|:)?\s*$/.test(text.slice(0, span.start)) || /^\s*(?:の)?プロジェクト/.test(text.slice(span.end)));
	const project = projectIndex === -1 ? undefined : words[projectIndex];
	const terms = words.filter((_: string, i: number) => i !== projectIndex);
	if (terms.length > 1 || (/プロジェクト/.test(s) && !project)) return;
	const query = terms[0] || keyword(plain);
	if (count && feed && !query && !project && !category(s) && status(s) === 'all' && !/担当|回答/.test(s)) return;
	const how = /賛同/.test(s) ? 'agreements' : /コメント.*順/.test(s) ? 'comments' : /古い|古く/.test(s) ? 'old' : /更新|最近動/.test(s) ? 'updated' : 'new';
	const limit = s.match(/(\d+)件/);
	const page = s.match(/(\d+)ページ目/);
	return {
		kind: 'issueQuery', verb: 'list', list: true, countOnly: count, project, query, category: category(s), how, status: status(s),
		page: page ? Number(page[1]) : 1, limit: limit ? Number(limit[1]) : 20, by: /自分|私の|私が|自分が|僕の|僕が/.test(s) ? 'me' : undefined,
		all: /受付終了|閉じた|クローズ|すべて|全て/.test(s), field: /担当(?:者)?(?:が|は|の)?(?:未定|未設定|いない|なし|決まっていない)/.test(s) ? 'unassigned' : undefined,
		option: /回答あり|回答済|回答がある|回答のある|回答した/.test(s) ? 'answered' : undefined,
	};
}
