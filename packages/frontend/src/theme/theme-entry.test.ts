/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import JSON5 from 'json5';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import type { Theme } from '@/theme.js';

const moved = vi.hoisted(() => ({ value: false }));
const autoMoved = vi.hoisted(() => ({ value: false }));
const store = vi.hoisted(() => ({ themes: [] as unknown[], lightTheme: null as unknown, darkTheme: null as unknown, themeReadableFix: true }));
const commitSpy = vi.hoisted(() => vi.fn((k: keyof typeof store, v: never) => { store[k] = v; }));
vi.mock('@/theme/theme-moved.js', () => ({ themeMoved: moved, isAutoMoved: autoMoved, themeMovedView: { get value() { return moved.value; } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: () => new Promise(() => undefined) }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/preferences.js', () => ({
	prefer: {
		s: store,
		r: { themes: { value: store.themes } },
		commit: commitSpy,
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
	autoMoved.value = false;
	commitSpy.mockClear();
	Object.assign(store, { themes: [], lightTheme: null, darkTheme: null, themeReadableFix: true });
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

describe('overwriting a theme', () => {
	test('overwrite keeps the id and replaces the content', async () => {
		const { overwriteTheme } = await import('./theme-entry.js');
		const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
		const u1 = { ...hataBuiltinTheme('sakura'), id: 'u1', name: 'mine' };
		const other = { ...u1, id: 'u2' };
		Object.assign(store, { themes: [u1, other], lightTheme: u1 });
		const next = { ...u1, name: 'changed', props: { accent: '#7a2bb0' } };
		const saved = await overwriteTheme(next);
		const themes = store.themes as Theme[];
		expect(themes.filter(t => t.id === 'u1')).toHaveLength(1);
		expect(themes.map(t => t.id)).toEqual(['u1', 'u2']);
		expect(themes[0].name).toBe('changed');
		expect((store.lightTheme as Theme).name).toBe('changed');
		expect(saved).not.toBe(next);
	});

	test('overwrite that flips light and dark leaves the other side', async () => {
		const { overwriteTheme } = await import('./theme-entry.js');
		const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
		const night = hataBuiltinTheme('night');
		const mine = { ...night, id: 'u1', name: 'mine' };
		Object.assign(store, { themes: [mine], lightTheme: null, darkTheme: mine });
		const saved = await overwriteTheme({ ...hataBuiltinTheme('sakura'), id: 'u1', name: 'mine' });
		expect(saved.base).toBe('light');
		expect(store.darkTheme).toBeNull();
		expect((store.themes as Theme[]).map(t => t.id)).toEqual(['u1']);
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

describe('the theme editor preview', () => {
	test('after moving, the theme being edited is shown converted', async () => {
		const { previewEditingTheme } = await import('@/theme.js');
		window.document.documentElement.removeAttribute('style');
		moved.value = true;
		previewEditingTheme({ ...someTheme, id: 'e1' });
		expect(window.document.documentElement.style.getPropertyValue('--hl-bg')).not.toBe('');
	});

	test('the editor previews through it', async () => {
		const { readFileSync } = await import('node:fs');
		const { resolve } = await import('node:path');
		const source = readFileSync(resolve('src/pages/theme-editor.vue'), 'utf8');
		expect(source).toContain('previewEditingTheme(theme.value)');
		expect(source).not.toMatch(/applyTheme\(theme\.value/);
	});

	test('applyTheme writes themeCssVars', async () => {
		const { applyTheme, themeCssVars } = await import('@/theme.js');
		const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
		window.document.documentElement.removeAttribute('style');
		moved.value = true;
		const t = { ...hataBuiltinTheme('sakura'), id: 'css1' };
		applyTheme(t, false);
		const vars = themeCssVars(t, { hl: true });
		expect(Object.keys(vars).some(k => k.startsWith('--MI_THEME-'))).toBe(true);
		expect(Object.keys(vars).some(k => k.startsWith('--hl-'))).toBe(true);
		for (const [k, v] of Object.entries(vars)) expect(window.document.documentElement.style.getPropertyValue(k), k).toBe(v);
		expect(Object.keys(themeCssVars(t, { hl: false })).some(k => k.startsWith('--hl-'))).toBe(false);
	});
});

describe('convertDeviceThemes', () => {
	test('converts synced and restored Misskey themes on a moved device', async () => {
		const { convertDeviceThemes } = await import('./theme-entry.js');
		const { getBuiltinThemes } = await import('@/theme.js');
		const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
		const dawn = (await getBuiltinThemes()).find(t => t.id !== moon.id && t.base === 'light')!;
		const night = hataBuiltinTheme('night');
		Object.assign(store, { themes: [someTheme, night], lightTheme: dawn, darkTheme: someTheme });
		moved.value = true;
		expect(convertDeviceThemes()).toBe(true);
		expect((store.lightTheme as Theme).id).toBe('moved-' + dawn.id);
		expect((store.darkTheme as Theme).id).toBe('moved-mine');
		// 一覧の元の位置を置き換え、一覧に無かった明るい側のテーマは足す
		expect((store.themes as Theme[]).map(t => t.id)).toEqual(['moved-mine', 'hata-night', 'moved-' + dawn.id]);
		expect((store.themes as Theme[]).every(t => isHataTheme(t))).toBe(true);
		expect(store.themes[1]).toBe(night);
	});

	test('does nothing before moving', async () => {
		const { convertDeviceThemes } = await import('./theme-entry.js');
		Object.assign(store, { themes: [someTheme], lightTheme: null, darkTheme: someTheme });
		expect(convertDeviceThemes()).toBe(false);
		expect(store.darkTheme).toBe(someTheme);
		expect(store.themes).toEqual([someTheme]);
	});

	test('second call changes nothing', async () => {
		const { convertDeviceThemes } = await import('./theme-entry.js');
		Object.assign(store, { themes: [someTheme, { ...someTheme, id: 'two' }], lightTheme: null, darkTheme: someTheme });
		moved.value = true;
		expect(convertDeviceThemes()).toBe(true);
		const after = { themes: store.themes, darkTheme: store.darkTheme };
		expect(convertDeviceThemes()).toBe(false);
		expect(store.themes).toBe(after.themes);
		expect(store.darkTheme).toBe(after.darkTheme);
	});

	test('converts with the readable fix setting', async () => {
		const { convertDeviceThemes } = await import('./theme-entry.js');
		const { toMovedTheme } = await import('./theme-admit.js');
		Object.assign(store, { themes: [someTheme], lightTheme: null, darkTheme: null, themeReadableFix: false });
		moved.value = true;
		convertDeviceThemes();
		expect(store.themes[0]).toBe(toMovedTheme(someTheme, { fix: false }));
	});

	test('two copies of the same theme become one', async () => {
		const { convertDeviceThemes } = await import('./theme-entry.js');
		const { toMovedTheme } = await import('./theme-admit.js');
		Object.assign(store, { themes: [someTheme, toMovedTheme(someTheme)], lightTheme: null, darkTheme: null });
		moved.value = true;
		convertDeviceThemes();
		expect((store.themes as Theme[]).map(t => t.id)).toEqual(['moved-mine']);
	});

	test('when auto-moved, leaves prefer.s.themes completely untouched and converts only lightTheme/darkTheme', async () => {
		const { convertDeviceThemes } = await import('./theme-entry.js');
		const { getBuiltinThemes, parseThemeCode } = await import('@/theme.js');
		const dawn = (await getBuiltinThemes()).find(t => t.id !== moon.id && t.base === 'light')!;
		const originalThemes = [someTheme];
		Object.assign(store, { themes: originalThemes, lightTheme: dawn, darkTheme: someTheme });
		moved.value = true;
		autoMoved.value = true;

		expect(convertDeviceThemes()).toBe(true);
		// 追加済みテーマは 1 文字も触らず、upsert もしない
		expect(store.themes).toBe(originalThemes);
		expect(store.themes).toEqual([someTheme]);
		expect(commitSpy.mock.calls.some(([k]) => k === 'themes')).toBe(false);
		expect((store.lightTheme as Theme).id).toBe('moved-' + dawn.id);
		expect((store.darkTheme as Theme).id).toBe('moved-mine');
		// 非表示の未変換テーマと同じ id のコードも parseThemeCode でプレビューできる
		expect(() => parseThemeCode(JSON5.stringify(someTheme))).not.toThrow();
	});
});
