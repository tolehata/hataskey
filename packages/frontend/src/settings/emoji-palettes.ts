/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isSupportedEmoji } from '@@/js/emojilist.js';

// 絵文字パレット（prefer の emojiPalettes）の一覧を、新しい配列にして返す計算。どれも渡された配列の中を書き換えない

export type EmojiPalette = { id: string; name: string; emojis: string[] };

/** カスタム絵文字（:name: か :name@host:） */
const CUSTOM_EMOJI = /^:[\w+-]+(?:@[\w.-]+)?:$/;

export function addPalette(all: readonly EmojiPalette[], newId: string): EmojiPalette[] {
	return [...all, { id: newId, name: '', emojis: [] }];
}

/** id のパレットだけを変える。無ければ、そのままの並び */
export function updatePalette(all: readonly EmojiPalette[], id: string, patch: Partial<Omit<EmojiPalette, 'id'>>): EmojiPalette[] {
	return all.map(palette => palette.id === id ? { ...palette, ...patch } : palette);
}

/** 0 個になるなら、空のパレットを 1 つ置く（ピッカーは先頭のパレットを読むので、空の一覧では落ちる） */
export function removePalette(all: readonly EmojiPalette[], id: string, newId: string): EmojiPalette[] {
	const rest = all.filter(palette => palette.id !== id);
	return rest.length > 0 ? rest : [{ id: newId, name: '', emojis: [] }];
}

/** used（使用先のパレットの id）が、before にあって after で消えたなら null（自動）。それ以外はそのまま */
export function usedAfter(used: string | null, before: readonly EmojiPalette[], after: readonly EmojiPalette[]): string | null {
	if (used == null) return null;
	return before.some(palette => palette.id === used) && !after.some(palette => palette.id === used) ? null : used;
}

/** from 番目の絵文字を to 番目へ動かす */
export function moveEmoji(emojis: readonly string[], from: number, to: number): string[] {
	const moved = [...emojis];
	if (from < 0 || from >= moved.length || to < 0 || to >= moved.length) return moved;
	moved.splice(to, 0, ...moved.splice(from, 1));
	return moved;
}

/** 空白区切りの絵文字。絵文字でない物が混じるか、空なら null。同じ絵文字は 1 つにまとめる */
export function parsePastedEmojis(text: string): string[] | null {
	const words = text.trim().split(/\s+/).filter(word => word !== '');
	if (words.length === 0) return null;
	if (!words.every(word => CUSTOM_EMOJI.test(word) || isSupportedEmoji(word))) return null;
	return [...new Set(words)];
}
