/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 投稿フォーム用の装飾の位置の計算と、出す条件。

import { describe, expect, test } from 'vitest';
import { clampDecoAboveSubmit, decoPush, moveDeco, shouldShowPostFormDeco } from './mascot-postform-deco.js';
import { DEFAULT_DECO_PLACEMENT, normalizePostFormDeco } from './mascot-options.js';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height });

describe('push the form down so the picture is not cut off', () => {
	test('matches the values measured on the real post form', () => {
		expect(decoPush(DEFAULT_DECO_PLACEMENT.pc, 32)).toBe(50);
		expect(decoPush(DEFAULT_DECO_PLACEMENT.sp, 16)).toBe(40);
	});

	test('does not push when the picture fits in the margin', () => {
		expect(decoPush({ ...DEFAULT_DECO_PLACEMENT.pc, size: 30, y: 10 }, 32)).toBe(0);
	});
});

describe('keep the picture off the post button', () => {
	const submit = rect(564, 20, 52, 34);

	test('stops a picture in front just above the post button', () => {
		const p = { ...DEFAULT_DECO_PLACEMENT.pc, y: 60 };
		const deco = rect(540, 60 - 84, 105, 84); // 下端 60 はボタンの上端 20 より下
		const next = clampDecoAboveSubmit(p, deco, submit);
		expect(next.y).toBe(60 - (60 - 18));
		expect(deco.bottom - (p.y - next.y)).toBeLessThanOrEqual(submit.top - 2);
	});

	test('leaves a picture beside the button where it is', () => {
		const p = { ...DEFAULT_DECO_PLACEMENT.pc, x: 200, y: 60 };
		expect(clampDecoAboveSubmit(p, rect(300, -24, 105, 84), submit)).toBe(p);
	});

	test('does not stop a picture clipped at the edge of the form', () => {
		const p = { ...DEFAULT_DECO_PLACEMENT.pc, y: 60, layer: 'clip' as const };
		expect(clampDecoAboveSubmit(p, rect(540, -24, 105, 84), submit)).toBe(p);
	});

	test('leaves a picture already above the button where it is', () => {
		const p = DEFAULT_DECO_PLACEMENT.pc;
		expect(clampDecoAboveSubmit(p, rect(540, -76, 105, 84), submit)).toBe(p);
	});
});

describe('moving in the adjust mode', () => {
	test('moves by the given amount and stays inside each device limit', () => {
		expect(moveDeco(DEFAULT_DECO_PLACEMENT.pc, 'x', 10, 'pc').x).toBe(8);
		expect(moveDeco(DEFAULT_DECO_PLACEMENT.pc, 'size', 999, 'pc').size).toBe(160);
		expect(moveDeco(DEFAULT_DECO_PLACEMENT.sp, 'x', -999, 'sp').x).toBe(-16);
		expect(moveDeco(DEFAULT_DECO_PLACEMENT.sp, 'y', 0.6, 'sp').y).toBe(7);
	});

	test('returns a new placement and leaves the original alone', () => {
		const before = { ...DEFAULT_DECO_PLACEMENT.pc };
		moveDeco(before, 'y', 5, 'pc');
		expect(before.y).toBe(8);
	});
});

describe('where the decoration is shown', () => {
	const deco = normalizePostFormDeco({ url: '/files/deco.png' });
	const settings = { postFormDecoDesktop: true, postFormDecoMobile: false };

	test('only in the normal Hataskey UI view', () => {
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco, desktop: true, settings })).toBe(true);
		for (const ui of ['hataskey3', 'deck', 'default', null]) expect(shouldShowPostFormDeco({ ui, deckMode: false, deco, desktop: true, settings }), String(ui)).toBe(false);
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: true, deco, desktop: true, settings })).toBe(false);
	});

	test('only with a picture and the device setting on', () => {
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco: null, desktop: true, settings })).toBe(false);
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco, desktop: false, settings })).toBe(false);
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco, desktop: false, settings: { ...settings, postFormDecoMobile: true } })).toBe(true);
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco, desktop: true, settings: { ...settings, postFormDecoDesktop: false } })).toBe(false);
	});

	test('older settings without the new keys show it on desktop only', () => {
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco, desktop: true, settings: {} })).toBe(true);
		expect(shouldShowPostFormDeco({ ui: 'simple', deckMode: false, deco, desktop: false, settings: {} })).toBe(false);
	});
});
