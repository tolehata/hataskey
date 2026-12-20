/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { addPalette, moveEmoji, parsePastedEmojis, removePalette, updatePalette, usedAfter } from './emoji-palettes.js';
import type { EmojiPalette } from './emoji-palettes.js';

const a: EmojiPalette = { id: 'a', name: 'A', emojis: ['👍', '❤️'] };
const b: EmojiPalette = { id: 'b', name: '', emojis: [':blob:'] };

describe('パレットの一覧', () => {
	test('足す・変える・消すは、新しい配列を返し、渡した配列の中を変えない', () => {
		const all = Object.freeze([Object.freeze({ ...a }), Object.freeze({ ...b })]);
		expect(addPalette(all, 'c')).toEqual([a, b, { id: 'c', name: '', emojis: [] }]);
		expect(updatePalette(all, 'b', { name: 'B' })).toEqual([a, { ...b, name: 'B' }]);
		expect(updatePalette(all, 'x', { name: 'X' })).toEqual([a, b]);
		expect(removePalette(all, 'a', 'c')).toEqual([b]);
	});

	test('最後の 1 つを消すと、空のパレットが 1 つ残る', () => {
		expect(removePalette([a], 'a', 'new')).toEqual([{ id: 'new', name: '', emojis: [] }]);
	});

	test('消したパレットを使っていた所だけを「自動」に戻す', () => {
		const after = removePalette([a, b], 'a', 'c');
		expect(usedAfter('a', [a, b], after)).toBeNull();
		expect(usedAfter('b', [a, b], after)).toBe('b');
		expect(usedAfter(null, [a, b], after)).toBeNull();
		// もともと無い id（ほかの端末から届いた物など）は、パレットを変えただけでは変えない
		expect(usedAfter('gone', [a, b], after)).toBe('gone');
	});

	test('絵文字を動かす', () => {
		expect(moveEmoji(['1', '2', '3'], 0, 2)).toEqual(['2', '3', '1']);
		expect(moveEmoji(['1', '2', '3'], 2, 0)).toEqual(['3', '1', '2']);
		expect(moveEmoji(['1', '2', '3'], 0, 3)).toEqual(['1', '2', '3']);
	});
});

describe('貼り付けた字', () => {
	test('`👍 :blob:` は 2 つ', () => {
		expect(parsePastedEmojis('👍 :blob:')).toEqual(['👍', ':blob:']);
		expect(parsePastedEmojis('  ❤️\n:blob@example.test:  🍮 ')).toEqual(['❤️', ':blob@example.test:', '🍮']);
		expect(parsePastedEmojis('👍 👍')).toEqual(['👍']);
	});

	test('空と `こんにちは`、絵文字でない物が混じる物は null', () => {
		for (const text of ['', '   ', 'こんにちは', '👍 こんにちは', ':blob', 'blob:']) expect(parsePastedEmojis(text), text).toBeNull();
	});
});
