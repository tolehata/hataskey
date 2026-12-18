/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import JSON5 from 'json5';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import type { Theme } from '@/theme.js';

const moved = vi.hoisted(() => ({ value: false }));
const store = vi.hoisted(() => ({ themes: [] as unknown[], lightTheme: null as unknown, darkTheme: null as unknown }));
vi.mock('@/theme/theme-moved.js', () => ({ themeMoved: moved, themeMovedView: { get value() { return moved.value; } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: () => new Promise(() => undefined) }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/preferences.js', () => ({
	prefer: {
		s: store,
		r: { themes: { value: store.themes } },
		commit: (k: keyof typeof store, v: never) => { store[k] = v; },
	},
}));

const { admitTheme, commitSchemeTheme, installThemeCode } = await import('./theme-entry.js');
const { addTheme, installTheme } = await import('@/theme.js');
const { isHataTheme } = await import('./hata-theme.js');

const someTheme = { id: 'mine', name: 'mine', author: 'x', base: 'dark', props: { accent: '#ff8800' } } as Theme;
const moon = rosepineMoon as Theme;
const code = JSON5.stringify(moon);

beforeEach(() => {
	moved.value = false;
	Object.assign(store, { themes: [], lightTheme: null, darkTheme: null });
});

describe('before moving', () => {
	test('leaves everything as is before moving', async () => {
		expect(admitTheme(moon)).toBe(moon);
		commitSchemeTheme('dark', moon);
		expect(store.darkTheme).toBe(moon);
		expect(store.themes).toEqual([]);
		await addTheme(someTheme);
		expect(store.themes).toEqual([someTheme]);
		const other = JSON5.stringify({ ...moon, id: 'other' });
		const installed = await installThemeCode(other);
		expect(installed.id).toBe('other');
		expect(isHataTheme(installed)).toBe(false);
		await expect(installThemeCode(other)).rejects.toThrow('already installed');
		// 組み込みのテーマと同じ id は、今までどおり入れられない
		await expect(installThemeCode(code)).rejects.toThrow('builtin theme');
	});
});

describe('after moving', () => {
	beforeEach(() => { moved.value = true; });

	test('converts at every entry after moving', async () => {
		commitSchemeTheme('dark', moon);
		expect(isHataTheme(store.darkTheme as Theme)).toBe(true);
		expect((store.darkTheme as Theme).id).toBe('moved-' + moon.id);
		await addTheme(someTheme);
		const t = await installThemeCode(JSON5.stringify({ ...moon, id: 'other' }));
		expect(t.id).toBe('moved-other');
		const ids = (store.themes as Theme[]).map(x => x.id);
		expect(ids).toEqual(['moved-' + moon.id, 'moved-mine', 'moved-other']);
		expect((store.themes as Theme[]).every(x => isHataTheme(x))).toBe(true);
	});

	test('installing the same Misskey file twice keeps one', async () => {
		await installThemeCode(code);
		await installThemeCode(code);
		await installTheme(code);
		expect((store.themes as Theme[]).map(x => x.id)).toEqual(['moved-' + moon.id]);
	});

	test('a Hataskey built-in theme is not added to the list', async () => {
		const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
		commitSchemeTheme('light', hataBuiltinTheme('sakura'));
		expect((store.lightTheme as Theme).id).toBe('hata-sakura');
		expect(store.themes).toEqual([]);
	});

	test('clearing a side stays null', () => {
		commitSchemeTheme('dark', null);
		expect(store.darkTheme).toBeNull();
	});
});

describe('choices on the old theme page', () => {
	test('after moving, only Hataskey themes are listed', async () => {
		const { builtinThemeChoices, listedThemes } = await import('./theme-entry.js');
		const { getBuiltinThemes } = await import('@/theme.js');
		const { toMovedTheme } = await import('./theme-admit.js');
		const misskey = await getBuiltinThemes();
		const mine = [someTheme, toMovedTheme(moon)];
		expect(builtinThemeChoices(misskey)).toBe(misskey);
		expect(listedThemes(mine)).toBe(mine);

		moved.value = true;
		const builtins = builtinThemeChoices(misskey);
		expect(builtins.length).toBe(24);
		expect(builtins.every(t => isHataTheme(t) && t.id.startsWith('hata-'))).toBe(true);
		expect(listedThemes(mine).map(t => t.id)).toEqual(['moved-' + moon.id]);
	});
});

describe('saving from the theme editor', () => {
	test('theme-editor saves converted', async () => {
		const { saveNewTheme } = await import('./theme-entry.js');
		moved.value = true;
		const edited = { ...someTheme, id: 'new1', name: 'new' };
		const saved = await saveNewTheme(edited, 'dark');
		expect(isHataTheme(store.darkTheme as Theme)).toBe(true);
		expect((store.darkTheme as Theme).id).toBe('moved-new1');
		expect(saved).toBe(store.darkTheme);
		expect((store.themes as Theme[]).map(t => t.id)).toEqual(['moved-new1']);
	});

	test('before moving it saves as is', async () => {
		const { saveNewTheme } = await import('./theme-entry.js');
		const edited = { ...someTheme, id: 'new2', name: 'new' };
		await saveNewTheme(edited, 'light');
		expect((store.lightTheme as Theme).id).toBe('new2');
		expect(isHataTheme(store.lightTheme as Theme)).toBe(false);
		expect((store.themes as Theme[]).map(t => t.id)).toEqual(['new2']);
	});
});

describe('previewTheme', () => {
	test('a preview after moving shows the converted theme', async () => {
		const { previewTheme } = await import('@/theme.js');
		moved.value = true;
		previewTheme(JSON5.stringify({ ...someTheme, id: 'p1' }));
		expect(window.document.documentElement.style.getPropertyValue('--hl-bg')).not.toBe('');
	});
});
