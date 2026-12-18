/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import lCherrypick from '@@/themes/l-cherrypick.json5';
import dCherrypick from '@@/themes/d-cherrypick.json5';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import lSprout from '@@/themes/l-sprout.json5';
import type { Theme } from '@/theme.js';

const inst = vi.hoisted(() => ({ defaultLightTheme: null as string | null, defaultDarkTheme: null as string | null }));
vi.mock('@/instance.js', () => ({ instance: inst }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const { builtinDefaultTheme, effectiveTheme, serverDefaultTheme } = await import('./theme-defaults.js');
const { isHataTheme } = await import('./hata-theme.js');

beforeEach(() => {
	inst.defaultLightTheme = null;
	inst.defaultDarkTheme = null;
});

const someTheme = { id: 'mine', name: 'mine', author: 'x', base: 'dark', props: { accent: '#ff8800' } } as Theme;

describe('builtinDefaultTheme', () => {
	test('builtin defaults', () => {
		expect(builtinDefaultTheme('light', false).id).toBe((lCherrypick as Theme).id);
		expect(builtinDefaultTheme('dark', false).id).toBe((dCherrypick as Theme).id);
		expect(builtinDefaultTheme('light', true).id).toBe('hata-sprout');
		expect(builtinDefaultTheme('dark', true).id).toBe('hata-firefly');
	});
});

describe('serverDefaultTheme', () => {
	test('reads JSON5 from the instance', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		expect(serverDefaultTheme('dark')?.id).toBe((rosepineMoon as Theme).id);
		expect(serverDefaultTheme('light')).toBeNull();
	});
	test('broken server default gives null', () => {
		for (const v of ['{', '{ id: 1 }', "{ id: 'a', name: 'b', base: 'x', props: {} }", '']) {
			inst.defaultLightTheme = v;
			expect(serverDefaultTheme('light')).toBeNull();
		}
	});
});

describe('effectiveTheme', () => {
	test('safe mode ignores own theme', () => {
		expect(effectiveTheme('dark', { safeMode: true, moved: true, own: someTheme }).id).toBe((dCherrypick as Theme).id);
		expect(effectiveTheme('light', { safeMode: true, moved: false, own: someTheme }).id).toBe((lCherrypick as Theme).id);
	});
	test('own theme wins, as it is before moving', () => {
		expect(effectiveTheme('dark', { safeMode: false, moved: false, own: someTheme })).toBe(someTheme);
	});
	test('moved user gets own Misskey theme converted', () => {
		const t = effectiveTheme('dark', { safeMode: false, moved: true, own: someTheme });
		expect(isHataTheme(t)).toBe(true);
		expect(t.id).toBe('mine');
		// 同じテーマなら同じものを返す（作り直さない）
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: someTheme })).toBe(t);
	});
	test('moved user with the old sprout theme gets the Hataskey sprout', () => {
		expect(effectiveTheme('light', { safeMode: false, moved: true, own: lSprout as Theme }).id).toBe('hata-sprout');
	});
	test('server default before moving', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		const t = effectiveTheme('dark', { safeMode: false, moved: false, own: null });
		expect(t.id).toBe((rosepineMoon as Theme).id);
		expect(isHataTheme(t)).toBe(false);
	});
	test('moved user gets converted server default', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		const t = effectiveTheme('dark', { safeMode: false, moved: true, own: null });
		expect(t.id).toBe((rosepineMoon as Theme).id);
		expect(isHataTheme(t)).toBe(true);
	});
	test('broken server default falls back', () => {
		inst.defaultDarkTheme = '{';
		expect(effectiveTheme('dark', { safeMode: false, moved: false, own: null }).id).toBe((dCherrypick as Theme).id);
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: null }).id).toBe('hata-firefly');
	});
});
