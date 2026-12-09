/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import lightTheme from '@@/themes/l-cherrypick.json5';
import defaultDarkTheme from '@@/themes/d-cherrypick.json5';
import type { Theme } from '@/theme.js';
import { resolveThemeProps } from '@/theme.js';
import { globalEvents } from '@/events.js';
import { miLocalStorage } from '@/local-storage.js';
import { darkBaseVars } from './dark-base.js';
import { applyDarkDocument } from './dark-document.js';

vi.mock('@/i18n.js', () => ({ i18n: { ts: {} }, updateI18n: vi.fn() }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const root = window.document.documentElement;
const dark = darkBaseVars();
const darkThemeColor = String(resolveThemeProps(defaultDarkTheme as Theme)['htmlThemeColor']);

/** applyTheme（applyThemeInternal）と同じ書き方で、利用者のテーマを html に書く（persist はしない） */
function writeUserTheme(theme: Theme) {
	const scheme = theme.base === 'dark' ? 'dark' : 'light';
	const props = resolveThemeProps(theme);
	root.dataset.colorScheme = scheme;
	for (const [k, v] of Object.entries(props)) root.style.setProperty(`--MI_THEME-${k}`, v.toString());
	root.style.setProperty('color-scheme', scheme);
	window.document.head.querySelector('meta[name="theme-color"]')?.setAttribute('content', props['htmlThemeColor']);
	globalEvents.emit('themeChanging');
}

function expectDark() {
	expect(root.dataset.colorScheme).toBe('dark');
	for (const [k, v] of Object.entries(dark)) expect(root.style.getPropertyValue(k)).toBe(v);
	expect(root.style.getPropertyValue('color-scheme')).toBe('dark');
	expect(window.document.head.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(darkThemeColor);
}

function expectUser(theme: Theme) {
	const props = resolveThemeProps(theme);
	expect(root.dataset.colorScheme).toBe('light');
	for (const [k, v] of Object.entries(props)) expect(root.style.getPropertyValue(`--MI_THEME-${k}`)).toBe(v.toString());
	expect(root.style.getPropertyValue('color-scheme')).toBe('light');
	expect(window.document.head.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(props['htmlThemeColor']);
}

describe('applyDarkDocument', () => {
	let meta: HTMLMetaElement;
	let release: (() => void) | null = null;
	const light = lightTheme as Theme;

	beforeEach(() => {
		meta = window.document.createElement('meta');
		meta.setAttribute('name', 'theme-color');
		window.document.head.append(meta);
		writeUserTheme(light);
		miLocalStorage.setItem('theme', 'USER-THEME');
		miLocalStorage.setItem('themeId', 'user-id');
		miLocalStorage.setItem('colorScheme', 'light');
	});
	afterEach(() => {
		release?.();
		release = null;
		meta.remove();
		delete root.dataset.colorScheme;
		root.style.cssText = '';
		miLocalStorage.removeItem('theme');
		miLocalStorage.removeItem('themeId');
		miLocalStorage.removeItem('colorScheme');
	});

	test('当てると html が暗いテーマになり、miLocalStorage の theme 系は変わらない', () => {
		release = applyDarkDocument();
		expectDark();
		expect(miLocalStorage.getItem('theme')).toBe('USER-THEME');
		expect(miLocalStorage.getItem('themeId')).toBe('user-id');
		expect(miLocalStorage.getItem('colorScheme')).toBe('light');
	});

	test('利用者のテーマが書き直されたら、すぐ暗いテーマに戻る', () => {
		release = applyDarkDocument();
		writeUserTheme(light);
		expectDark();
	});

	test('外すと、UI V の間に替わった最後の利用者の値に戻り、そのあとの themeChanging には暗くしない', () => {
		release = applyDarkDocument();
		const other: Theme = { ...light, id: 'other', props: { ...light.props, accent: '#ff0000' } };
		writeUserTheme(other);
		expectDark();
		release();
		release = null;
		expectUser(other);
		expect(root.style.getPropertyValue('--MI_THEME-accent')).not.toBe(dark['--MI_THEME-accent']);
		globalEvents.emit('themeChanging');
		expect(root.dataset.colorScheme).toBe('light');
	});

	test('外すと、当てる前の値に戻る（利用者が替えなかったとき）', () => {
		release = applyDarkDocument();
		release();
		release = null;
		expectUser(light);
	});

	test('ほかの themeChanging の聞き手は、暗い値が当たった状態で呼ばれ、自分では回り続けない', () => {
		release = applyDarkDocument();
		const seen: string[] = [];
		const listener = () => { seen.push(`${root.dataset.colorScheme}/${root.style.getPropertyValue('--MI_THEME-panel')}`); };
		globalEvents.on('themeChanging', listener);
		try {
			writeUserTheme(light);
			// 利用者の値で 1 回（その場で）、暗くしたあとの知らせ直しで 1 回。無限には回らない
			expect(seen).toHaveLength(2);
			expect(seen[seen.length - 1]).toBe(`dark/${dark['--MI_THEME-panel']}`);
		} finally {
			globalEvents.off('themeChanging', listener);
		}
	});
});
