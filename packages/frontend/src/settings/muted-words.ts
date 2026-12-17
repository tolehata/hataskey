/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** ワードのミュートの保存の形。配列は、すべてを含むノートに当たる語の組。文字列は、/ で囲んだ正規表現 */
export type MutedWords = (string | string[])[];

/** 1 つの要素を 1 行の字にする */
export function formatMutedWords(value: MutedWords): string[] {
	return value.map(word => Array.isArray(word) ? word.join(' ') : word);
}

/** 1 行の字を、以前の設定画面（mute-block.word-mute.vue）と同じ形にする */
export function parseMutedWord(line: string): { ok: true; word: string | string[] } | { ok: false; reason: string } {
	const text = line.trim();
	if (text === '') return { ok: false, reason: 'Empty' };
	const regexp = text.match(/^\/(.+)\/(.*)$/);
	if (regexp == null) return { ok: true, word: text.split(' ').filter(word => word !== '') };
	try {
		new RegExp(regexp[1], regexp[2]);
		return { ok: true, word: text };
	} catch (err) {
		return { ok: false, reason: (err as SyntaxError).message };
	}
}
