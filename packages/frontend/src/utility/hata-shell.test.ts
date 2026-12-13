/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { hataShellAppsRank, hataShellMode, hataShellWelcome } from '@/utility/hata-shell.js';

describe('hata-shell', () => {
	// 2026-11-27 段階8g：スマホの Hatady も新しい見出し（キャンバス HatadyMobile）
	test('HataGoes views, Hatask and Hatady (PC and phone) get the new header', () => {
		for (const view of ['home', 'screens', 'search', 'notifications', 'settings'] as const) expect(hataShellMode({ view })).toBe('home');
		expect(hataShellMode({ view: 'app', app: 'hatask', path: '/hatask?tab=todo' })).toBe('hatask');
		for (const path of ['/hatady', '/hatady?tab=records', '/hatady?tab=collection']) {
			expect(hataShellMode({ view: 'app', app: 'hatady', path })).toBe('hatady');
			expect(hataShellMode({ view: 'app', app: 'hatady', path }, true)).toBe('hatady');
		}
		// 狭い画面でも HataFeed と Hatask は新しい見出しのまま
		expect(hataShellMode({ view: 'app', app: 'hatafeed', path: '/hatafeed' }, true)).toBe('hatafeed');
		expect(hataShellMode({ view: 'app', app: 'hatask', path: '/hatask' }, true)).toBe('hatask');
	});

	test('HataFeed gets its own header, also on an issue page', () => {
		for (const path of ['/hatafeed', '/hatafeed?tab=issues', '/hatafeed/issue1', '/hatafeed/beta']) expect(hataShellMode({ view: 'app', app: 'hatafeed', path })).toBe('hatafeed');
	});

	test('the Apps screen keeps the canvas order for Hatask App and puts the rest after it', () => {
		const ids = ['hatask.support', 'hatask.cal', 'hatask.todo', 'hatask.appearance'];
		expect([...ids].sort((left, right) => hataShellAppsRank(left) - hataShellAppsRank(right))).toEqual(['hatask.todo', 'hatask.cal', 'hatask.appearance', 'hatask.support']);
	});

	test('Recap leads the Hatask App tiles', () => {
		expect(hataShellAppsRank('hatask.recap')).toBe(0);
		const ids = ['hatask.todo', 'hatask.recap', 'hatask.cal'];
		expect([...ids].sort((left, right) => hataShellAppsRank(left) - hataShellAppsRank(right))[0]).toBe('hatask.recap');
	});

	test('Welcome uses the name, or stands alone without one', () => {
		expect(hataShellWelcome('はたちゃ')).toBe('Welcome, はたちゃ');
		expect(hataShellWelcome('  ')).toBe('Welcome');
		expect(hataShellWelcome(null)).toBe('Welcome');
	});
});
