/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

// 新しい設定画面を使う端末かは、管理者かと端末の印で決まる。ここでは両方を代役にする
const state = vi.hoisted(() => ({ admin: true, hub: 'true' as string | null, push: vi.fn() }));
vi.mock('@/i.js', () => ({ get iAmAdmin() { return state.admin; } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: (key: string) => key === 'settingsHub' ? state.hub : null } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: state.push } }));

const { appSettingsPath, openAppSettings, readHubMode } = await import('./open-app-settings.js');

beforeEach(() => {
	state.admin = true;
	state.hub = 'true';
	state.push.mockReset();
});

describe('アプリの設定の入口', () => {
	test('opens the old settings unless the hub is on', async () => {
		for (const [admin, hub] of [[false, 'true'], [true, null], [true, 'false']] as const) {
			state.admin = admin;
			state.hub = hub;
			const fallback = vi.fn();
			await openAppSettings('hatady', 'manage', fallback);
			expect(fallback).toHaveBeenCalledTimes(1);
			expect(readHubMode()).toBe(false);
		}
		expect(state.push).not.toHaveBeenCalled();

		state.admin = true;
		state.hub = 'true';
		const fallback = vi.fn();
		await openAppSettings('hatady', 'manage', fallback);
		expect(fallback).not.toHaveBeenCalled();
		// デッキでも窓を増やさず、その場で設定のページへ移る
		expect(state.push).toHaveBeenCalledWith('/settings/apps/hatady?focusSetting=hdField', 'forcePage');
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
