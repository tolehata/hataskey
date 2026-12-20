/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
const me = vi.hoisted(() => ({ value: { id: 'u1' } as { id: string } | null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/i.js', () => ({ get $i() { return me.value; } }));

async function load() {
	vi.resetModules();
	return await import('./theme-moved.js');
}

beforeEach(() => {
	window.localStorage.clear();
	api.mockReset();
	me.value = { id: 'u1' };
});

describe('normalizeThemeMoved', () => {
	test('reads version 1 only', async () => {
		const { normalizeThemeMoved } = await load();
		expect(normalizeThemeMoved({ version: 1, at: 'x' })).toEqual({ version: 1, at: 'x' });
		expect(normalizeThemeMoved({ version: 1, at: 'x', auto: true })).toEqual({ version: 1, at: 'x', auto: true });
		expect(normalizeThemeMoved({ version: 1, at: 'x', auto: 'yes' })).toEqual({ version: 1, at: 'x' });
		expect(normalizeThemeMoved({ version: 2, at: 'x' })).toBeNull();
		expect(normalizeThemeMoved({ version: 1 })).toBeNull();
		expect(normalizeThemeMoved(null)).toBeNull();
		expect(normalizeThemeMoved('x')).toBeNull();
	});
});

describe('themeMoved', () => {
	test('starts from the local copy of this account', async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u1', version: 1, at: 'x' }));
		const { themeMoved } = await load();
		expect(themeMoved.value).toBe(true);
	});
	test("ignores another account's copy", async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u2', version: 1, at: 'x' }));
		const { themeMoved } = await load();
		expect(themeMoved.value).toBe(false);
	});
	test('ignores a broken copy', async () => {
		window.localStorage.setItem('themeMoved', '{');
		const { themeMoved } = await load();
		expect(themeMoved.value).toBe(false);
	});
	test('is false when signed out', async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u1', version: 1, at: 'x' }));
		me.value = null;
		const { themeMoved, refreshThemeMoved } = await load();
		expect(themeMoved.value).toBe(false);
		expect(await refreshThemeMoved()).toBe(false);
		expect(api).not.toHaveBeenCalled();
	});
});

describe('refreshThemeMoved', () => {
	test('reads the registry and keeps a local copy', async () => {
		api.mockResolvedValue({ version: 1, at: '2026-12-19T00:00:00.000Z' });
		const { themeMoved, refreshThemeMoved, THEME_MOVED_SCOPE, THEME_MOVED_KEY } = await load();
		expect(await refreshThemeMoved()).toBe(true);
		expect(api).toHaveBeenCalledWith('i/registry/get', { scope: [...THEME_MOVED_SCOPE], key: THEME_MOVED_KEY });
		expect(themeMoved.value).toBe(true);
		expect(JSON.parse(window.localStorage.getItem('themeMoved')!)).toEqual({ u1: { version: 1, at: '2026-12-19T00:00:00.000Z' } });
	});
	test('network error keeps the local copy', async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u1', version: 1, at: 'x' }));
		api.mockRejectedValue(new Error('network'));
		const { themeMoved, refreshThemeMoved } = await load();
		expect(await refreshThemeMoved()).toBe(true);
		expect(themeMoved.value).toBe(true);
		expect(window.localStorage.getItem('themeMoved')).not.toBeNull();
	});
	test('NO_SUCH_KEY clears to false', async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u1', version: 1, at: 'x' }));
		api.mockRejectedValue({ code: 'NO_SUCH_KEY' });
		const { themeMoved, refreshThemeMoved } = await load();
		expect(await refreshThemeMoved()).toBe(false);
		expect(themeMoved.value).toBe(false);
		expect(window.localStorage.getItem('themeMoved')).toBeNull();
	});
	test('a broken registry value keeps local state as invalid', async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u1', version: 1, at: 'x' }));
		api.mockResolvedValue({ version: 9 });
		const { themeMoved, fetchThemeMovedStatus } = await load();
		expect(await fetchThemeMovedStatus()).toEqual({ status: 'invalid' });
		expect(themeMoved.value).toBe(true);
		expect(window.localStorage.getItem('themeMoved')).not.toBeNull();
	});
	test('fetchThemeMovedStatus distinguishes moved (auto), missing, error, invalid, signedOut', async () => {
		api.mockResolvedValueOnce({ version: 1, at: 't1', auto: true });
		const mod = await load();
		expect(await mod.fetchThemeMovedStatus()).toEqual({ status: 'moved', moved: { version: 1, at: 't1', auto: true } });
		expect(mod.themeMoved.value).toBe(true);
		expect(mod.isAutoMoved.value).toBe(true);
		expect(mod.themeMovedMeta.value).toEqual({ version: 1, at: 't1', auto: true });

		api.mockResolvedValueOnce({ version: 1, at: 't2' });
		expect(await mod.fetchThemeMovedStatus()).toEqual({ status: 'moved', moved: { version: 1, at: 't2' } });
		expect(mod.isAutoMoved.value).toBe(false);

		api.mockRejectedValueOnce(new Error('offline'));
		expect(await mod.fetchThemeMovedStatus()).toEqual({ status: 'error' });
		expect(mod.themeMoved.value).toBe(true);

		api.mockResolvedValueOnce({ version: 9 });
		expect(await mod.fetchThemeMovedStatus()).toEqual({ status: 'invalid' });
		expect(mod.themeMoved.value).toBe(true);

		api.mockRejectedValueOnce({ code: 'NO_SUCH_KEY' });
		expect(await mod.fetchThemeMovedStatus()).toEqual({ status: 'missing' });
		expect(mod.themeMoved.value).toBe(false);
		expect(mod.themeMovedMeta.value).toBeNull();
		expect(mod.isAutoMoved.value).toBe(false);

		me.value = null;
		expect(await mod.fetchThemeMovedStatus()).toEqual({ status: 'signedOut' });
	});
});

