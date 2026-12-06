/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 板に中身を描き始める知らせ（pageNear）の門を確かめる。
// 近づいたら（glass-pages の onNear）すぐ一度だけ。止まって 600ms たったら、まだのうち輪の上でいちばん近い板（1 ページ以内）を一枚ずつ前もって。
import { describe, expect, test } from 'vitest';
import { createPageNearGate } from './page-near.js';

const panels = (offs: Record<string, number>) => Object.entries(offs).map(([uid, off]) => ({ uid, off }));

describe('createPageNearGate', () => {
	test('near fires once per panel', () => {
		const g = createPageNearGate();
		expect(g.near('home')).toBe(true);
		expect(g.near('home')).toBe(false);
		expect(g.near('cal')).toBe(true);
	});

	test('a removed panel is forgotten, so it fires again when it comes back', () => {
		const g = createPageNearGate();
		g.near('home');
		g.near('tmp-1');
		g.retain(['home']);
		expect(g.has('tmp-1')).toBe(false);
		expect(g.near('home')).toBe(false);
		expect(g.near('tmp-1')).toBe(true);
	});

	test('while turning, nothing is prepared ahead', () => {
		const g = createPageNearGate();
		for (let i = 0; i < 100; i++) expect(g.update(16, { resting: false, panels: panels({ cal: 1 }) })).toBeNull();
	});

	test('after 600ms of rest, the nearest neighbour within one page is prepared, one per rest', () => {
		const g = createPageNearGate();
		const list = panels({ home: 0, cal: 1, todo: 1, mood: 2 });
		g.near('home');
		expect(g.update(599, { resting: true, panels: list })).toBeNull();
		expect(g.update(1, { resting: true, panels: list })).toBe('cal');
		// 次の一枚は、また 600ms 止まってから
		expect(g.update(300, { resting: true, panels: list })).toBeNull();
		expect(g.update(300, { resting: true, panels: list })).toBe('todo');
		// 2 ページ先は前もって描かない
		expect(g.update(600, { resting: true, panels: list })).toBeNull();
		expect(g.update(6000, { resting: true, panels: list })).toBeNull();
		expect(g.has('mood')).toBe(false);
	});

	test('moving resets the rest clock', () => {
		const g = createPageNearGate();
		const list = panels({ cal: 1 });
		expect(g.update(500, { resting: true, panels: list })).toBeNull();
		expect(g.update(16, { resting: false, panels: list })).toBeNull();
		expect(g.update(500, { resting: true, panels: list })).toBeNull();
		expect(g.update(100, { resting: true, panels: list })).toBe('cal');
	});

	test('a panel already announced by near is not prepared again', () => {
		const g = createPageNearGate();
		g.near('cal');
		expect(g.update(600, { resting: true, panels: panels({ cal: 1 }) })).toBeNull();
	});
});
