/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({
	enabled: true,
	me: { id: 'u1' } as { id: string } | null,
	autoMoved: { value: true },
	startupPromise: Promise.resolve() as Promise<void> | null,
	api: vi.fn(),
	popup: vi.fn(),
	popups: { value: [] as unknown[] },
	pushByPath: vi.fn(),
}));

vi.mock('@/i.js', () => ({ get $i() { return state.me; } }));
vi.mock('@/theme/theme-move-version.js', () => ({
	get THEME_AUTO_MOVE_ENABLED() { return state.enabled; },
}));
vi.mock('@/theme/theme-moved.js', () => ({
	THEME_MOVED_SCOPE: ['client', 'hataskey'],
	isAutoMoved: state.autoMoved,
}));
vi.mock('@/theme/theme-auto-move.js', () => ({
	getStartupThemeFlowPromise: () => state.startupPromise,
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: state.api }));
vi.mock('@/os.js', () => ({
	popup: state.popup,
	popups: state.popups,
}));
vi.mock('@/router.js', () => ({
	mainRouter: { pushByPath: state.pushByPath },
}));
vi.mock('@/components/hata-notice/ThemeAutoMoveNotice.vue', () => ({ default: { name: 'ThemeAutoMoveNotice' } }));

const { maybeShowThemeAutoMoveNotice, resetThemeAutoMoveNoticeForTest, THEME_AUTO_MOVE_NOTICE_KEY, THEME_AUTO_MOVE_NOTICE_TIMING } = await import('./theme-auto-move-notice.js');
const { resetHataDialogQueueForTest } = await import('./hata-dialog-queue.js');

const openDialogs: { done: (action: string) => void; closed: () => void }[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	window.history.replaceState({}, '', '/');
	state.enabled = true;
	state.me = { id: 'u1' };
	state.autoMoved.value = true;
	state.startupPromise = Promise.resolve();
	state.popups.value = [];
	state.api.mockReset();
	state.popup.mockReset();
	state.pushByPath.mockReset();
	openDialogs.length = 0;
	state.popup.mockImplementation((_comp: unknown, _props: unknown, events: { done: (action: string) => void; closed: () => void }) => {
		openDialogs.push(events);
		return { dispose: vi.fn() };
	});
	resetThemeAutoMoveNoticeForTest();
	resetHataDialogQueueForTest();
});

afterEach(() => {
	for (const d of openDialogs.splice(0)) d.closed();
	vi.useRealTimers();
});

describe('maybeShowThemeAutoMoveNotice', () => {
	test('定数が false なら通信も表示もしない', async () => {
		state.enabled = false;
		await maybeShowThemeAutoMoveNotice();
		expect(state.api).not.toHaveBeenCalled();
		expect(state.popup).not.toHaveBeenCalled();
	});

	test('auto: true で未表示なら予約して 1 回だけ表示し、閉じたあとに印を書いて遷移する', async () => {
		const calls: string[] = [];
		state.api.mockImplementation(async (endpoint: string, params: { key: string }) => {
			calls.push(`${endpoint}:${params.key}`);
			if (endpoint === 'i/registry/get') throw Object.assign(new Error('NO_SUCH_KEY'), { code: 'NO_SUCH_KEY' });
			return undefined;
		});
		state.popup.mockImplementation((_comp: unknown, _props: unknown, events: { done: (action: string) => void; closed: () => void }) => {
			calls.push('popup');
			openDialogs.push(events);
			return { dispose: vi.fn() };
		});

		const run = maybeShowThemeAutoMoveNotice();
		await vi.advanceTimersByTimeAsync(THEME_AUTO_MOVE_NOTICE_TIMING.quietMs + 100);
		await run;
		await vi.waitFor(() => expect(openDialogs).toHaveLength(1));

		expect(calls).toEqual([
			`i/registry/get:${THEME_AUTO_MOVE_NOTICE_KEY}`,
			`i/registry/set:themeNoticeClaim`,
			'popup',
		]);
		expect(openDialogs).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(125_000);
		expect(calls.filter(call => call === 'i/registry/set:themeNoticeClaim')).toHaveLength(3);
		openDialogs[0].done('customize');
		expect(state.pushByPath).not.toHaveBeenCalled();
		openDialogs[0].closed();
		await vi.waitFor(() => {
			expect(calls.at(-1)).toBe('i/registry/set:' + THEME_AUTO_MOVE_NOTICE_KEY);
			expect(state.pushByPath).toHaveBeenCalledWith('/settings/look/theme?open=themeMake', 'forcePage');
		});
	});

	test('テーマを追加は closed 後に themeInstall へ遷移する', async () => {
		state.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/registry/get') throw Object.assign(new Error('NO_SUCH_KEY'), { code: 'NO_SUCH_KEY' });
			return undefined;
		});
		const run = maybeShowThemeAutoMoveNotice();
		await vi.advanceTimersByTimeAsync(THEME_AUTO_MOVE_NOTICE_TIMING.quietMs + 100);
		await run;
		await vi.waitFor(() => expect(openDialogs).toHaveLength(1));
		openDialogs[0].done('install');
		openDialogs[0].closed();
		await vi.waitFor(() => {
			expect(state.pushByPath).toHaveBeenCalledWith('/settings/look/theme?open=themeInstall', 'forcePage');
		});
	});

	test('別タブが表示中なら、未表示の読み取りが重なっても開かない', async () => {
		state.api.mockImplementation(async (endpoint: string) => {
			throw Object.assign(new Error('conflict'), { code: endpoint === 'i/registry/get' ? 'NO_SUCH_KEY' : 'SETTINGS_CONFLICT' });
		});
		const run = maybeShowThemeAutoMoveNotice();
		await vi.advanceTimersByTimeAsync(THEME_AUTO_MOVE_NOTICE_TIMING.quietMs + 100);
		await run;
		await vi.waitFor(() => expect(state.api).toHaveBeenCalledTimes(2));
		expect(state.popup).not.toHaveBeenCalled();
	});

	test('手動引き継ぎ・新規アカウント（isAutoMoved = false）・セーフモード・特殊ルート・既表示・通信失敗では出さない', async () => {
		state.autoMoved.value = false;
		await maybeShowThemeAutoMoveNotice();
		expect(state.api).not.toHaveBeenCalled();
		expect(state.popup).not.toHaveBeenCalled();

		state.autoMoved.value = true;
		await maybeShowThemeAutoMoveNotice({ isSafeMode: true });
		expect(state.popup).not.toHaveBeenCalled();

		window.history.replaceState({}, '', '/auth/callback');
		await maybeShowThemeAutoMoveNotice();
		expect(state.popup).not.toHaveBeenCalled();

		window.history.replaceState({}, '', '/');
		state.me = null;
		await maybeShowThemeAutoMoveNotice();
		expect(state.popup).not.toHaveBeenCalled();

		state.me = { id: 'u1' };
		state.api.mockResolvedValueOnce({ version: 1, at: 'already' });
		await maybeShowThemeAutoMoveNotice();
		expect(state.popup).not.toHaveBeenCalled();

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		state.api.mockRejectedValueOnce(new Error('offline'));
		await maybeShowThemeAutoMoveNotice();
		expect(state.popup).not.toHaveBeenCalled();
		warn.mockRestore();
	});
});
