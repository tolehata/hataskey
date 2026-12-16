/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import type { Intent } from './types.js';

const colors = [
	['rose', /ローズ|ピンク|赤|桃色/], ['amber', /アンバー|黄色|オレンジ|橙/],
	['green', /グリーン|緑|みどり/], ['blue', /ブルー|青|あお/],
	['violet', /バイオレット|パープル|紫/], ['slate', /スレート|グレー|灰色/],
] as const;

export function favoriteFolderIntent(raw: string): Intent | undefined {
	const { plain, words, text, spans, balanced } = readInstruction(raw);
	const s = plain.replace(/[\s、。！!]/g, '');
	if (!/お気に入り|お気にいり/.test(s) || !/フォルダー?/.test(s)) return;
	if (!balanced || words.length > 2 || /解除|投稿|ノート|ドライブ|タスク|タイムライン|映画|本棚|作品|@|まとめて|すべて|全部|全て|一括|両方|しない|ないで|しなくて|したくない|するつもりはない|やめたい|やめ|せず|不要|以外|手順|方法/.test(s)) return { kind: 'unsupported' };
	const base = { kind: 'favoriteFolder' };
	const color = colors.find(([, pattern]) => pattern.test(s))?.[0];
	if (/一覧|見せ|みせ|表示|確認|ある[?？]|いくつ|何件|何個|教え|どんな/.test(s) || /フォルダー?[?？]?$/.test(s) && !words.length) {
		return { ...base, verb: 'list', list: true, query: words[0] };
	}
	if (/[?？]|してもいい|したら|すると|できる|しようか/.test(s)) return { kind: 'unsupported' };
	if (/削除|消して|消す/.test(s)) return words.length === 1 ? { ...base, verb: 'delete', match: words[0] } : { kind: 'unsupported' };
	const chooseColor = !color && /色(?:は|を|に|で)|カラー/.test(s);
	if (/作成|作って|つくって|新規|追加/.test(s)) {
		const child = /子フォルダ|サブフォルダ|中に|の下に/.test(s);
		if (words.length > 1 && !child) return { kind: 'unsupported' };
		const parentFirst = child && (words.length === 2 ||
			words.length === 1 && /^\s*(?:の中に|の下に|の子|のサブ|に(?:.*?)(?:子|サブ)フォルダ)/.test(text.slice(spans[0].end)));
		return { ...base, verb: 'create', title: words[parentFirst ? 1 : 0],
			parentTitle: parentFirst ? words[0] : undefined, field: child ? 'parent' : undefined, color, awaiting: chooseColor };
	}
	const position = s.match(/(\d+)番目/)?.[1];
	const order = /先頭|一番上|トップ/.test(s) ? 0 : /末尾|最後|一番下/.test(s) ? -1 : position ? Number(position) - 1 : undefined;
	const root = /最上位|ルート|取り出/.test(s);
	const moving = order == null && (root || /移動|移し|に入れて/.test(s));
	const rename = !moving && /名前|改名|リネーム|名称/.test(s);
	if (!words.length || position === '0' || (order != null && words.length > 1)) return { kind: 'unsupported' };
	if (!/変え|変更|改名|して|にする|リネーム|移動|移し|取り出|に入れて/.test(s)) return { kind: 'unsupported' };
	return { ...base, verb: 'edit', match: words[0], color, position: order, awaiting: chooseColor,
		title: moving ? undefined : words[1], parentTitle: moving ? words[1] : undefined,
		field: root ? 'root' : moving ? 'parent' : rename && !words[1] ? 'rename' : undefined };
}
