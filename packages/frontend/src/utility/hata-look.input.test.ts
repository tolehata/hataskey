/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import type { Theme } from '@/theme.js';
import { convertToHataTheme } from '@/theme/hata-theme.js';
import { hataBuiltinTheme } from '@/theme/hata-builtin-themes.js';
import { hubProductVars } from '@/pages/settings-hub/product-vars.js';
import { hataHk3Style } from '@/utility/hata-hk3-bridge.js';
import { hataFeedScopeAttrs } from '@/utility/hatafeed-scope.js';
import { HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookControlVars, hataLookFromTheme, hataLookSeason, hataLookVars, hataTodayWindowMask, isLightHataLook, toHataLook } from './hata-look.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

describe('Hata Look input', () => {
	test.each(HATA_LOOK_THEMES)('%s: id and HataLook give the same vars', id => {
		expect(hataLookVars(toHataLook(id))).toEqual(hataLookVars(id));
		expect(hataLookControlVars(toHataLook(id))).toEqual(hataLookControlVars(id));
		expect(hubProductVars(toHataLook(id))).toEqual(hubProductVars(id));
		expect(hataHk3Style(toHataLook(id))).toEqual(hataHk3Style(id));
		expect(hataFeedScopeAttrs(toHataLook(id))).toEqual(hataFeedScopeAttrs(id));
		expect(isLightHataLook(toHataLook(id))).toBe(isLightHataLook(id));
		expect(hataLookSeason(toHataLook(id))).toBe(hataLookSeason(id));
		expect(hataTodayWindowMask(toHataLook(id), 'mobile')).toBe(hataTodayWindowMask(id, 'mobile'));
	});

	test.each(HATA_LOOK_THEMES)('%s: the builtin HataTheme gives the same vars as the id', id => {
		expect(hataLookVars(hataLookFromTheme(hataBuiltinTheme(id)))).toEqual(hataLookVars(id));
		expect(hataLookSeason(hataLookFromTheme(hataBuiltinTheme(id)))).toBe(hataLookSeason(id));
	});

	test('toHataLook from an id', () => {
		expect(toHataLook('night')).toEqual({ look: 'night', light: false, tokens: HATA_LOOK_TOKENS.night, pattern: 'none' });
		expect(toHataLook('nebula').pattern).toBe('hatask:nebula');
		const l = toHataLook('day');
		expect(toHataLook(l)).toBe(l);
	});

	test('handles look null', () => {
		const l = hataLookFromTheme(convertToHataTheme(rosepineMoon as Theme));
		expect(l.look).toBeNull();
		expect(hataLookSeason(l)).toBeNull();
		expect(isLightHataLook(l)).toBe(false);
		const vars = hataLookVars(l) as Record<string, string>;
		expect(vars['--hl-bg']).toBe(l.tokens.bg);
		expect(vars['--hl-bg-image']).toBe('none');
		expect(vars['--hl-accent-fill']).toBe(l.tokens.accent);
		expect(JSON.stringify(hubProductVars(l))).not.toMatch(/NaN|undefined|null/);
		expect(hubProductVars(l)['--MI_THEME-bg']).toBe(l.tokens.bg);
	});

	test('a pattern on a converted theme reaches --hl-bg-image', () => {
		const t = convertToHataTheme({ ...(rosepineMoon as Theme), hataLook: { version: 1, pattern: 'grid', tokens: {} } } as Theme);
		expect((hataLookVars(hataLookFromTheme(t)) as Record<string, string>)['--hl-bg-image']).toContain('repeating-linear-gradient');
	});
});
