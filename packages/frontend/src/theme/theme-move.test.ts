/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import rosepineDawn from '@@/themes/l-rosepinedawn.json5';
import dCherrypick from '@@/themes/d-cherrypick.json5';
import type { Theme } from '@/theme.js';

const calls = vi.hoisted(() => [] as string[]);
const registry = vi.hoisted(() => ({ values: {} as Record<string, unknown>, failSet: null as string | null }));
const store = vi.hoisted(() => ({ themes: [] as unknown[], lightTheme: null as unknown, darkTheme: null as unknown, themeReadableFix: true, failCommit: null as string | null, failCloud: null as string | null }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1' } }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: vi.fn(async (endpoint: string, params: { scope: string[]; key: string; value?: unknown }) => {
		const k = `${params.scope.join('/')}:${params.key}`;
		if (endpoint === 'i/registry/set') {
			calls.push(`set ${k}`);
			if (params.key === 'themeMoveClaim' && registry.values['client/hataskey:themeMoved']) throw new Error('SETTINGS_CONFLICT');
			if (registry.failSet === k) throw new Error('network');
			registry.values[k] = params.value;
			return undefined;
		}
		if (!(k in registry.values)) throw Object.assign(new Error('missing'), { code: 'NO_SUCH_KEY' });
		return registry.values[k];
	}),
}));
vi.mock('@/preferences.js', () => ({
	prefer: {
		s: store,
		r: { themes: { value: [] } },
		commit: (k: 'themes' | 'lightTheme' | 'darkTheme' | 'themeReadableFix', v: never) => {
			calls.push(`commit ${k}`);
			if (store.failCommit === k) { store.failCommit = null; throw new Error('quota'); }
			store[k] = v;
			// 端末間で同期する設定は、クラウドへの書き込みの Promise を返す
			if (store.failCloud === k) { store.failCloud = null; return Promise.reject(new Error('cloud')); }
			return k === 'themes' ? Promise.resolve() : undefined;
		},
	},
}));

const { runThemeMove, themeMoveCandidates } = await import('./theme-move.js');
const { themeMoved, themeMovedMeta } = await import('./theme-moved.js');
const { isHataTheme } = await import('./hata-theme.js');
const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');

const moon = rosepineMoon as Theme;
const dawn = rosepineDawn as Theme;
const mine = { id: 'mine', name: 'mine', author: 'x', base: 'dark', props: { accent: '#ff8800' } } as Theme;
const extra1 = { ...mine, id: 'extra1' };
const extra2 = { ...mine, id: 'extra2', base: 'light' as const };

beforeEach(() => {
	calls.length = 0;
	registry.values = { 'client/hatagoes:look': { theme: 'koke', chosenAt: 'x' } };
	registry.failSet = null;
	Object.assign(store, { themes: [mine, hataBuiltinTheme('night')], lightTheme: dawn, darkTheme: moon, themeReadableFix: true, failCommit: null, failCloud: null });
	themeMovedMeta.value = null;
	window.localStorage.clear();
});

const sel = () => ({ light: dawn, dark: moon, more: [extra1, extra2], fix: true });

