/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import rosepineDawn from '@@/themes/l-rosepinedawn.json5';
import type { Theme } from '@/theme.js';

const api = vi.hoisted(() => vi.fn());
const moved = vi.hoisted(() => ({ value: false }));
const trial = vi.hoisted(() => ({ value: null as { light: unknown; dark: unknown } | null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/theme/theme-moved.js', () => ({ themeMoved: moved, themeMovedView: { get value() { return moved.value || trial.value != null; } } }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
const commitScheme = vi.hoisted(() => vi.fn());
vi.mock('@/theme/theme-entry.js', () => ({ commitSchemeTheme: commitScheme }));

const { hataLookView, setHataLookThemeSource, toHataLook, useHataLook, HATA_LOOK_TOKENS } = await import('./hata-look.js');
const { effectiveTheme } = await import('@/theme/theme-defaults.js');
const { isHataTheme } = await import('@/theme/hata-theme.js');
const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');

// 起動（boot/common.ts）が渡すのと同じ形の関数。prefer と明暗は、ここではただの値
const fake = { dark: false, lightTheme: null as Theme | null, darkTheme: null as Theme | null };

function source() {
	if (trial.value != null) return (fake.dark ? trial.value.dark : trial.value.light) as ReturnType<typeof hataBuiltinTheme>;
	const t = effectiveTheme(fake.dark ? 'dark' : 'light', { safeMode: false, moved: moved.value, own: fake.dark ? fake.darkTheme : fake.lightTheme });
	return isHataTheme(t) ? t : null;
}

async function lookWith(theme: string) {
	api.mockResolvedValueOnce({ theme, chosenAt: '' });
	const look = useHataLook({ prefersDark: () => true });
	await look.load();
	return look;
}

beforeEach(() => {
	api.mockReset();
	commitScheme.mockReset();
	moved.value = false;
	trial.value = null;
	Object.assign(fake, { dark: false, lightTheme: null, darkTheme: null });
	setHataLookThemeSource(source);
});
afterEach(() => setHataLookThemeSource(null));

describe('useHataLook().current', () => {
	test('settings can follow the client theme before migration without changing Hatask', async () => {
		const hatask = await lookWith('koke');
		const settings = useHataLook({ followClientTheme: true });
		fake.lightTheme = hataBuiltinTheme('sakura');
		expect(toHataLook(settings.current()).look).toBe('sakura');
		expect(hatask.current()).toBe('koke');
	});

	test('before moving, current() is the registry choice', async () => {
		const look = await lookWith('koke');
		expect(look.current()).toBe('koke');
	});

	test('after moving, current() follows lightTheme/darkTheme and the scheme', async () => {
		const look = await lookWith('koke');
		moved.value = true;
		fake.dark = true;
		fake.darkTheme = hataBuiltinTheme('neon');
		expect(toHataLook(look.current()).tokens).toEqual(HATA_LOOK_TOKENS.neon);
		expect(toHataLook(look.current()).look).toBe('neon');
		fake.dark = false;
		expect(toHataLook(look.current()).look).toBe('sprout');
	});

	test('after moving, a Misskey theme left in prefer is converted', async () => {
		const look = await lookWith('koke');
		moved.value = true;
		fake.lightTheme = rosepineDawn as Theme;
		const l = toHataLook(look.current());
		expect(l.look).toBeNull();
		expect(l.light).toBe(true);
		expect(l.tokens.bg).toMatch(/^#[0-9a-f]{6}$/);
	});

	test('while trying the move, current() follows the tried theme', async () => {
		const look = await lookWith('koke');
		trial.value = { light: hataBuiltinTheme('sakura'), dark: hataBuiltinTheme('neon') };
		expect(toHataLook(look.current()).look).toBe('sakura');
		trial.value = null;
		expect(look.current()).toBe('koke');
	});

	test('without a source, current() stays the registry choice', async () => {
		setHataLookThemeSource(null);
		const look = await lookWith('koke');
		moved.value = true;
		expect(look.current()).toBe('koke');
	});
});

describe('hataLookView().look', () => {
	test('override still wins', async () => {
		const look = await lookWith('koke');
		moved.value = true;
		expect(hataLookView(look, { theme: 'night', chosen: true }).look()).toBe('night');
		expect(hataLookView(look, null).theme()).toBe('koke');
		expect(toHataLook(hataLookView(look, null).look()).look).toBe('sprout');
	});
});

describe('useHataLook().save after moving', () => {
	test('save writes the theme after moving', async () => {
		const look = await lookWith('koke');
		api.mockClear();
		moved.value = true;
		await look.save('sakura');
		expect(api).not.toHaveBeenCalled();
		expect(commitScheme).toHaveBeenCalledTimes(1);
		const [scheme, theme] = commitScheme.mock.calls[0];
		expect(scheme).toBe('light');
		expect(theme.id).toBe('hata-sakura');
		expect(look.choice.value?.theme).toBe('sakura');
		await look.save('neon');
		expect(commitScheme.mock.calls[1][0]).toBe('dark');
		expect(commitScheme.mock.calls[1][1].id).toBe('hata-neon');
	});

	test('save keeps the registry before moving', async () => {
		const look = await lookWith('koke');
		api.mockClear();
		api.mockResolvedValueOnce(undefined);
		await look.save('sakura');
		expect(api).toHaveBeenCalledWith('i/registry/set', expect.objectContaining({ key: 'look' }));
		expect(commitScheme).not.toHaveBeenCalled();
	});
});

describe('hataLookView after moving', () => {
	test('no welcome after moving', async () => {
		api.mockRejectedValueOnce({ code: 'NO_SUCH_KEY' });
		const look = useHataLook({ prefersDark: () => true });
		await look.load();
		expect(hataLookView(look, null).needsChoice()).toBe(true);
		expect(hataLookView(look, null).chosen()).toBe(false);
		moved.value = true;
		expect(hataLookView(look, null).needsChoice()).toBe(false);
		expect(hataLookView(look, null).chosen()).toBe(true);
	});
});
