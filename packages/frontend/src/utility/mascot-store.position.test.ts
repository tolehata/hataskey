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

const positionKey = 'hataMascotPosition:account-a';
let values: Map<string, string>;

function useStorage(next: Map<string, string>) {
	values = next;
	mocks.storage.getItem.mockImplementation((key: string) => next.get(key) ?? null);
	mocks.storage.setItem.mockImplementation((key: string, value: string) => { next.set(key, value); });
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((resolvePromise, rejectPromise) => { resolve = resolvePromise; reject = rejectPromise; });
	return { promise, resolve, reject };
}

beforeEach(() => {
	vi.resetModules();
	mocks.account = { id: 'account-a' };
	mocks.api.mockReset();
	mocks.storage.getItem.mockReset();
	mocks.storage.setItem.mockReset();
	mocks.storage.removeItem.mockReset();
	useStorage(new Map());
});

describe('マスコットの端末・アカウント別の表示位置', () => {
	test('保存済みの端末位置を通信前に表示し、サーバーの共有設定だけを取り込む', async () => {
		values.set(positionKey, JSON.stringify({ floatingX: 40, floatingY: 80 }));
		const response = deferred<object>();
		mocks.api.mockReturnValue(response.promise);
		const store = await import('./mascot-store.js');
		expect(store.displaySettings.value).toMatchObject({ floatingX: 40, floatingY: 80 });
		const loading = store.loadDisplaySettings();
		expect(store.displaySettingsLoaded.value).toBe(false);
		expect(mocks.api).toHaveBeenCalledExactlyOnceWith('i/registry/get', { key: 'displaySettings', scope: ['client', 'hataMascot'] });
		response.resolve({ floatingX: 900, floatingY: 600, tellBirthday: false });
		await loading;
		expect(store.displaySettings.value).toMatchObject({ floatingX: 40, floatingY: 80, tellBirthday: false });
		expect(store.displaySettingsLoaded.value).toBe(true);
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 40, floatingY: 80 });
	});

	test('旧座標を初回成功時だけ引き継ぎ、再読込後も後続の旧座標を無視する', async () => {
		mocks.api.mockResolvedValue({ floatingX: 21.2, floatingY: 39.8 });
		const first = await import('./mascot-store.js');
		await first.loadDisplaySettings();
		expect(first.displaySettings.value).toMatchObject({ floatingX: 21, floatingY: 40 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 21, floatingY: 40 });
		mocks.api.mockResolvedValue({ floatingX: 999, floatingY: 888 });
		await first.loadDisplaySettings();
		expect(first.displaySettings.value).toMatchObject({ floatingX: 21, floatingY: 40 });
		vi.resetModules();
		const reloaded = await import('./mascot-store.js');
		expect(reloaded.displaySettings.value).toMatchObject({ floatingX: 21, floatingY: 40 });
		await reloaded.loadDisplaySettings();
		expect(reloaded.displaySettings.value).toMatchObject({ floatingX: 21, floatingY: 40 });
	});

	test.each([
		null,
		{},
		{ floatingX: -1, floatingY: -1 },
		{ floatingX: -1, floatingY: 10 },
		{ floatingX: 10, floatingY: -1 },
		{ floatingX: -3, floatingY: -3 },
		{ floatingX: NaN, floatingY: 10 },
		{ floatingX: 10, floatingY: Infinity },
		{ floatingX: '20', floatingY: 10 },
	])('未配置・不正な旧座標 %j は未配置の組として移行を完了する', async legacy => {
		mocks.api.mockResolvedValue(legacy);
		const store = await import('./mascot-store.js');
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: -1, floatingY: -1 });
		mocks.api.mockResolvedValue({ floatingX: 100, floatingY: 200 });
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
	});

	test.each([
		'{broken',
		'null',
		'[]',
		'{}',
		'{"floatingX":-1,"floatingY":10}',
		'{"floatingX":10,"floatingY":-2}',
		'{"floatingX":"10","floatingY":20}',
		'{"floatingX":1e309,"floatingY":20}',
	])('壊れた端末保存 %s は安全に無視し、取得できた旧座標を引き継ぐ', async saved => {
		values.set(positionKey, saved);
		mocks.api.mockResolvedValue({ floatingX: 50, floatingY: 60 });
		const store = await import('./mascot-store.js');
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 50, floatingY: 60 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 50, floatingY: 60 });
	});

	test('通信失敗時に未移行を確定せず、次に取得できた旧座標を引き継ぐ', async () => {
		mocks.api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ floatingX: 70, floatingY: 90 });
		const store = await import('./mascot-store.js');
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		expect(values.has(positionKey)).toBe(false);
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 70, floatingY: 90 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 70, floatingY: 90 });
	});

	test('保存領域の読み書きが失敗しても、そのセッションの位置を保持する', async () => {
		mocks.storage.getItem.mockImplementation((key: string) => {
			if (key.startsWith('hataMascotPosition:')) throw new Error('storage unavailable');
			return values.get(key) ?? null;
		});
		mocks.storage.setItem.mockImplementation((key: string, value: string) => {
			if (key.startsWith('hataMascotPosition:')) throw new Error('quota');
			values.set(key, value);
		});
		mocks.api.mockResolvedValue({ floatingX: 1, floatingY: 2 });
		const store = await import('./mascot-store.js');
		await store.loadDisplaySettings();
		await store.saveFloatingPosition(55, 66);
		expect(mocks.storage.setItem).toHaveBeenCalledWith(positionKey, JSON.stringify({ floatingX: 55, floatingY: 66 }));
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 55, floatingY: 66 });
		mocks.api.mockRejectedValue(new Error('offline'));
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 55, floatingY: 66 });
		// 永続化できなかったため、再起動後は成功した旧座標から再移行できる。
		vi.resetModules();
		mocks.api.mockResolvedValue({ floatingX: 7, floatingY: 8 });
		const reloaded = await import('./mascot-store.js');
		expect(reloaded.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		await reloaded.loadDisplaySettings();
		expect(reloaded.displaySettings.value).toMatchObject({ floatingX: 7, floatingY: 8 });
	});

	test('ドラッグは端末位置だけを整数で保存し、registry へ送信しない', async () => {
		mocks.api.mockResolvedValue({ tellNotifications: false });
		const store = await import('./mascot-store.js');
		await store.loadDisplaySettings();
		expect(mocks.api).toHaveBeenCalledWith('i/registry/get', expect.anything());
		mocks.api.mockClear();
		await store.saveFloatingPosition(25.2, 31.8);
		expect(store.displaySettings.value).toMatchObject({ floatingX: 25, floatingY: 32, tellNotifications: false });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 25, floatingY: 32 });
		expect(mocks.api).not.toHaveBeenCalled();
	});

	test('通常の設定保存は古い引数の座標を採用せず、送信データからも除外する', async () => {
		mocks.api.mockResolvedValue({ floatingX: 12, floatingY: 23 });
		const store = await import('./mascot-store.js');
		await store.loadDisplaySettings();
		const staleSettings = { ...store.displaySettings.value, floatingOpacity: 0.5 };
		await store.saveFloatingPosition(100, 200);
		mocks.api.mockClear();
		await store.saveDisplaySettings(staleSettings);
		const expectedShared = { ...store.defaultDisplaySettings, floatingOpacity: 0.5 } as Partial<typeof store.defaultDisplaySettings>;
		delete expectedShared.floatingX;
		delete expectedShared.floatingY;
		expect(mocks.api).toHaveBeenCalledExactlyOnceWith('i/registry/set', { key: 'displaySettings', value: expectedShared, scope: ['client', 'hataMascot'] });
		expect(store.displaySettings.value).toMatchObject({ floatingX: 100, floatingY: 200, floatingOpacity: 0.5 });
		expect(staleSettings).toMatchObject({ floatingX: 12, floatingY: 23 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 100, floatingY: 200 });
	});

	test('未移行で設定を保存するときも引数の座標を端末へ取り込まない', async () => {
		mocks.api.mockResolvedValue(undefined);
		const store = await import('./mascot-store.js');
		await store.saveDisplaySettings({ ...store.defaultDisplaySettings, floatingX: 400, floatingY: 300, floatingFlip: true });
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1, floatingFlip: true });
		expect(values.has(positionKey)).toBe(false);
		expect(mocks.api.mock.calls[0][1].value).not.toHaveProperty('floatingX');
		expect(mocks.api.mock.calls[0][1].value).not.toHaveProperty('floatingY');
	});

	test.each(['success', 'failure'] as const)('読み込み中のドラッグは後続の応答 %s で巻き戻らない', async result => {
		const response = deferred<object>();
		mocks.api.mockReturnValue(response.promise);
		const store = await import('./mascot-store.js');
		const loading = store.loadDisplaySettings();
		await store.saveFloatingPosition(100, 200);
		if (result === 'success') response.resolve({ floatingX: 3, floatingY: 4 });
		else response.reject(new Error('offline'));
		await loading;
		expect(store.displaySettings.value).toMatchObject({ floatingX: 100, floatingY: 200 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 100, floatingY: 200 });
	});

	test('複数箇所から同時に読み込んでも、移行後の座標は再移行されない', async () => {
		const earlier = deferred<object>();
		const later = deferred<object>();
		mocks.api.mockReturnValueOnce(earlier.promise).mockReturnValueOnce(later.promise);
		const store = await import('./mascot-store.js');
		const firstLoad = store.loadDisplaySettings();
		const secondLoad = store.loadDisplaySettings();
		later.resolve({ floatingX: 80, floatingY: 90 });
		await secondLoad;
		earlier.resolve({ floatingX: 10, floatingY: 20 });
		await firstLoad;
		expect(store.displaySettings.value).toMatchObject({ floatingX: 80, floatingY: 90 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 80, floatingY: 90 });
	});

	test('同じブラウザの別タブが先に保存した位置を、遅れた初回移行で上書きしない', async () => {
		const tabA = await import('./mascot-store.js');
		vi.resetModules();
		const tabB = await import('./mascot-store.js');
		expect(tabA.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		expect(tabB.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		const delayedResponse = deferred<object>();
		mocks.api.mockReturnValueOnce(delayedResponse.promise).mockResolvedValueOnce({ floatingX: 10, floatingY: 20 });
		const loadingB = tabB.loadDisplaySettings();
		await tabA.loadDisplaySettings();
		await tabA.saveFloatingPosition(100, 200);
		delayedResponse.resolve({ floatingX: 10, floatingY: 20 });
		await loadingB;
		expect(tabB.displaySettings.value).toMatchObject({ floatingX: 100, floatingY: 200 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 100, floatingY: 200 });
		expect(mocks.storage.setItem.mock.calls.filter(([key]) => key === positionKey)).toEqual([
			[positionKey, JSON.stringify({ floatingX: 10, floatingY: 20 })],
			[positionKey, JSON.stringify({ floatingX: 100, floatingY: 200 })],
		]);
	});

	test('書込失敗後は保存領域の旧値よりセッションの位置を優先し、書込回復後は他タブの変更を読める', async () => {
		values.set(positionKey, JSON.stringify({ floatingX: 10, floatingY: 20 }));
		mocks.api.mockResolvedValue({ floatingX: 1, floatingY: 2 });
		const store = await import('./mascot-store.js');
		mocks.storage.setItem.mockImplementation((key: string, value: string) => {
			if (key === positionKey) throw new Error('quota');
			values.set(key, value);
		});
		await store.saveFloatingPosition(100, 200);
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 100, floatingY: 200 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 10, floatingY: 20 });
		useStorage(values);
		await store.saveFloatingPosition(300, 400);
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 300, floatingY: 400 });
		values.set(positionKey, JSON.stringify({ floatingX: 500, floatingY: 600 }));
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 500, floatingY: 600 });
	});

	test('同じ端末でもアカウントを切り替えると、それぞれの保存位置を使う', async () => {
		mocks.api.mockResolvedValue({});
		const store = await import('./mascot-store.js');
		await store.saveFloatingPosition(10, 20);
		mocks.account = { id: 'account-b' };
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		await store.saveFloatingPosition(30, 40);
		mocks.account = { id: 'account-a' };
		await store.loadDisplaySettings();
		expect(store.displaySettings.value).toMatchObject({ floatingX: 10, floatingY: 20 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 10, floatingY: 20 });
		expect(JSON.parse(values.get('hataMascotPosition:account-b')!)).toEqual({ floatingX: 30, floatingY: 40 });
	});

	test('切り替え前のアカウントの遅れた応答を、新しいアカウントへ適用しない', async () => {
		const oldResponse = deferred<object>();
		mocks.api.mockReturnValueOnce(oldResponse.promise).mockResolvedValueOnce({ floatingX: 60, floatingY: 70, tellBirthday: false });
		const store = await import('./mascot-store.js');
		const oldLoad = store.loadDisplaySettings();
		mocks.account = { id: 'account-b' };
		await store.loadDisplaySettings();
		oldResponse.resolve({ floatingX: 10, floatingY: 20, tellBirthday: true });
		await oldLoad;
		expect(store.displaySettings.value).toMatchObject({ floatingX: 60, floatingY: 70, tellBirthday: false });
		expect(values.has(positionKey)).toBe(false);
		expect(JSON.parse(values.get('hataMascotPosition:account-b')!)).toEqual({ floatingX: 60, floatingY: 70 });
	});

	test('同じアカウントの二端末は別位置を保持し、再読込や通信失敗でも混ざらない', async () => {
		const deviceA = values;
		const deviceB = new Map<string, string>();
		const registry = { floatingX: 10, floatingY: 20, floatingFlip: true };
		mocks.api.mockResolvedValue(registry);
		const first = await import('./mascot-store.js');
		await first.loadDisplaySettings();
		await first.saveFloatingPosition(100, 200);
		useStorage(deviceB);
		vi.resetModules();
		const second = await import('./mascot-store.js');
		await second.loadDisplaySettings();
		expect(second.displaySettings.value).toMatchObject({ floatingX: 10, floatingY: 20 });
		await second.saveFloatingPosition(30, 40);
		expect(JSON.parse(deviceA.get(positionKey)!)).toEqual({ floatingX: 100, floatingY: 200 });
		expect(JSON.parse(deviceB.get(positionKey)!)).toEqual({ floatingX: 30, floatingY: 40 });
		expect(mocks.api.mock.calls.every(([endpoint]) => endpoint === 'i/registry/get')).toBe(true);
		useStorage(deviceA);
		vi.resetModules();
		mocks.api.mockRejectedValue(new Error('offline'));
		const reloadedA = await import('./mascot-store.js');
		await reloadedA.loadDisplaySettings();
		expect(reloadedA.displaySettings.value).toMatchObject({ floatingX: 100, floatingY: 200 });
	});

	test('不正なドラッグ座標で保存済みの位置を壊さず、未配置への戻しは保存する', async () => {
		const store = await import('./mascot-store.js');
		await store.saveFloatingPosition(10, 20);
		for (const [x, y] of [[NaN, 20], [10, Infinity], [-1, 20], [10, -5]]) {
			await store.saveFloatingPosition(x, y);
			expect(store.displaySettings.value).toMatchObject({ floatingX: 10, floatingY: 20 });
			expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 10, floatingY: 20 });
		}
		await store.saveFloatingPosition(-1, -1);
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: -1, floatingY: -1 });
	});

	test('未ログイン時は他アカウントの位置を読まず、位置や設定を送信しない', async () => {
		values.set(positionKey, JSON.stringify({ floatingX: 50, floatingY: 60 }));
		mocks.account = null;
		const store = await import('./mascot-store.js');
		await store.loadDisplaySettings();
		await store.saveFloatingPosition(10, 20);
		await store.saveDisplaySettings({ ...store.defaultDisplaySettings, floatingX: 90, floatingY: 100 });
		expect(store.displaySettings.value).toMatchObject({ floatingX: -1, floatingY: -1 });
		expect(JSON.parse(values.get(positionKey)!)).toEqual({ floatingX: 50, floatingY: 60 });
		expect(mocks.api).not.toHaveBeenCalled();
		expect(mocks.storage.setItem.mock.calls.some(([key]) => key.startsWith('hataMascotPosition:'))).toBe(false);
	});
});
