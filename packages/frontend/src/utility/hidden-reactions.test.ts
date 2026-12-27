/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { filterHiddenReactions, hideReaction, unhideReaction } from './hidden-reactions.js';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('個別に非表示にしたリアクション', () => {
	test('種類の数によらず、保存した一覧は 1 回だけ読む', () => {
		hideReaction('note1', '👍');
		const read = vi.spyOn(localStorage, 'getItem');
		expect(filterHiddenReactions('note1', { '👍': 3, '❤': 2, '🎉': 1, '😆': 4 })).toEqual({ '❤': 2, '🎉': 1, '😆': 4 });
		expect(read).toHaveBeenCalledTimes(1);
	});

	test('ほかのノートの分は除かず、並びを保った別の物を返す', () => {
		hideReaction('note2', '👍');
		const source = { '🎉': 1, '👍': 3 };
		const result = filterHiddenReactions('note1', source);
		expect(Object.entries(result)).toEqual(Object.entries(source));
		expect(result).not.toBe(source);
	});

	test('非表示・再表示と、別のタブが書いた分がすぐに効く', () => {
		hideReaction('note1', '👍');
		expect(filterHiddenReactions('note1', { '👍': 1 })).toEqual({});
		unhideReaction('note1', '👍');
		expect(filterHiddenReactions('note1', { '👍': 1 })).toEqual({ '👍': 1 });
		localStorage.setItem('hiddenReactions', JSON.stringify([{ noteId: 'note1', reaction: '👍', timestamp: Date.now() }]));
		expect(filterHiddenReactions('note1', { '👍': 1 })).toEqual({});
	});
});
