/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import defaultDarkTheme from '@@/themes/d-cherrypick.json5';
import lightTheme from '@@/themes/l-cherrypick.json5';
import type { Theme } from '@/theme.js';
import { compile, resolveThemeProps } from '@/theme.js';
import { darkBaseVars, glassSkinClass } from './index.js';

vi.mock('@/i18n.js', () => ({ i18n: { ts: {} }, updateI18n: vi.fn() }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const expected = Object.fromEntries(
	Object.entries(resolveThemeProps(defaultDarkTheme as Theme)).map(([k, v]) => [`--MI_THEME-${k}`, v]),
);

describe('darkBaseVars', () => {
	afterEach(() => {
		document.documentElement.style.cssText = '';
	});

	test('本物の既定の暗いテーマが当たるときと同じ --MI_THEME-* を、全部同じ値で持つ', () => {
		const vars = darkBaseVars();

		expect(vars).toEqual(expected);
		// 取りこぼしがない: キーの集まりが compile の結果と同じ
		const compiledKeys = Object.keys(compile({
			...(defaultDarkTheme as Theme),
			props: resolveThemeProps(defaultDarkTheme as Theme),
		})).map(k => `--MI_THEME-${k}`).sort();
		expect(Object.keys(vars).sort()).toEqual(compiledKeys);
		expect(Object.keys(vars).length).toBeGreaterThan(50);
		expect(Object.keys(vars).every(k => k.startsWith('--MI_THEME-'))).toBe(true);
		expect(Object.values(vars).every(v => typeof v === 'string')).toBe(true);
	});

	test('本物の明るいテーマが当たっていても、値が変わらない（画面の変数を読まない）', () => {
		const before = darkBaseVars();
		const root = document.documentElement;
		root.dataset.colorScheme = 'light';
		for (const [k, v] of Object.entries(resolveThemeProps(lightTheme as Theme))) {
			root.style.setProperty(`--MI_THEME-${k}`, String(v));
		}

		expect(darkBaseVars()).toEqual(before);
		expect(darkBaseVars()).toEqual(expected);
		delete root.dataset.colorScheme;
	});

	test('呼ぶたびに別の入れ物を返す（受け取った側が書き換えても次に響かない）', () => {
		const a = darkBaseVars();
		a['--MI_THEME-bg'] = 'red';

		expect(darkBaseVars()['--MI_THEME-bg']).toBe(expected['--MI_THEME-bg']);
	});
});

describe('glassSkinClass', () => {
	test('板の入れ物に付ける固定のクラス名', () => {
		expect(glassSkinClass).toBe('v-glass-skin');
	});
});
