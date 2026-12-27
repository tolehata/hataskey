/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** アンテナに保存できる件数と長さ。backend の misc/antenna-limits.ts と同じ値（ずれると antenna-limits.test.ts が落ちる） */
export const ANTENNA_LIMITS = {
	users: 1000,
	userLength: 512,
	keywordGroups: 100,
	keywordsPerGroup: 16,
	keywordLength: 128,
} as const;

/** 上限を超えた所。line は入力欄の行番号（1 から） */
export type AntennaExcess =
	| { kind: 'lines'; count: number; max: number }
	| { kind: 'words' | 'length'; line: number; count: number; max: number };

const splitWords = (line: string) => line.trim().split(' ');
const notEmpty = (value: string) => value !== '';
// 長さは、サーバーの検査（JSON Schema の maxLength）と同じく文字（コードポイント）で数える
const lengthOf = (value: string) => Array.from(value).length;

/** 入力欄の字を、送る形にする。空の行と続いた空白も送る件数に入るので、上限に触れるときだけ取り除く */
export function parseAntennaKeywords(text: string): string[][] {
	const groups = text.trim().split('\n').map(splitWords);
	if (groups.length <= ANTENNA_LIMITS.keywordGroups && groups.every(words => words.length <= ANTENNA_LIMITS.keywordsPerGroup)) return groups;
	return groups.map(words => words.filter(notEmpty)).filter(words => words.length > 0);
}

export function parseAntennaUsers(text: string): string[] {
	const users = text.trim().split('\n').map(line => line.trim());
	return users.length <= ANTENNA_LIMITS.users ? users : users.filter(notEmpty);
}

function findExcess(text: string, maxLines: number, maxLength: number, maxWords?: number): AntennaExcess[] {
	const lines = text.split('\n')
		.map((line, index) => ({ line: index + 1, words: maxWords == null ? [line.trim()].filter(notEmpty) : splitWords(line).filter(notEmpty) }))
		.filter(({ words }) => words.length > 0);
	const result: AntennaExcess[] = [];
	if (lines.length > maxLines) result.push({ kind: 'lines', count: lines.length, max: maxLines });
	const tooMany = maxWords == null ? undefined : lines.find(({ words }) => words.length > maxWords);
	if (tooMany != null && maxWords != null) result.push({ kind: 'words', line: tooMany.line, count: tooMany.words.length, max: maxWords });
	const tooLong = lines.find(({ words }) => words.some(word => lengthOf(word) > maxLength));
	if (tooLong != null) result.push({ kind: 'length', line: tooLong.line, count: Math.max(...tooLong.words.map(lengthOf)), max: maxLength });
	return result;
}

/** 受信・除外キーワードの欄で上限を超えた所。同じ種類は最初の行だけを返す */
export function findAntennaKeywordsExcess(text: string): AntennaExcess[] {
	return findExcess(text, ANTENNA_LIMITS.keywordGroups, ANTENNA_LIMITS.keywordLength, ANTENNA_LIMITS.keywordsPerGroup);
}

/** 利用者の欄で上限を超えた所 */
export function findAntennaUsersExcess(text: string): AntennaExcess[] {
	return findExcess(text, ANTENNA_LIMITS.users, ANTENNA_LIMITS.userLength);
}
