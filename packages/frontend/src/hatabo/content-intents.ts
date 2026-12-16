/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import type { Intent } from './types.js';

export function analysisIntent(raw: string): Intent | undefined {
	const s = raw.normalize('NFKC').toLowerCase().replace(/[\s。!?、]/g, '');
	const m = s.match(/^(?:hatalyze|感情分析|ハタライズ|はたらいず)(?:の|で|って|は)?(.+)$/);
	if (!m || /(?:投稿|ノート|メッセージ|外部|他の人|他人|タイムライン|@|検索|開いて)/.test(m[1])) return;
	if (/削除|消去|消して|しない|ないで|しなくて|ずに|せず|たら/.test(m[1])) return { kind: 'unsupported' };
	if (/結果|履歴|直近|最新|前回|比較|比べ|くらべ|一覧|1つ前/.test(m[1]) && /^(?:保存済みの?)?(?:分析)?(?:結果|履歴|最新|直近|今回|前回|1つ前|一覧|まとめ|記録|の|と|を|や|比較|して|見せて|教えて|比べて|くらべて|確認|見たい|見せてほしい|ください)+$/.test(m[1])) {
		const field = /比較|比べ|くらべ/.test(m[1]) ? 'compare' : /履歴|一覧/.test(m[1]) ? 'history' : /前回|1つ前/.test(m[1]) ? 'previous' : 'latest';
		return { kind: 'analysis', field, list: true, verb: 'list' };
	}
	return;
}

export function crossSearchIntent(raw: string): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.trim();
	if (!balanced || words.length > 1 || /投稿|ノート|タイムライン|トレンド|グローバル|dm|チャット|メッセージ|通知|削除|作成|追加|やめ|しない|ないで|探さない|以外|せず|設定|ユーザー|@/i.test(s)) return;
	const scope = /全(?:ての)?アプリ|すべてのアプリ|全体から|アプリを?横断|横断検索|hatagoes|ハタゴーズ|どのアプリか忘れ/i;
	const action = /(?:を)?(?:横断検索|検索|探して|探したい|見つけて|調べて)(?:して|したい|をお願い)?(?:ください|ほしい|くれる|くれますか)?[?。!]*$/i;
	if (!scope.test(s) || !action.test(s) || /全体から/.test(s) && !/アプリ|hatagoes/i.test(s)) return;
	const field = /hatady|はたでぃ/i.test(s) ? 'hatady' : /hatafeed|ハタフィード/i.test(s) ? 'hatafeed' :
		/hatask(?!ey)|はたすく/i.test(s) ? 'hatask' : 'all';
	const unquoted = s.replace(action, '').replace(/^(?:hatagoes|ハタゴーズ|全(?:ての)?アプリ|すべてのアプリ)(?:で|から|の中から|を|内で)?/i, '')
		.replace(/(?:を)?(?:全(?:ての)?アプリ|すべてのアプリ|hatagoes|ハタゴーズ)(?:で|から)$/i, '').replace(/^アプリを?$/, '').trim();
	return { kind: 'contentList', app: 'across', field, list: true, verb: 'list', query: words[0] || unquoted };
}

const kinds: Array<[string, RegExp]> = [
	['channel', /チャンネル/], ['clip', /クリップ/], ['antenna', /アンテナ/],
	['list', /ユーザーリスト|リスト/], ['gallery', /ギャラリー/], ['play', /play|プレイ/], ['page', /ページ/],
];

export function contentIntent(raw: string): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.toLowerCase().replace(/[\s、。!?]/gu, '');
	if (!balanced || words.length > 1 || /[@/\\]|投稿|ノート|タイムライン|トレンド|グローバル|dm|メッセージ|チャット|削除|消して|しない|ないで|禁止|せず|やめ|以外|じゃなく|ではなく|キャンセル|[0-9]+ページ目/.test(s)) return;
	if (!words.length && /チャンネル/.test(s) && !/フォロー|お気に入り|いいね|自分|マイチャンネル|私の|作成|作った|追加|編集|新しい|新規|一覧|設定|削除|移動|通知|参加|解除|予定|タスク/.test(s)) {
		const term = plain.trim().replace(/(?:を)?(?:探して|探したい|検索して|検索|開いて|ひらいて|見せて)(?:ください|ほしい)?[!?。]*$/, '');
		const name = term.match(/^(.{1,100}?)(?:という|っていう|って|の)チャンネル$/)?.[1] ??
			term.match(/^チャンネル(?:で|から|名で|名に)(.{1,100}?)(?:を含む)?$/)?.[1];
		if (name && term !== plain.trim()) return { kind: 'contentList', app: 'channel', list: true, verb: 'list', field: 'search',
			query: name.trim(), on: /開いて|ひらいて/.test(s), action: 'view' };
	}
	const matches = kinds.filter(([, pattern]) => pattern.test(s));
	if (matches.length !== 1) return;
	const [app, pattern] = matches[0];
	const rest = s.replace(pattern, '');
	const liked = /いいねした|いいねしている|お気に入り/.test(rest);
	const owned = /自分|自分自身|私|わたし|作った|作成した|管理している|自作|マイ/.test(rest);
	const followed = /フォロー(?:している|してる|中)/.test(rest);
	const creation = /(?:作成|追加|作って|作る|作りたい|つくって|新しく作|新しい|新規)/.test(rest.replace('作成した', ''));
	const edit = /編集/.test(rest);
	const open = /(?:開いて|開く|開きたい|ひらいて|に移動して|に移動したい|起動して)(?:ください|ほしい|くれる)?$/.test(rest);
	const view = /一覧|表示|見せ|みせ|教えて|知りたい|確認|どれ|ある|見たい|探し|検索|いくつ|何件/.test(rest);
	// アプリそのものの起動や別アプリの「リスト」「プレイ時間」には干渉しない。
	if (!creation && !edit && !view && !(open && (words.length || owned || liked || followed))) return;
	if (open && !words.length && !owned && !liked && !followed) return;
	if (!words.length && !owned && !creation && !liked && !followed && (app === 'page' || app === 'play') && !/^一覧/.test(rest)) return;
	if (/お気に入り.*フォルダ|設定|リストに|クリップに|タスク|読書|映画|時間|記録|学習|ゲーム|買い物|予定|作品集|追加して.*削除/.test(s)) return;
	const leftover = rest
		.replace(/(?:自分自身|自分|私|わたし|作った|作成した|管理している|自作|マイ|フォロー(?:している|してる|中)|いいねした|いいねしている|お気に入り|新しい|新しく|新規|新着|最近|一覧|作品|編集画面|編集|作成|追加|表示|開いて|開く|開きたい|ひらいて|起動して|移動|作って|作る|作りたい|つくって|探して|探したい|検索|教えて|見せて|みせて|見たい|知りたい|確認|いくつ|何件|どれ|ある|して|したい|ください|ほしい|くれる|って|だけ|から|中|が|を|に|の|は|で)/g, '');
	if (leftover || !words.length && edit && !owned) return;
	if (creation && (liked || followed || edit) || liked && (edit || followed || owned)) return { kind: 'unsupported' };
	if (liked && !['clip', 'page', 'play', 'gallery', 'channel'].includes(app) || followed && app !== 'channel') return { kind: 'unsupported' };
	return {
		kind: 'contentList', app, list: true, verb: 'list', query: words[0],
		field: liked ? 'likes' : followed ? 'followed' : app === 'channel' && !owned && words.length ? 'search' : 'mine',
		action: creation ? 'new' : edit ? 'edit' : 'view', on: open, countOnly: /何件|いくつ/.test(s),
	};
}
