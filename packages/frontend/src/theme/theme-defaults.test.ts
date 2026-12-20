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

const { builtinDefaultTheme, effectiveTheme, legacyServerDefaultTheme, serverDefaultTheme } = await import('./theme-defaults.js');
const { isHataTheme } = await import('./hata-theme.js');
const imports = { toMovedTheme: (await import('./theme-admit.js')).toMovedTheme };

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

describe('legacyServerDefaultTheme', () => {
	// 引き継ぐ前の人に保存する値は、変更前（JSON.parse）と同じ
	test('reads the code with JSON.parse, as before', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		expect(legacyServerDefaultTheme('dark')).toEqual(rosepineMoon);
		inst.defaultLightTheme = JSON.stringify({ id: 'no-base', name: 'x', kind: 'light', props: {} });
		expect(legacyServerDefaultTheme('light')).toEqual({ id: 'no-base', name: 'x', kind: 'light', props: {} });
	});
	test('JSON5-only or broken codes are not saved, as before', () => {
		for (const v of ["{ id: 'a', name: 'b', base: 'light', props: {} }", '{', '']) {
			inst.defaultLightTheme = v;
			expect(legacyServerDefaultTheme('light')).toBeNull();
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
		expect(t.id).toBe('moved-mine');
		// 同じテーマなら同じものを返す（作り直さない）
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: someTheme })).toBe(t);
	});
	test('moved user: the converted theme follows the readable fix setting', () => {
		const { toMovedTheme } = imports;
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: someTheme, fix: false })).toBe(toMovedTheme(someTheme, { fix: false }));
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: someTheme, fix: true })).toBe(toMovedTheme(someTheme, { fix: true }));
	});
	test('moved user with the old sprout theme gets the Hataskey sprout', () => {
		expect(effectiveTheme('light', { safeMode: false, moved: true, own: lSprout as Theme }).id).toBe('hata-sprout');
	});
	// 見直しの指摘（2026-12-19）：引き継ぐ前の人は今までどおり。サーバーの既定は、読み込んだあとに保存されて（legacyServerDefaultTheme）から当たる
	test('before moving, the server default is not applied until it is saved', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		const t = effectiveTheme('dark', { safeMode: false, moved: false, own: null });
		expect(t.id).toBe((dCherrypick as Theme).id);
		expect(isHataTheme(t)).toBe(false);
	});
	test('moved user: the converted server default is made once per code', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		const a = effectiveTheme('dark', { safeMode: false, moved: true, own: null });
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: null })).toBe(a);
		expect(serverDefaultTheme('dark')).toBe(serverDefaultTheme('dark'));
		inst.defaultDarkTheme = JSON.stringify({ ...rosepineMoon, id: 'other' });
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: null }).id).toBe('moved-other');
	});
	test('moved user gets converted server default', () => {
		inst.defaultDarkTheme = JSON.stringify(rosepineMoon);
		const t = effectiveTheme('dark', { safeMode: false, moved: true, own: null });
		expect(t.id).toBe('moved-' + (rosepineMoon as Theme).id);
		expect(isHataTheme(t)).toBe(true);
	});
	test('broken server default falls back', () => {
		inst.defaultDarkTheme = '{';
		expect(effectiveTheme('dark', { safeMode: false, moved: false, own: null }).id).toBe((dCherrypick as Theme).id);
		expect(effectiveTheme('dark', { safeMode: false, moved: true, own: null }).id).toBe('hata-firefly');
	});
});
