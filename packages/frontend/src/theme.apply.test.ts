/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import dCherrypick from '@@/themes/d-cherrypick.json5';
import type { Theme } from '@/theme.js';

const moved = vi.hoisted(() => ({ value: false }));
const trial = vi.hoisted(() => ({ value: null as object | null }));
vi.mock('@/theme/theme-moved.js', () => ({ themeMoved: moved, themeMovedView: { get value() { return moved.value || trial.value != null; } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1' } }));
// ログインしている形にすると設定の同期が registry を読みに行くので、通信は返さないままにする
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: () => new Promise(() => undefined) }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const html = window.document.documentElement;
const a = { ...(dCherrypick as Theme), id: 'same-id' };

async function load() {
	vi.resetModules();
	const theme = await import('@/theme.js');
	const builtin = await import('@/theme/hata-builtin-themes.js');
	return { ...theme, ...builtin };
}

beforeEach(() => {
	window.localStorage.clear();
	html.removeAttribute('style');
	moved.value = false;
	trial.value = null;
	(window.document as { startViewTransition?: unknown }).startViewTransition = undefined;
});
afterEach(() => {
	(window.document as { startViewTransition?: unknown }).startViewTransition = undefined;
});

describe('applyTheme', () => {
	test('same id with new content is applied', async () => {
		const { applyTheme } = await load();
		applyTheme(a);
		applyTheme({ ...a, props: { ...a.props, accent: '#123456' } });
		expect(html.style.getPropertyValue('--MI_THEME-accent')).toBe('rgb(18, 52, 86)');
	});

	test('same content twice does not start a transition again', async () => {
		const spy = vi.fn((cb: () => Promise<void>) => { void cb(); return { ready: Promise.resolve(), finished: Promise.resolve() }; });
		(window.document as { startViewTransition?: unknown }).startViewTransition = spy;
		const { applyTheme } = await load();
		applyTheme(a);
		applyTheme({ ...a });
		applyTheme({ ...a, id: 'other-id' });
		expect(spy).toHaveBeenCalledTimes(1);
	});

	test('skips a theme already cached from the last visit', async () => {
		const first = await load();
		first.applyTheme(a);
		const spy = vi.fn((cb: () => Promise<void>) => { void cb(); return { ready: Promise.resolve(), finished: Promise.resolve() }; });
		(window.document as { startViewTransition?: unknown }).startViewTransition = spy;
		const second = await load();
		second.applyTheme(a);
		expect(spy).not.toHaveBeenCalled();
	});

	test('hl vars are kept only for moved accounts', async () => {
		const { applyTheme, hataBuiltinTheme } = await load();
		applyTheme(hataBuiltinTheme('nebula'));
		expect(window.localStorage.getItem('hataLookVars')).toBeNull();
		expect(html.style.getPropertyValue('--hl-bg')).toBe('');

		moved.value = true;
		applyTheme(hataBuiltinTheme('nebula'));
		const copy = JSON.parse(window.localStorage.getItem('hataLookVars')!);
		expect(copy.userId).toBe('u1');
		const kept = copy.vars;
		expect(kept['--hl-bg']).toBe('#140F24');
		expect(kept['--hl-bg-image']).toContain('radial-gradient');
		expect(kept['--hl-accent-fill']).toContain('linear-gradient');
		expect(Object.keys(kept)).toHaveLength(13);
		expect(html.style.getPropertyValue('--hl-bg')).toBe('#140F24');
		expect(html.style.getPropertyValue('--MI_THEME-bg')).toBe('#140F24');
	});

	test('a preview writes hl vars but does not keep them', async () => {
		moved.value = true;
		const { applyTheme, hataBuiltinTheme } = await load();
		applyTheme(hataBuiltinTheme('night'), false);
		expect(html.style.getPropertyValue('--hl-bg')).toBe('#0E1117');
		expect(window.localStorage.getItem('hataLookVars')).toBeNull();
		expect(window.localStorage.getItem('theme')).toBeNull();
	});

	test('trial writes hl vars without the flag', async () => {
		trial.value = {};
		const { applyTheme, hataBuiltinTheme } = await load();
		applyTheme(hataBuiltinTheme('night'));
		expect(html.style.getPropertyValue('--hl-bg')).toBe('#0E1117');
		expect(window.localStorage.getItem('hataLookVars')).toBeNull();
		trial.value = null;
		applyTheme(hataBuiltinTheme('night'));
		expect(html.style.getPropertyValue('--hl-bg')).toBe('');
	});

	test('switching back to a Misskey theme removes hl vars', async () => {
		moved.value = true;
		const { applyTheme, hataBuiltinTheme } = await load();
		applyTheme(hataBuiltinTheme('night'));
		applyTheme(a);
		expect(window.localStorage.getItem('hataLookVars')).toBeNull();
		expect(html.style.getPropertyValue('--hl-bg')).toBe('');
		expect(html.style.getPropertyValue('--hl-bg-image')).toBe('');
	});

	test('clearAppliedThemeCache clears the hl copy too', async () => {
		moved.value = true;
		const { applyTheme, clearAppliedThemeCache, hataBuiltinTheme } = await load();
		applyTheme(hataBuiltinTheme('night'));
		clearAppliedThemeCache();
		expect(window.localStorage.getItem('hataLookVars')).toBeNull();
		expect(window.localStorage.getItem('theme')).toBeNull();
	});
});

describe('applyTheme after a reload', () => {
	test('a moved theme cached from the last visit is not applied again', async () => {
		moved.value = true;
		const first = await load();
		first.applyTheme(first.hataBuiltinTheme('night'));
		const spy = vi.fn((cb: () => Promise<void>) => { void cb(); return { ready: Promise.resolve(), finished: Promise.resolve() }; });
		(window.document as { startViewTransition?: unknown }).startViewTransition = spy;
		const second = await load();
		second.applyTheme(second.hataBuiltinTheme('night'));
		expect(spy).not.toHaveBeenCalled();
	});
});
