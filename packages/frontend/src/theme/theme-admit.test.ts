/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import rosepineDawn from '@@/themes/l-rosepinedawn.json5';
import lCherrypick from '@@/themes/l-cherrypick.json5';
import dCherrypick from '@@/themes/d-cherrypick.json5';
import lSprout from '@@/themes/l-sprout.json5';
import dFirefly from '@@/themes/d-firefly.json5';
import type { Theme } from '@/theme.js';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const { movedThemeId, nearestHataLooks, toMovedTheme } = await import('./theme-admit.js');
const { getBuiltinThemes } = await import('@/theme.js');
const { isHataTheme } = await import('./hata-theme.js');
const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');

const someTheme = { id: 'mine', name: 'mine', author: 'x', base: 'dark', props: { accent: '#ff8800' } } as Theme;

describe('toMovedTheme', () => {
	test('same input gives the same id and content', async () => {
		for (const t of [...await getBuiltinThemes(), someTheme]) {
			const a = toMovedTheme(structuredClone(t));
			const b = toMovedTheme(structuredClone(t));
			expect(a).toEqual(b);
			expect(isHataTheme(a)).toBe(true);
			expect(a.id).toBe(movedThemeId(t));
		}
	});

	test('ids follow the rule', () => {
		expect(movedThemeId(lSprout as Theme)).toBe('hata-sprout');
		expect(movedThemeId(dFirefly as Theme)).toBe('hata-firefly');
		expect(toMovedTheme(lSprout as Theme).id).toBe('hata-sprout');
		expect(movedThemeId(rosepineMoon as Theme)).toBe('moved-' + (rosepineMoon as Theme).id);
		expect(movedThemeId(someTheme)).toBe('moved-mine');
		expect(movedThemeId(hataBuiltinTheme('night'))).toBe('hata-night');
		const night = hataBuiltinTheme('night');
		expect(toMovedTheme(night)).toBe(night);
	});

	test('moved twice stays the same', () => {
		const once = toMovedTheme(rosepineMoon as Theme);
		expect(toMovedTheme(once)).toEqual(once);
	});

	test('keeps name and base', () => {
		const t = toMovedTheme(rosepineMoon as Theme);
		expect(t.name).toBe((rosepineMoon as Theme).name);
		expect(t.base).toBe('dark');
	});

	test('fix can be turned off', () => {
		const off = toMovedTheme(rosepineMoon as Theme, { fix: false });
		expect(off.id).toBe(movedThemeId(rosepineMoon as Theme));
		expect(isHataTheme(off)).toBe(true);
	});
});

describe('nearestHataLooks', () => {
	// モック（theme-convert.js の near）で出した並び
	test.each([
		[rosepineMoon, ['slate', 'nebula', 'yuki']],
		[rosepineDawn, ['sprout', 'paper', 'rakugaki']],
		[dCherrypick, ['yofukashi', 'yuki', 'slate']],
		[lCherrypick, ['sprout', 'rakugaki', 'paper']],
	])('nearest looks of %#', (theme, expected) => {
		expect(nearestHataLooks(theme as Theme)).toEqual(expected);
	});

	test('same brightness and no seasonal looks', () => {
		const near = nearestHataLooks(rosepineMoon as Theme, 30);
		expect(near.length).toBeGreaterThan(3);
		for (const look of near) {
			expect(hataBuiltinTheme(look).base).toBe('dark');
			expect(['holly', 'shogatsu', 'noel']).not.toContain(look);
		}
	});
});
