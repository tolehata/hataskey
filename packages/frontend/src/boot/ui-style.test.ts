/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { uiForPage } from './ui-style.js';

describe('起動時の UI の選択', () => {
	test.each([
		['virtual', true, '', 'virtual'],
		['virtual', false, '', 'visitor'],
		['virtual', true, '?zen', 'zen'],
		['virtual', true, '?ui=simple', 'simple'],
		['simple', true, '?ui=virtual', 'virtual'],
		[null, false, '?zen&ui=virtual', 'virtual'],
		[null, false, '?zen', 'zen'],
		['virtual', true, '?ui=', ''],
	] as const)('保存値 %s・ログイン %s・URL %s → %s', (saved, loggedIn, search, expected) => {
		expect(uiForPage(saved, loggedIn, false, { pathname: '/', search })).toBe(expected);
	});

	test('デッキの簡易表示は設定したときの下層のページに限る', () => {
		const page = { pathname: '/explore', search: '' };
		expect(uiForPage('deck', true, true, page)).toBe('zen');
		expect(uiForPage('deck', true, false, page)).toBe('deck');
		expect(uiForPage('deck', true, true, { ...page, pathname: '/' })).toBe('deck');
		expect(uiForPage('deck', true, true, { ...page, search: '?ui=virtual' })).toBe('virtual');
	});
});
