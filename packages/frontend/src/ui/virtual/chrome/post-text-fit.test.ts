/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本文の欄の高さの決め方（post-text-fit.ts）。happy-dom は大きさを測らないので、高さは style.height と中身の高さから出す
import { describe, expect, test } from 'vitest';
import { MIN_ROOM, VIEW_MARGIN, fitPostText } from './post-text-fit.js';

/** CSS の min-height */
const MIN = 24;

/** content は字の高さ、rest は頭の段・下の段などの高さ、max は箱の上限 */
function setup(o: { content: number; rest: number; max: number }) {
	const size = { ...o };
	const text = window.document.createElement('textarea');
	const box = window.document.createElement('div');
	const height = () => Math.max(MIN, Number.parseFloat(text.style.height) || 0);
	const get = (el: HTMLElement, name: string, fn: () => number) => Object.defineProperty(el, name, { configurable: true, get: fn });
	get(text, 'offsetHeight', height);
	get(text, 'clientHeight', height);
	get(text, 'scrollHeight', () => Math.max(height(), size.content));
	get(box, 'scrollHeight', () => height() + size.rest);
	get(box, 'clientHeight', () => Math.min(size.max, height() + size.rest));
	return { text, box, size, height };
}

describe('fitPostText', () => {
	test('字の高さに合わせて伸び、行が減ったら縮む。短い字では CSS の最低の高さのまま', () => {
		const s = setup({ content: 18, rest: 150, max: 800 });
		fitPostText(s.text, s.box, 2000);
		expect(s.height()).toBe(MIN);
		// 2 行目から伸びる
		s.size.content = 48;
		fitPostText(s.text, s.box, 2000);
		expect(s.height()).toBe(48);
		s.size.content = 360;
		fitPostText(s.text, s.box, 2000);
		expect(s.height()).toBe(360);
		s.size.content = 200;
		fitPostText(s.text, s.box, 2000);
		expect(s.height()).toBe(200);
	});

	test('箱の上限を超える分は本文の欄を縮めて、箱の全体を収める', () => {
		const s = setup({ content: 3000, rest: 150, max: 800 });
		fitPostText(s.text, s.box, 2000);
		expect(s.height()).toBe(650);
		expect(s.box.scrollHeight).toBe(s.box.clientHeight);
	});

	test('画面のキーボードで見えている高さが低いときは、その高さに収める。4 行分より低くはしない', () => {
		const s = setup({ content: 3000, rest: 150, max: 800 });
		fitPostText(s.text, s.box, 500);
		expect(s.height()).toBe(500 - VIEW_MARGIN - 150);
		fitPostText(s.text, s.box, 200);
		expect(s.height()).toBe(MIN_ROOM);
		// 字が短ければ、その高さまで
		s.size.content = 48;
		fitPostText(s.text, s.box, 100);
		expect(s.height()).toBe(48);
	});

	test('本文の欄と箱の送りの位置を保つ', () => {
		const s = setup({ content: 3000, rest: 150, max: 800 });
		s.text.scrollTop = 120;
		s.box.scrollTop = 30;
		fitPostText(s.text, s.box, 2000);
		expect(s.text.scrollTop).toBe(120);
		expect(s.box.scrollTop).toBe(30);
	});
});
