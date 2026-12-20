/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

// 新しい設定画面を使う端末かは、端末の印だけで決まる（管理者かどうかは見ない）
const state = vi.hoisted(() => ({ store: new Map<string, string>(), push: vi.fn() }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: {
	getItem: (key: string) => state.store.get(key) ?? null,
	setItem: (key: string, value: string) => { state.store.set(key, value); },
	removeItem: (key: string) => { state.store.delete(key); },
} }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: state.push } }));

const { appSettingsPath, choosePreviousSettings, openAppSettings, usesNewSettings } = await import('./open-app-settings.js');

beforeEach(() => {
	state.store.clear();
	state.push.mockReset();
});

describe('the gate', () => {
	test('everyone uses the new settings unless this device chose the previous screen', () => {
		expect(usesNewSettings()).toBe(true);
		// 開発中に管理者が残した印は、新しい画面のまま
		state.store.set('settingsHub', 'true');
		expect(usesNewSettings()).toBe(true);
		state.store.set('settingsPrevious', 'true');
		expect(usesNewSettings()).toBe(false);
		for (const value of ['false', '1', '']) {
			state.store.set('settingsPrevious', value);
			expect(usesNewSettings()).toBe(true);
		}
	});

	test('choosing writes one mark on this device and clears the old one', () => {
		state.store.set('settingsHub', 'true');
		choosePreviousSettings(true);
		expect([...state.store]).toEqual([['settingsPrevious', 'true']]);
		expect(usesNewSettings()).toBe(false);
		state.store.set('settingsHub', 'true');
		choosePreviousSettings(false);
		expect([...state.store]).toEqual([]);
		expect(usesNewSettings()).toBe(true);
	});
});

describe('アプリの設定の入口', () => {
	test('opens the app page of the new settings, even on a device that chose the previous screen', async () => {
		for (const previous of [false, true]) {
			choosePreviousSettings(previous);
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
