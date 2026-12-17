/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { formatMutedWords, parseMutedWord } from './muted-words.js';
import type { MutedWords } from './muted-words.js';

describe('parseMutedWord', () => {
	test.each([
		['a', ['a']],
		['a b', ['a', 'b']],
		['  a   b ', ['a', 'b']],
		// 今の製品と同じく、全角の空白では区切らない
		['a　b', ['a　b']],
		['/a b/i', '/a b/i'],
		[' /a/ ', '/a/'],
		['/a', ['/a']],
		['//', ['//']],
	])('%j', (line, word) => {
		expect(parseMutedWord(line)).toEqual({ ok: true, word });
	});

	test.each(['/(/', '/a/zz'])('壊れた正規表現 %s は、理由を返す', line => {
		const result = parseMutedWord(line);
		expect(result.ok).toBe(false);
		expect(result.ok || result.reason).toMatch(/\S/);
	});

	test('空の語は作らない', () => {
		expect(parseMutedWord('  ').ok).toBe(false);
	});
});

test('読み書きの往復で同じ値', () => {
	const value: MutedWords = [['a'], ['a', 'b'], '/c d/', '/e/gi', ['あ', 'い', 'う']];
	expect(formatMutedWords(value)).toEqual(['a', 'a b', '/c d/', '/e/gi', 'あ い う']);
	expect(formatMutedWords(value).map(parseMutedWord)).toEqual(value.map(word => ({ ok: true, word })));
});
