/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
// hata-theme.ts を最初に読み込んでも、互いに読み込み合う theme.ts・hata-misskey.ts が初期化の順で落ちないこと
import { HATA_EXTRA_KEYS, convertToHataTheme, isHataTheme } from './hata-theme.js';
import JSON5 from 'json5';
import lightBase from '@@/themes/_light.json5';
import darkBase from '@@/themes/_dark.json5';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import { compile, getBuiltinThemes, resolveThemeProps } from '@/theme.js';
import type { Theme } from '@/theme.js';
import { contrast, over, parseColor } from './hata-color.js';
import type { Rgba } from './hata-color.js';
import { getHataBuiltinThemes, hataBuiltinTheme } from './hata-builtin-themes.js';
import { HATA_MISSKEY_PAIRS, hataExtraColors, hataMisskeyProps, hataThemeCode } from './hata-misskey.js';
import type { HataTheme } from './hata-theme.js';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const USER_THEME_CODES = [
	`{ id: 'server-hatasaba', name: 'はたすきー', author: 'はたすきー', base: 'light', props: { accent: '#3a86ff', bg: '#f1f6fb', fg: '#3c4650', panel: '#ffffff', link: '#1b7fa8' } }`,
	`// 夜に合わせた配色\n{ id: 'u-yozakura', name: '夜桜', author: '@hana', base: 'dark', props: { $pink: '#f3a6c0', accent: '$pink', bg: '#17121d', fg: '#e6dce8', panel: ':lighten<4<@bg', mention: ':hue<30<@accent' }, }`,
];
const misskeyThemes = await getBuiltinThemes();
const cases: [string, HataTheme][] = [
	...getHataBuiltinThemes().map((t): [string, HataTheme] => [t.id, t]),
	...misskeyThemes.map((t): [string, HataTheme] => [`converted ${t.name}`, convertToHataTheme(t)]),
	...USER_THEME_CODES.map((c): [string, HataTheme] => { const t = convertToHataTheme(JSON5.parse(c)); return [`user ${t.name}`, t]; }),
];

const p = (s: string): Rgba => parseColor(s)!;

describe('hataMisskeyProps', () => {
	test.each(cases)('%s: every base variable exists', (_, t) => {
		const m = hataMisskeyProps(t);
		for (const k of Object.keys(t.base === 'light' ? lightBase.props : darkBase.props)) if (!k.startsWith('$')) expect(m, k).toHaveProperty(k);
		for (const k of ['fgMuted', 'fgTransparent', 'fgTransparentWeak', 'fgOnPanel']) expect(m).toHaveProperty(k);
		expect(JSON.stringify(m)).not.toMatch(/NaN|undefined|null/);
		expect(m.panelBorder).toContain('solid 1px');
	});

	test.each(cases)('%s: every text/ground pair is readable', (_, t) => {
		const m = hataMisskeyProps(t), B = p(m.bg), g = (k: string) => over(p(m[k]), B);
		const pairs: [string, string][] = [
			...HATA_MISSKEY_PAIRS.filter((x): x is readonly [string, string] => x[1] != null).map(([f, b]): [string, string] => [f, b]),
			...[...HATA_EXTRA_KEYS, 'accent', 'fg', 'fgHighlighted', 'nameHover'].flatMap((f): [string, string][] => [[f, 'bg'], [f, 'panel']]),
			['fgOnAccent', 'accent'],
			['fg', 'panelHighlight'],
		];
		for (const [f, b] of pairs) expect(contrast(over(p(m[f]), g(b)), g(b)), `${f}/${b}`).toBeGreaterThanOrEqual(4.45);
		for (const b of ['panel', 'navBg']) expect(contrast(p(m.accent), over(p(m.accentedBg), g(b))), `accent/accentedBg(${b})`).toBeGreaterThanOrEqual(4.45);
		expect(contrast(p(m.navActive), over(p(m.accentedBg), g('navBg'))), 'navActive/accentedBg').toBeGreaterThanOrEqual(4.45);
		expect(contrast(p(m.fgOnWhite), [255, 255, 255, 1])).toBeGreaterThanOrEqual(4.45);
	});

	test('leaves Misskey themes untouched', () => {
		for (const t of misskeyThemes) {
			expect(isHataTheme(t)).toBe(false);
			expect(resolveThemeProps(t)).toEqual(compile({ ...t, props: { ...(t.base === 'light' ? lightBase : darkBase).props, ...t.props } } as Theme));
		}
	});

	test('resolveThemeProps reads a HataTheme through the 11 colors', () => {
		const t = hataBuiltinTheme('night');
		expect(resolveThemeProps(t)).toEqual(hataMisskeyProps(t));
		expect(resolveThemeProps(t).bg).toBe('#0E1117');
	});

	test('keeps own detail colors', () => {
		const m = hataMisskeyProps(convertToHataTheme(rosepineMoon as Theme));
		expect(m.badge).toBe('#ea9a97');
		expect(m.shadow).toBe('rgba(0,0,0,0.3)');
		expect(m.infoBg).toBe('#253142');
	});

	test('same input gives the same output', () => {
		for (const [, t] of cases) expect(hataMisskeyProps(t)).toEqual(hataMisskeyProps(JSON5.parse(JSON5.stringify(t))));
	});
});

describe('hataExtraColors', () => {
	test('builtin themes use the fixed palette made readable', () => {
		const t = hataBuiltinTheme('day'), x = hataExtraColors(t);
		for (const k of HATA_EXTRA_KEYS) expect(contrast(p(x[k]), p(t.hataLook.tokens.panel)), k).toBeGreaterThanOrEqual(4.5);
		expect(contrast(p(x.link), p(t.hataLook.tokens.bg))).toBeGreaterThanOrEqual(4.5);
	});
	test('own extra colors come from props', () => {
		const t = convertToHataTheme(rosepineMoon as Theme);
		expect(hataExtraColors(t)).toEqual(Object.fromEntries(HATA_EXTRA_KEYS.map(k => [k, t.props[k]])));
	});
});

describe('hataThemeCode', () => {
	test.each(cases)('%s: code round trip keeps the colors', (_, a) => {
		const code = hataThemeCode(a);
		const read = JSON5.parse(code);
		expect(isHataTheme(read)).toBe(true);
		const b = convertToHataTheme(read);
		expect(b.hataLook.tokens).toEqual(a.hataLook.tokens);
		expect(b.hataLook.pattern).toBe(a.hataLook.pattern);
		expect(HATA_EXTRA_KEYS.map(k => b.props[k])).toEqual(HATA_EXTRA_KEYS.map(k => hataExtraColors(a)[k]));
		// ほかの Misskey サーバー（hataLook を読まない）でも、ナビとボタンが読める色で入っている
		for (const k of ['navBg', 'navFg', 'buttonBg', 'buttonGradateA', 'buttonGradateB', 'inputBorder', 'accent', 'fg', 'bg', 'panel']) expect(read.props, k).toHaveProperty(k);
	});
	test('escapes quotes and line breaks', () => {
		const t = { ...hataBuiltinTheme('night'), name: "a'b\nc", desc: 'x\\y' };
		const read = JSON5.parse(hataThemeCode(t));
		expect(read.name).toBe("a'b c");
		expect(read.desc).toBe('x\\y');
		expect(read.author).toBe('Hataskey');
	});
	test('keeps codeHighlighter', () => {
		const t = { ...hataBuiltinTheme('night'), codeHighlighter: { base: 'github-dark' as const } };
		expect(JSON5.parse(hataThemeCode(t)).codeHighlighter).toEqual({ base: 'github-dark' });
	});
});
