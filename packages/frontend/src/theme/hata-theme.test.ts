/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import JSON5 from 'json5';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import lSprout from '@@/themes/l-sprout.json5';
import dFirefly from '@@/themes/d-firefly.json5';
import { compileSafe, getBuiltinThemes, resolveThemeProps } from '@/theme.js';
import type { Theme } from '@/theme.js';
import { deepClone } from '@/utility/clone.js';
import { contrast, parseColor, toHex, over } from './hata-color.js';
import { HATA_EXTRA_KEYS, HATA_LOOK_TOKEN_KEYS, convertToHataTheme, hataReplacementId, isHataTheme } from './hata-theme.js';

vi.mock('@/i18n.js', () => ({ i18n: { ts: {} }, updateI18n: vi.fn() }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

// モック（theme-convert.js）の利用者の例 2 つ
export const USER_THEME_CODES = [
	`{ id: 'server-hatasaba', name: 'はたすきー', author: 'はたすきー', base: 'light', props: { accent: '#3a86ff', bg: '#f1f6fb', fg: '#3c4650', panel: '#ffffff', link: '#1b7fa8' } }`,
	`// 夜に合わせた配色\n{ id: 'u-yozakura', name: '夜桜', author: '@hana', base: 'dark', props: { $pink: '#f3a6c0', accent: '$pink', bg: '#17121d', fg: '#e6dce8', panel: ':lighten<4<@bg', mention: ':hue<30<@accent' }, }`,
];

const sources: [string, Theme][] = [
	...(await getBuiltinThemes()).map((t): [string, Theme] => [t.name, t]),
	...USER_THEME_CODES.map((c): [string, Theme] => { const t = JSON5.parse(c) as Theme; return [t.name, t]; }),
];

const TOKEN_PAIRS = ['text', 'sub', 'muted', 'accent'].flatMap(k => ['bg', 'panel', 'panel2'].map(g => [k, g] as const));
const c = (s: string) => parseColor(s)!;

describe('convertToHataTheme', () => {
	test.each(sources)('%s: tokens are readable', (_, src) => {
		const t = convertToHataTheme(src).hataLook.tokens;
		for (const [k, g] of TOKEN_PAIRS) expect(contrast(c(t[k]), c(t[g])), `${k} on ${g}`).toBeGreaterThanOrEqual(4.49);
		expect(contrast(c(t.onAccent), c(t.accent))).toBeGreaterThanOrEqual(4.49);
		expect(JSON.stringify(t)).not.toMatch(/NaN|undefined|null/);
	});

	test.each(sources)('%s: converting again keeps the colors', (_, src) => {
		const a = convertToHataTheme(src);
		const b = convertToHataTheme(JSON5.parse(JSON5.stringify(a)));
		expect(b.hataLook.tokens).toEqual(a.hataLook.tokens);
		expect(HATA_EXTRA_KEYS.map(k => b.props[k])).toEqual(HATA_EXTRA_KEYS.map(k => a.props[k]));
	});

	test.each(sources)('%s: extra colors read on panel and bg', (_, src) => {
		const t = convertToHataTheme(src);
		for (const k of HATA_EXTRA_KEYS) {
			expect(contrast(c(t.props[k]), c(t.hataLook.tokens.panel)), k).toBeGreaterThanOrEqual(4.49);
			expect(contrast(c(t.props[k]), c(t.hataLook.tokens.bg)), k).toBeGreaterThanOrEqual(4.49);
		}
	});

	test('same input gives the same output', () => {
		for (const [, src] of sources) expect(convertToHataTheme(src)).toEqual(convertToHataTheme(deepClone(src)));
	});

	test('keeps id, name, author, desc, base and codeHighlighter', () => {
		const src = { ...(rosepineMoon as Theme), codeHighlighter: { base: 'github-dark' as const } };
		const t = convertToHataTheme(src);
		expect([t.id, t.name, t.author, t.desc, t.base]).toEqual([src.id, src.name, src.author, src.desc, 'dark']);
		expect(t.codeHighlighter).toEqual({ base: 'github-dark' });
		expect(t.hataLook.look).toBeNull();
		expect(t.hataLook.pattern).toBe('none');
		expect(t.props.navBg).toBe('@panel');
	});

	test('fix: false keeps the original text and accent', () => {
		const t = convertToHataTheme(rosepineMoon as Theme, { fix: false });
		const p = resolveThemeProps(rosepineMoon as Theme);
		const panel = c(p.panel);
		expect(t.hataLook.tokens.text).toBe(toHex(over(c(p.fg), panel)));
		expect(t.hataLook.tokens.accent).toBe(toHex(over(c(p.accent), panel)));
	});

	test('converts odd themes without NaN', () => {
		for (const props of [{}, { accent: '@missing' }, { a: '@b', b: '@a', accent: '@a' }, { bg: 'transparent' }, { fg: '"Hello' }, { accent: '#ff000080' }, { accent: 'not-a-color' }] as Record<string, string>[]) {
			for (const base of ['light', 'dark'] as const) {
				const t = convertToHataTheme({ id: 'x', name: 'x', author: 'x', base, props });
				expect(JSON.stringify(t.hataLook.tokens)).not.toMatch(/NaN|undefined|null/);
				for (const k of HATA_LOOK_TOKEN_KEYS) expect(parseColor(t.hataLook.tokens[k]), k).not.toBeNull();
				for (const k of HATA_EXTRA_KEYS) expect(parseColor(t.props[k]), k).not.toBeNull();
				expect(isHataTheme(t)).toBe(true);
			}
		}
	});

	test('keeps hataLook from the file', () => {
		const tokens = { bg: '#000000', panel: '#111111', panel2: '#222222', line: '#333333', line2: '#444444', text: '#ffffff', sub: '#eeeeee', muted: '#dddddd', accent: '#ff8800', onAccent: '#000000', accentSoft: 'rgba(255,136,0,0.16)' };
		const t = convertToHataTheme({ id: 'x', name: 'x', author: 'x', base: 'dark', props: {}, hataLook: { version: 1, pattern: 'grid', tokens } } as Theme);
		expect(t.hataLook.tokens).toEqual(tokens);
		expect(t.hataLook.pattern).toBe('grid');
		expect(t.props.accent).toBe('#ff8800');
		expect(t.props.fg).toBe('#ffffff');
	});

	test('ignores a broken pattern and broken tokens in the file', () => {
		const t = convertToHataTheme({ id: 'x', name: 'x', author: 'x', base: 'dark', props: { accent: '#ff8800' }, hataLook: { version: 1, pattern: 'hatask:nope', tokens: { accent: 'zzz' } } } as Theme);
		expect(t.hataLook.pattern).toBe('none');
		expect(parseColor(t.hataLook.tokens.accent)).not.toBeNull();
	});
});

describe('compileSafe', () => {
	test('gives the same values as resolveThemeProps for builtin themes', async () => {
		for (const t of await getBuiltinThemes()) {
			const safe = compileSafe(t), full = resolveThemeProps(t);
			for (const k of Object.keys(safe)) expect(safe[k], `${t.name} ${k}`).toBe(full[k]);
			// 飛ばすのは、compile が色として読めずに黒（や黒を明るくした色）にしてしまう鍵だけ。
			// 例：l-byeolvit-polaris の codeBoolean は ':lighten<20<infoWarnFg'（@ が抜けている）
			expect(Object.keys(full).filter(k => !(k in safe)).length, t.name).toBeLessThanOrEqual(3);
		}
	});
	test('skips only the broken keys', () => {
		const p = compileSafe({ id: 'x', name: 'x', author: 'x', base: 'dark', props: { a: '@b', b: '@a', accent: '#ff0000', fg: 'not-a-color' } });
		expect(p.accent).toBe('rgb(255, 0, 0)');
		expect(p).not.toHaveProperty('a');
		expect(p.fg).not.toBe('rgb(0, 0, 0)');
		expect(p).toHaveProperty('bg');
	});
});

describe('hataReplacementId', () => {
	test('maps sprout and firefly', () => {
		expect(hataReplacementId('l-sprout')).toBe('hata-sprout');
		expect(hataReplacementId('d-firefly')).toBe('hata-firefly');
		expect(hataReplacementId((lSprout as Theme).id)).toBe('hata-sprout');
		expect(hataReplacementId((dFirefly as Theme).id)).toBe('hata-firefly');
		expect(hataReplacementId('l-cherrypick')).toBeNull();
	});
});

describe('isHataTheme', () => {
	const ok = convertToHataTheme(rosepineMoon as Theme);
	test('accepts a converted theme', () => expect(isHataTheme(ok)).toBe(true));
	test('rejects broken hataLook', () => {
		expect(isHataTheme(rosepineMoon as Theme)).toBe(false);
		expect(isHataTheme(null)).toBe(false);
		expect(isHataTheme({ ...ok, hataLook: { ...ok.hataLook, version: 2 } } as unknown as Theme)).toBe(false);
		const { accent: _, ...missing } = ok.hataLook.tokens;
		expect(isHataTheme({ ...ok, hataLook: { ...ok.hataLook, tokens: missing } } as unknown as Theme)).toBe(false);
		expect(isHataTheme({ ...ok, hataLook: { ...ok.hataLook, tokens: { ...ok.hataLook.tokens, bg: 'zzz' } } } as unknown as Theme)).toBe(false);
	});
});
