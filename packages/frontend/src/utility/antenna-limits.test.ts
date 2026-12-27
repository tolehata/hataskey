/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { ANTENNA_LIMITS, findAntennaKeywordsExcess, findAntennaUsersExcess, parseAntennaKeywords, parseAntennaUsers } from './antenna-limits.js';
import { ANTENNA_MAX_USERS, antennaKeywordsParam, antennaUsersParam } from '../../../backend/src/misc/antenna-limits.js';

const lines = (count: number, line = 'a') => Array.from({ length: count }, () => line).join('\n');

test('画面の上限は、サーバーの上限と同じ値', () => {
	expect(ANTENNA_LIMITS).toEqual({
		users: ANTENNA_MAX_USERS,
		userLength: antennaUsersParam.items.maxLength,
		keywordGroups: antennaKeywordsParam.maxItems,
		keywordsPerGroup: antennaKeywordsParam.items.maxItems,
		keywordLength: antennaKeywordsParam.items.items.maxLength,
	});
	expect(antennaUsersParam.maxItems).toBe(ANTENNA_MAX_USERS);
});

test('上限ちょうどまでは通し、超えた所を行番号と数で返す', () => {
	expect(findAntennaKeywordsExcess(lines(100, lines(16).replaceAll('\n', ' ')))).toEqual([]);
	expect(findAntennaKeywordsExcess('a'.repeat(128))).toEqual([]);
	expect(findAntennaKeywordsExcess(lines(101))).toEqual([{ kind: 'lines', count: 101, max: 100 }]);
	expect(findAntennaKeywordsExcess(`\na\n${lines(17).replaceAll('\n', ' ')}\n${'b'.repeat(129)}`)).toEqual([
		{ kind: 'words', line: 3, count: 17, max: 16 },
		{ kind: 'length', line: 4, count: 129, max: 128 },
	]);
	expect(findAntennaUsersExcess(lines(1000, '@a'))).toEqual([]);
	expect(findAntennaUsersExcess(lines(1001, '@a'))).toEqual([{ kind: 'lines', count: 1001, max: 1000 }]);
});

test('長さはサーバーと同じく、絵文字も 1 文字と数える', () => {
	expect(findAntennaKeywordsExcess('🌸'.repeat(128))).toEqual([]);
	expect(findAntennaKeywordsExcess('🌸'.repeat(129))).toEqual([{ kind: 'length', line: 1, count: 129, max: 128 }]);
});

test('空の行と続いた空白は、上限に触れるときだけ取り除く', () => {
	expect(parseAntennaKeywords('a  b\n\nc')).toEqual([['a', '', 'b'], [''], ['c']]);
	const spaced = lines(60).replaceAll('\n', '\n\n');
	expect(findAntennaKeywordsExcess(spaced)).toEqual([]);
	expect(parseAntennaKeywords(spaced)).toHaveLength(60);
	expect(parseAntennaKeywords(`a${' '.repeat(20)}b`)).toEqual([['a', 'b']]);
	expect(parseAntennaKeywords('')).toEqual([['']]);
	expect(parseAntennaUsers('@a\n\n@b')).toEqual(['@a', '', '@b']);
	expect(parseAntennaUsers(lines(600, '@a').replaceAll('\n', '\n\n'))).toHaveLength(600);
});
