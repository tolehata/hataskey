/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { getBuiltinThemes } from '@/theme.js';
import { HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookLocalName, hataLookVars, isLightHataLook } from '@/utility/hata-look.js';
import { findHataBuiltinTheme, getHataBuiltinThemes, hataBuiltinTheme } from './hata-builtin-themes.js';
import { hataPatternFill, hataPatternImage } from './hata-pattern.js';
import { isHataTheme } from './hata-theme.js';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));

describe('Hataskey builtin themes', () => {
	test('24 themes with hata- ids', () => {
		expect(getHataBuiltinThemes().map(t => t.id)).toEqual(HATA_LOOK_THEMES.map(id => `hata-${id}`));
		expect(getHataBuiltinThemes()).toHaveLength(24);
	});
	test('each is a HataTheme by Hataskey with the Hata Look tokens', () => {
		for (const id of HATA_LOOK_THEMES) {
			const t = hataBuiltinTheme(id);
			expect(isHataTheme(t)).toBe(true);
			expect(t.author).toBe('Hataskey');
			expect(t.name).toBe(hataLookLocalName(id));
			expect(t.hataLook.look).toBe(id);
			expect(t.hataLook.tokens).toEqual(HATA_LOOK_TOKENS[id]);
			expect(t.hataLook.tokens).not.toBe(HATA_LOOK_TOKENS[id]);
		}
	});
	test('base follows Hata Look', () => {
		expect(hataBuiltinTheme('day').base).toBe('light');
		expect(hataBuiltinTheme('night').base).toBe('dark');
		expect(hataBuiltinTheme('sprout').base).toBe('light');
		expect(hataBuiltinTheme('firefly').base).toBe('dark');
	});
	test('pattern image matches the current Hata Look vars', () => {
		for (const id of HATA_LOOK_THEMES) {
			const t = hataBuiltinTheme(id).hataLook;
			const vars = hataLookVars(id) as Record<string, string>;
			expect(hataPatternImage(t.pattern, t.tokens, isLightHataLook(id)), id).toBe(vars['--hl-bg-image']);
			expect(hataPatternFill(t.pattern, t.tokens), id).toBe(vars['--hl-accent-fill']);
		}
	});
	test('old builtin list is unchanged', async () => expect((await getBuiltinThemes()).length).toBe(37));
	test('findHataBuiltinTheme', () => {
		expect(findHataBuiltinTheme('hata-night')?.hataLook.look).toBe('night');
		expect(findHataBuiltinTheme('night')).toBeNull();
		expect(findHataBuiltinTheme('hata-nope')).toBeNull();
	});
});

describe('hataPatternImage', () => {
	const tokens = HATA_LOOK_TOKENS.night;
	test('makes each pattern from the colors', () => {
		for (const p of ['blend', 'grid', 'rule', 'dots', 'snow'] as const) {
			const img = hataPatternImage(p, tokens, false);
			expect(img).not.toBe('none');
			expect(img).not.toMatch(/NaN|undefined/);
		}
		expect(hataPatternImage('grid', tokens, false)).toContain('rgba(242,140,158,0.09)');
	});
	test('none and unknown give none', () => {
		expect(hataPatternImage('none', tokens, false)).toBe('none');
		expect(hataPatternImage('hatask:night', tokens, false)).toBe('none');
		expect(hataPatternImage('zigzag' as never, tokens, false)).toBe('none');
		expect(hataPatternFill('grid', tokens)).toBe(tokens.accent);
	});
});
