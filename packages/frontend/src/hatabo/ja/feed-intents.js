/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './intents.js';

// イシューとコメントを区別する。コメントの操作を本体の削除や新規作成にすり替えない。
function commentIntent(s, words, number) {
	const [match, ...rest] = number ? [undefined, ...words] : words;
	const [target, content] = rest;
	const item = { kind: 'issue', number, match, by: /自分の|自分が|私の/.test(s) ? '@me' : undefined };
	const remove = /解除|外す|外し|取り消|取消|削除|消して|消す/.test(s);
	const read = /一覧|見せ|みせ|教えて|確認|表示|見たい|読んで|調べ/.test(s);
	if (/修正|編集|書き直|書き換|内容を変更/.test(s)) return { ...item, verb: 'immutable' };
	if (read) return { ...item, verb: 'comments', reference: target };
	if (/リアクション|リアクト/.test(s)) {
		const emoji = /^(?::[\w+-]+:|\p{Extended_Pictographic}\S*)$/u;
		const onlyReaction = !content && target && emoji.test(target) && !remove;
		const unquoted = s.match(/(?:^|\s|に|を)(:[\w+-]+:|\p{Extended_Pictographic}[^\sをでに]*)/u)?.[1];
		return { ...item, verb: 'reactComment', reference: onlyReaction ? undefined : target, input: onlyReaction ? target : content || unquoted, on: !remove };
	}
	if (/マーク|重要|質問扱い/.test(s)) {
		const type = remove && /マーク|重要を|質問を/.test(s) ? 'none' : /重要/.test(s) ? 'important' : /質問|\?マーク/.test(s) ? 'question' : undefined;
		if (/削除|消して/.test(s) && !/マークを(?:削除|消して)/.test(s)) return { kind: 'unsupported' };
		return { ...item, verb: 'markComment', reference: target, type };
	}
	if (remove) return { ...item, verb: 'deleteComment', reference: target };
	if (/返信|返信して|返事/.test(s) && /コメント/.test(s)) return { ...item, verb: 'replyComment', reference: target, comment: content };
	return { ...item, verb: 'comment', comment: target };
}

// #123 は既存イシュー。新規起票の省略表現より先に照会を判定する。
export function feedIntent(raw, base) {
	const { plain: s, words, balanced } = readInstruction(raw);
	if (!/イシュー|issue|hatafeed|プロジェクト|不具合を報告/iu.test(s)) return;
	if (!balanced || /ないで|しない(?!に)|やめて|やめたい|しなくて|以外|まとめて|一括|全部削除|または|どちらか/.test(s)) return { kind: 'unsupported' };
	const issueNumber = s.match(/(?:#|(?:イシュー|issue)(?:番号)?\s*)([1-9]\d{0,8})/iu)?.[1];
	if (/コメント|返信|追記/.test(s) && (issueNumber || /イシュー|issue/iu.test(s))) {
		if (/複数|全部|すべて|全て/.test(s) && /削除|解除|消して|変更/.test(s)) return { kind: 'unsupported' };
		return commentIntent(s, words, issueNumber ? Number(issueNumber) : undefined);
	}
	const first = words[0];
	if (/プロジェクト/.test(s) && !/イシュー|issue|絵文字/i.test(s)) {
		const verb = /削除|消して/.test(s) ? 'delete' : /名前を変更|変更|編集|リネーム|修正/.test(s) ? 'edit' :
			/作成|作って|新規|追加/.test(s) ? 'create' : 'list';
		return {
			kind: 'project', verb, title: verb === 'create' ? first : words[1],
			match: verb === 'create' ? undefined : first, by: /自分|私の/.test(s) ? '@me' : undefined,
		};
	}
	if (!['issue', 'unknown', 'chooseSearch', 'unsupported'].includes(base.kind)) return;
	if (base.kind === 'unsupported') {
		if (/イシュー.*(?:名前|タイトル|本文|説明).*変更/.test(s)) return { kind: 'issue', verb: 'immutable', match: first };
		return;
	}
	const number = issueNumber;
	const project = s.includes('プロジェクト') && words.length > 1 ? first : undefined;
	const title = project ? words[1] : first;
	const value = { ...base, kind: 'issue', number: number ? Number(number) : undefined, project };
	const assigning = s.match(/ステータス|状態|対応状況|進捗/);
	const change = /変更|編集|にして|更新|にする|切り替え/.test(s);
	const lookup = /検索|探し|似た|類似|重複|一覧|ある[?？]|確認|みせ|見せ|見たい|教えて|状況|表示|詳細|調べ|開いて/.test(s);
	if (/自分の|自分が|私の|自分で/.test(s)) value.by = '@me';
	if (/賛同/.test(s) && !lookup) {
		value.verb = 'agree';
		value.on = !/解除|取り消|外し|やめ/.test(s);
	} else if (/ピン留め|ピン止め|固定/.test(s) && !lookup) {
		value.verb = 'edit';
		value.pinned = !/解除|取り消|外し/.test(s);
	} else if (change && assigning) {
		value.status = /対応中|作業中|進行中/.test(s) ? 'inProgress' : /解決済|解決に/.test(s) ? 'resolved'
			: /計画中|予定に/.test(s) ? 'planned' : /様子見|経過観察/.test(s) ? 'monitoring'
				: /未対応|オープン/.test(s) ? 'open' : /対応しない/.test(s) ? 'wontfix' : undefined;
		if (!value.status) return { kind: 'unsupported' };
		value.verb = 'edit';
	} else if (lookup || number && (!base.verb || base.verb === 'list')) {
		value.verb = /コメント|返信/.test(s) ? 'comments' : 'list';
		value.similar = /似た|類似|重複/.test(s);
		if (/クローズ|終了/.test(s)) value.status = 'closed';
		else if (/未解決|オープン/.test(s)) value.status = 'open';
	} else if (!base.verb && !number && (/報告|作成|作って|追加|登録|提起|立て|起票/.test(s) || base.kind === 'issue')) {
		value.verb = 'create';
		if (title) value.title = title;
		if (words[1] && /説明|内容|本文/.test(s)) value.description = words[project ? 2 : 1];
		if (!title && /^(?:不具合|改善|新機能の提案|その他|バグ|お願い)$/.test(value.title || '')) value.title = '';
	} else if (base.kind !== 'issue') return;
	if (value.verb !== 'create') {
		value.match = number ? '' : title || base.match;
		value.list = value.verb === 'list';
		delete value.title;
	}
	return value;
}
