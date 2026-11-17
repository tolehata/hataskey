/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { hataShellMode, hataShellOtherDestinations, hataShellWelcome } from '@/utility/hata-shell.js';

describe('hata-shell', () => {
	test('HataGoes views and Hatask get the new header, Hatady and HataFeed keep the legacy one', () => {
		for (const view of ['home', 'screens', 'search', 'notifications', 'settings'] as const) expect(hataShellMode({ view })).toBe('home');
		expect(hataShellMode({ view: 'app', app: 'hatask', path: '/hatask?tab=todo' })).toBe('hatask');
		expect(hataShellMode({ view: 'app', app: 'hatady', path: '/hatady' })).toBe('legacy');
		expect(hataShellMode({ view: 'app', app: 'hatafeed', path: '/hatafeed' })).toBe('legacy');
	});

	test('the side case lists Home and the other apps, never the open one', () => {
		const apps = [{ id: 'hatask', label: 'Hatask' }, { id: 'hatady', label: 'Hatady' }, { id: 'hatafeed', label: 'HataFeed' }] as const;
		expect(hataShellOtherDestinations(apps, 'hatask').map(item => item.label)).toEqual(['ホーム', 'Hatady', 'HataFeed']);
		expect(hataShellOtherDestinations(apps.slice(0, 2), 'hatask').map(item => item.id)).toEqual(['home', 'hatady']);
	});

	test('Welcome uses the name, or stands alone without one', () => {
		expect(hataShellWelcome('はたちゃ')).toBe('Welcome, はたちゃ');
		expect(hataShellWelcome('  ')).toBe('Welcome');
		expect(hataShellWelcome(null)).toBe('Welcome');
	});
});
