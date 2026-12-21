/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ store: new Map<string, string>(), push: vi.fn() }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: {
	getItem: (key: string) => state.store.get(key) ?? null,
	setItem: (key: string, value: string) => { state.store.set(key, value); },
	removeItem: (key: string) => { state.store.delete(key); },
} }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: state.push } }));

const { appSettingsPath, settingsContentPath, settingsNavigationPath, openAppSettings, usesNewSettings } = await import('./open-app-settings.js');

beforeEach(() => {
	state.store.clear();
	state.push.mockReset();
});

describe('以前の設定画面の入口', () => {
	test('古い切り替えの印を無視し、パスの区切りを判定する', () => {
		state.store.set('settingsHub', 'true');
		state.store.set('settingsPrevious', 'true');
		for (const path of ['/settings', '/settings/profile', '/old/settings-other', '/settings?next=/old/settings', '/theme-editor']) {
			expect(usesNewSettings(path)).toBe(true);
		}
		for (const path of ['/old/settings', '/old/settings/', '/old/settings?category=apps', '/old/settings#top', '/old/settings/profile']) {
			expect(usesNewSettings(path)).toBe(false);
		}
	});

	test('設定内だけ接頭辞を保ち、検索条件とハッシュは変えない', () => {
		const target = '/settings/profile?focusSetting=name#icon';
		expect(settingsNavigationPath('/old/settings', target)).toBe('/old' + target);
		expect(settingsNavigationPath('/old/settings', '/hatask')).toBe('/hatask');
		expect(settingsNavigationPath('/settings', target)).toBe(target);
		expect(settingsContentPath('/old' + target)).toBe(target);
	});
});

describe('アプリの設定の入口', () => {
	test('opens the app page of the new settings, even on a device that chose the previous screen', async () => {
		for (const previous of [false, true]) {
			state.store.set('settingsPrevious', String(previous));
			state.push.mockReset();
			const fallback = vi.fn();
			await openAppSettings('hatady', 'manage', fallback);
			expect(fallback).not.toHaveBeenCalled();
			// デッキでも窓を増やさず、その場で設定のページへ移る
			expect(state.push).toHaveBeenCalledWith('/settings/apps/hatady?focusSetting=hdField', 'forcePage');
		}
	});

	test('old section ids map to the new keys', () => {
		const theme = '/settings/look/theme';
		const rows: [Parameters<typeof appSettingsPath>[0], string | undefined, string][] = [
			['hatask', undefined, '/settings/apps/hatask'],
			['hatask', 'calendar', '/settings/apps/hatask?focusSetting=week'],
			['hatask', 'moodReview', '/settings/apps/hatask?focusSetting=moodReview'],
			['hatask', 'moodReminder', '/settings/notify/hata?focusSetting=htMood'],
			['hatask', 'planReminder', '/settings/notify/hata?focusSetting=htTodo'],
			['hatask', 'dataSafety', '/settings/apps/hatask?focusSetting=htExport'],
			['hatask', 'recordTransfer', '/settings/apps/hatask?focusSetting=htExport'],
			['hatask', 'exportReminder', '/settings/apps/hatask?focusSetting=htExportRemind'],
			['hatask', 'help', '/settings/apps/hatask?focusSetting=htHelp'],
			['hatask', 'tutorials', '/settings/apps/hatask?focusSetting=htHelp'],
			['hatask', 'notifications', '/settings/notify/hata?focusSetting=htUtage'],
			['hatask', 'animation', '/settings/apps/hatask?focusSetting=htAnim'],
			['hatask', 'themePicker', theme],
			['hatask', 'sync', '/settings/apps/hatask'],
			['hatask', 'rateLimit', '/settings/apps/hatask'],
			['hatady', undefined, '/settings/apps/hatady'],
			['hatady', 'theme', theme],
			['hatady', 'manage', '/settings/apps/hatady?focusSetting=hdField'],
			['hatady', 'tutorials', '/settings/apps/hatady?focusSetting=hdHelp'],
			['hatady', 'sync', '/settings/apps/hatady'],
			['hatafeed', 'theme', theme],
			['hatafeed', 'projects', '/settings/apps/hatafeed?focusSetting=hfProject'],
			['hatafeed', 'tutorials', '/settings/apps/hatafeed?focusSetting=hfHelp'],
			['quake', undefined, '/settings/apps/quake'],
			['quake', 'pref', '/settings/apps/quake?focusSetting=eqPref'],
			['mascot', undefined, '/settings/apps/mascot'],
			['mascot', 'characters', '/settings/apps/mascot?focusSetting=msChars'],
			// 知らない節や、物の名前に見える節は、そのアプリのページの頭
			['mascot', 'constructor', '/settings/apps/mascot'],
			['hatask', 'nope', '/settings/apps/hatask'],
		];
		expect(rows.map(([app, section]) => appSettingsPath(app, section))).toEqual(rows.map(row => row[2]));
	});
});
