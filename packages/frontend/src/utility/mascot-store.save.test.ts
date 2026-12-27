/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	account: { id: 'account-a' } as { id: string } | null,
	api: vi.fn(),
	storage: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

vi.mock('@/i.js', () => ({ get $i() { return mocks.account; } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: mocks.storage }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _mascotSettings: {} } }, tsx: { _hata: { _mascotSettings: {} } } } }));

beforeEach(() => {
	vi.resetModules();
	mocks.account = { id: 'account-a' };
	mocks.api.mockReset();
	mocks.storage.getItem.mockReset();
	mocks.storage.setItem.mockReset();
	mocks.storage.removeItem.mockReset();
	mocks.storage.getItem.mockReturnValue(null);
});

describe('saveDisplaySettingsOrThrow', () => {
	test('保存できたら、位置以外を registry に送り、画面の値も入れる', async () => {
		mocks.api.mockResolvedValue(undefined);
		const store = await import('./mascot-store.js');
		await store.saveDisplaySettingsOrThrow({ ...store.defaultDisplaySettings, tellNotifications: false, floatingX: 30, floatingY: 40 });
		const [endpoint, params] = mocks.api.mock.calls[0];
		expect(endpoint).toBe('i/registry/set');
		expect(params).toMatchObject({ key: 'displaySettings', scope: ['client', 'hataMascot'], value: { tellNotifications: false } });
		expect(params.value).not.toHaveProperty('floatingX');
		expect(store.displaySettings.value.tellNotifications).toBe(false);
		expect(store.displaySettingsLoaded.value).toBe(true);
	});

	test('保存できなかったら reject し、画面の値は変えない（今の saveDisplaySettings は握りつぶす）', async () => {
		mocks.api.mockRejectedValue(new Error('offline'));
		const store = await import('./mascot-store.js');
		await expect(store.saveDisplaySettingsOrThrow({ ...store.defaultDisplaySettings, tellNotifications: false })).rejects.toThrow('offline');
		expect(store.displaySettings.value.tellNotifications).toBe(true);
		await expect(store.saveDisplaySettings({ ...store.defaultDisplaySettings, tellNotifications: false })).resolves.toBeUndefined();
	});

	test('サインインしていなければ、送らずに reject する', async () => {
		mocks.account = null;
		const store = await import('./mascot-store.js');
		await expect(store.saveDisplaySettingsOrThrow({ ...store.defaultDisplaySettings })).rejects.toThrow('No account');
		expect(mocks.api).not.toHaveBeenCalled();
	});
});

describe('loadMascot の重なり', () => {
	const endpoints = () => mocks.api.mock.calls.map(([endpoint]) => endpoint);

	test('重なった呼び出しは 1 回分の要求で済み、終わったあとは読み直す', async () => {
		mocks.api.mockResolvedValue({});
		const store = await import('./mascot-store.js');
		await store.loadMascot();
		const once = endpoints().length;
		expect(once).toBeGreaterThan(0);
		mocks.api.mockClear();
		await Promise.all([store.loadMascot(), store.loadMascot(), store.loadMascot()]);
		expect(endpoints().length).toBeLessThanOrEqual(once);
	});

	test('force は実行中の読み込みに相乗りせず、アカウントが変わったら共有しない', async () => {
		mocks.api.mockImplementation(() => new Promise(() => {}));
		const store = await import('./mascot-store.js');
		const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
		void store.loadMascot(); await settle();
		const once = endpoints().length;
		void store.loadMascot(); await settle();
		expect(endpoints()).toHaveLength(once);
		void store.loadMascot(true); await settle();
		const forced = endpoints().length;
		expect(forced).toBeGreaterThan(once);
		mocks.account = { id: 'account-b' };
		void store.loadMascot(); await settle();
		expect(endpoints().length).toBeGreaterThan(forced);
	});
});