describe('writeThemeMoved', () => {
	test('印の保存後に応答だけ途切れたときは再取得して完了する', async () => {
		const { writeThemeMoved, themeMoved } = await load();
		const marker = { version: 1, at: 'a', auto: true } as const;
		api.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(marker);
		await writeThemeMoved(marker, 'owner');
		expect(themeMoved.value).toBe(true);
		expect(api.mock.calls[1][0]).toBe('i/registry/get');
	});
	test('keeps copies per account', async () => {
		api.mockResolvedValue(undefined);
		const first = await load();
		await first.writeThemeMoved({ version: 1, at: 'a' });
		expect(api).toHaveBeenCalledWith('i/registry/set', { scope: [...first.THEME_MOVED_SCOPE], key: first.THEME_MOVED_KEY, value: { version: 1, at: 'a' } });
		expect(first.themeMoved.value).toBe(true);

		me.value = { id: 'u2' };
		const second = await load();
		expect(second.themeMoved.value).toBe(false);

		me.value = { id: 'u1' };
		const third = await load();
		expect(third.themeMoved.value).toBe(true);
	});

	test('reads the old single copy', async () => {
		window.localStorage.setItem('themeMoved', JSON.stringify({ userId: 'u1', version: 1, at: 'x' }));
		api.mockResolvedValue(undefined);
		const first = await load();
		expect(first.themeMoved.value).toBe(true);
		me.value = { id: 'u2' };
		await (await load()).writeThemeMoved({ version: 1, at: 'b' });
		me.value = { id: 'u1' };
		expect((await load()).themeMoved.value).toBe(true);
	});

	test('does not write the flag when registry fails', async () => {
		api.mockRejectedValue(new Error('network'));
		const { writeThemeMoved, themeMoved } = await load();
		await expect(writeThemeMoved({ version: 1, at: 'a' })).rejects.toThrow('network');
		expect(themeMoved.value).toBe(false);
		expect(window.localStorage.getItem('themeMoved')).toBeNull();
	});
});

describe('themeMovedView', () => {
	test('is moved or trial', async () => {
		const { themeMovedView, themeMovedTrial, themeMovedMeta } = await load();
		expect(themeMovedView.value).toBe(false);
		themeMovedTrial.value = { light: {} as never, dark: {} as never };
		expect(themeMovedView.value).toBe(true);
		themeMovedTrial.value = null;
		themeMovedMeta.value = { version: 1, at: 'a' };
		expect(themeMovedView.value).toBe(true);
	});
});

describe('onThemeRegistryUpdated', () => {
	test('refreshes on registryUpdated', async () => {
		api.mockResolvedValue({ version: 1, at: 'z' });
		const { onThemeRegistryUpdated, themeMoved } = await load();
		onThemeRegistryUpdated({ scope: ['client', 'hatagoes'], key: 'themeMoved', value: null });
		onThemeRegistryUpdated({ scope: ['client', 'hataskey'], key: 'other', value: null });
		expect(api).not.toHaveBeenCalled();
		onThemeRegistryUpdated({ scope: ['client', 'hataskey'], key: 'themeMoved', value: { version: 1, at: 'z' } });
		await vi.waitFor(() => expect(themeMoved.value).toBe(true));
		expect(api).toHaveBeenCalledTimes(1);
	});
});
