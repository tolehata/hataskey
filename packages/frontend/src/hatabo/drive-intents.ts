/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import type { Intent } from './types.js';

// ドライブの中身を参照しない。通常画面を開く明示的な依頼は共通の起動確認に渡す。
export function driveIntent(raw: string): Intent | undefined {
	const { plain, words, balanced, spans, text } = readInstruction(raw);
	const s = plain.toLowerCase().replace(/[\s。!、?]/gu, '');
	const content = /ファイル|フォルダ|写真|画像|動画|音声|中身|の中|データ|書き出|バックアップ|ダウンロード|エクスポート|\.\w+/u.test(s);
	const quoted = spans.some(({ value, end }) => {
		if (!/^(?:ドライブ|どらいぶ|drive)$/i.test(value)) return false;
		const tail = text.slice(end).trimStart();
		return /^(?:から|の中|内|で)/.test(tail) || (content && /^(?:の|に|へ)/.test(tail));
	});
	if (!quoted && !/ドライブ|どらいぶ|drive/.test(s)) return;
	// 「ドライブの設定ファイル」や「投稿用の画像」は、設定検索にも投稿検索にも回さない。
	if (content && (quoted || /(?:ドライブ|どらいぶ|drive)(?:の|内|から|に|で|へ|を含|上|中)/.test(s))) return { kind: 'unsupported', app: 'drive' };
	if (/hatasidestudio|ハタサイドスタジオ|サイドメニュー|左メニュー|設定|投稿|ノート|タイムライン/.test(s)) return;
	const drive = /^(?:私の|自分の|マイ)?(?:ドライブ|どらいぶ|drive)/;
	const rest = s.replace(drive, '');
	if (drive.test(s) && balanced && !words.length) {
		if (/^(?:の|は|って|を)?(?:空き容量|使用量|残り容量|容量|空き|あとどれ|あとどの|どのくらい|どれくらい|どれだけ|何[gm]b|残り|今どれ|今どの)/.test(rest) &&
			!/ファイル|画像|動画|フォルダ|写真|音声|一覧|中身|検索|探し|開い|開く|削除|しない|ないで|ずに|以上|以下/.test(rest)) {
			return { kind: 'driveUsage', list: true };
		}
		if (!rest || /^(?:の画面)?(?:を|に|へ)?(?:開いて|ひらいて|開く|開きたい|起動して|起動|移動して|行きたい|呼び出して)(?:ください|ほしい|くれる|くれますか|もらえますか|ね|よ)?$/.test(rest)) return;
	}
	if (/書き出|エクスポート|バックアップ|ダウンロード|ファイル|フォルダ|探し|検索|写真|画像|動画|音声|中身|の中|一覧|見せ|みせ|見たい|確認|何件|何個|表示|消して|削除|名前|作成|移動|開い|開く|容量|追加|\.\w+/.test(s)) return { kind: 'unsupported', app: 'drive' };
	return;
}
