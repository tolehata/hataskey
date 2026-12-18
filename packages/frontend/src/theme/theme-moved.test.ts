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
		expect(JSON.parse(window.localStorage.getItem('themeMoved')!)).toEqual({ userId: 'u1', version: 1, at: '2026-12-19T00:00:00.000Z' });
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
	test('a broken registry value clears to false', async () => {
		api.mockResolvedValue({ version: 9 });
		const { themeMoved, refreshThemeMoved } = await load();
		expect(await refreshThemeMoved()).toBe(false);
		expect(themeMoved.value).toBe(false);
	});
});