describe('runThemeMove', () => {
	test('writes the backup first and the flag last', async () => {
		await runThemeMove(sel());
		expect(calls[0]).toBe('set client/hataskey:themeMoveClaim');
		expect(calls[1]).toBe('set client/hataskey:themeBeforeMove');
		expect(calls.at(-1)).toBe('set client/hataskey:themeMoved');
		expect(calls.slice(2, -1).every(c => c.startsWith('commit '))).toBe(true);
		const backup = registry.values['client/hataskey:themeBeforeMove'] as Record<string, unknown>;
		expect(backup.version).toBe(1);
		expect(backup.lightTheme).toEqual(dawn);
		expect(backup.darkTheme).toEqual(moon);
		expect(backup.themes).toEqual([mine, hataBuiltinTheme('night')]);
		expect(backup.look).toEqual({ theme: 'koke', chosenAt: 'x' });
		expect(themeMoved.value).toBe(true);
	});

	test('converts selected and added themes', async () => {
		const result = await runThemeMove(sel());
		const ids = (store.themes as Theme[]).map(t => t.id);
		expect(ids).toEqual(['moved-mine', 'hata-night', 'moved-extra1', 'moved-extra2', 'moved-' + dawn.id, 'moved-' + moon.id]);
		expect((store.themes as Theme[]).every(t => isHataTheme(t))).toBe(true);
		expect((store.lightTheme as Theme).id).toBe('moved-' + dawn.id);
		expect((store.darkTheme as Theme).id).toBe('moved-' + moon.id);
		expect(result.light).toBe(store.lightTheme);
		expect(result.count).toBe(6);
	});

	test('a Hataskey built-in choice is not added to the list', async () => {
		await runThemeMove({ ...sel(), light: hataBuiltinTheme('sakura'), more: [] });
		expect((store.lightTheme as Theme).id).toBe('hata-sakura');
		expect((store.themes as Theme[]).map(t => t.id)).not.toContain('hata-sakura');
	});

	test('rolls back when saving fails before the flag', async () => {
		store.failCommit = 'darkTheme';
		await expect(runThemeMove(sel())).rejects.toThrow('quota');
		expect(store.themes).toEqual([mine, hataBuiltinTheme('night')]);
		expect(store.lightTheme).toBe(dawn);
		expect(store.darkTheme).toBe(moon);
		expect(registry.values['client/hataskey:themeMoved']).toBeUndefined();
		expect(themeMoved.value).toBe(false);
		await runThemeMove(sel());
		expect(themeMoved.value).toBe(true);
	});

	test('does nothing when the backup cannot be written', async () => {
		registry.failSet = 'client/hataskey:themeBeforeMove';
		await expect(runThemeMove(sel())).rejects.toThrow('network');
		expect(calls.filter(c => c.startsWith('commit '))).toEqual([]);
		expect(themeMoved.value).toBe(false);
	});

	test('does not lock and rolls back when the flag write fails', async () => {
		registry.failSet = 'client/hataskey:themeMoved';
		await expect(runThemeMove(sel())).rejects.toThrow('network');
		// テーマは引き継ぐ前と同じに戻る（元の Misskey のテーマが一覧から消えない）
		expect(store.themes).toEqual([mine, hataBuiltinTheme('night')]);
		expect(store.darkTheme).toBe(moon);
		expect(themeMoved.value).toBe(false);
		registry.failSet = null;
		await runThemeMove(sel());
		expect(themeMoved.value).toBe(true);
	});

	test('rolls back when the synced write fails, and does not write the flag', async () => {
		store.failCloud = 'themes';
		await expect(runThemeMove(sel())).rejects.toThrow('cloud');
		expect(store.themes).toEqual([mine, hataBuiltinTheme('night')]);
		expect(store.lightTheme).toBe(dawn);
		expect(registry.values['client/hataskey:themeMoved']).toBeUndefined();
		expect(themeMoved.value).toBe(false);
	});

	test('saves the readable fix chosen in the wizard', async () => {
		await runThemeMove({ ...sel(), fix: false });
		expect(store.themeReadableFix).toBe(false);
	});

	test('restores readable fix after a failed move', async () => {
		registry.failSet = 'client/hataskey:themeMoved';
		store.themeReadableFix = true;
		await expect(runThemeMove({ ...sel(), fix: false })).rejects.toThrow('network');
		expect(store.themeReadableFix).toBe(true);
	});

	test('running twice adds nothing', async () => {
		await runThemeMove(sel());
		const count = store.themes.length;
		await expect(runThemeMove(sel())).rejects.toThrow('SETTINGS_CONFLICT');
		expect(store.themes.length).toBe(count);
	});

	test('the backup keeps what was there before the first move', async () => {
		registry.failSet = 'client/hataskey:themeMoved';
		await expect(runThemeMove(sel())).rejects.toThrow('network');
		registry.failSet = null;
		store.darkTheme = null;
		await runThemeMove(sel());
		const backup = registry.values['client/hataskey:themeBeforeMove'] as Record<string, unknown>;
		expect(backup.darkTheme).toEqual(moon);
	});
});

describe('themeMoveCandidates', () => {
	test('candidates', () => {
		const dark = themeMoveCandidates('dark', 'koke');
		expect(dark.current).toBe(moon);
		expect(dark.near).toHaveLength(3);
		expect(dark.hatask).toBe(hataBuiltinTheme('koke').base === 'dark' ? 'koke' : null);
		expect(themeMoveCandidates('dark', 'neon').hatask).toBe('neon');
		const light = themeMoveCandidates('light', 'neon');
		expect(light.hatask).toBeNull();
		expect(light.current).toBe(dawn);
	});

	test('with nothing saved, current is the default for that side', () => {
		Object.assign(store, { lightTheme: null, darkTheme: null });
		expect(themeMoveCandidates('dark', null).current.id).toBe((dCherrypick as Theme).id);
		expect(themeMoveCandidates('dark', null).hatask).toBeNull();
	});
});
