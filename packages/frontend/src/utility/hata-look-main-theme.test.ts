/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-27): Hatask のテーマ「芽吹き」と同じ色の本体テーマ（frontend-shared/themes/l-sprout.json5・d-firefly.json5）。
// 読み込みの一覧に載っていること、Hatask 側と同じ色であること、文字が読めることを見る。
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import JSON5 from 'json5';
import { HATA_LOOK_TOKENS } from './hata-look.js';

type ThemeFile = { id: string; name: string; base?: 'light' | 'dark'; props: Record<string, string> };

// ⚠️ new URL(..., import.meta.url) は Vite に書き換えられるので使わない（CLAUDE.md）
const themesDir = resolve(process.cwd(), '../frontend-shared/themes');

function readTheme(name: string): ThemeFile {
	return JSON5.parse(readFileSync(resolve(themesDir, `${name}.json5`), 'utf8')) as ThemeFile;
}

/** 土台（_light / _dark）の上に重ねて、`@名前` の参照をたどった色。ここで見る項目は16進か参照だけ。 */
function resolved(theme: ThemeFile): (key: string) => string {
	const props: Record<string, string | undefined> = { ...readTheme(theme.base === 'dark' ? '_dark' : '_light').props, ...theme.props };
	const get = (key: string, depth = 0): string => {
		const value = props[key];
		if (value == null || depth > 8) throw new Error(`no color for ${key}`);
		if (value.startsWith('@')) return get(value.slice(1), depth + 1);
		if (!/^#[0-9A-Fa-f]{6}$/u.test(value)) throw new Error(`${key} is not a plain color: ${value}`);
		return value;
	};
	return key => get(key);
}

function luminance(hex: string): number {
	const n = hex.replace('#', '');
	const [r, g, b] = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

const pairs: [string, string][] = [
	['fg', 'bg'], ['fg', 'panel'], ['fgHighlighted', 'panel'], ['fg', 'popup'],
	['link', 'panel'], ['hashtag', 'panel'], ['renote', 'panel'], ['mention', 'panel'], ['error', 'panel'],
	['fgOnAccent', 'accent'], ['fgOnAccent', 'buttonGradateB'],
];

function failures(theme: ThemeFile): string[] {
	const color = resolved(theme);
	return pairs.filter(([fg, bg]) => contrast(color(fg), color(bg)) < 4.5).map(([fg, bg]) => `${theme.name} ${fg}/${bg} ${contrast(color(fg), color(bg)).toFixed(2)}`);
}

describe('芽吹きの本体テーマ', () => {
	const sprout = readTheme('l-sprout');
	const firefly = readTheme('d-firefly');

	test('本体のテーマ一覧に、明るい方と暗い方がそれぞれ載っている', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/theme.ts'), 'utf8');
		expect(source).toContain('\'l-sprout\',');
		expect(source).toContain('\'d-firefly\',');
		expect(sprout.base).toBe('light');
		expect(firefly.base).toBe('dark');
		expect([sprout.name, firefly.name]).toEqual(['Hataskey Sprout', 'Hataskey Firefly']);
	});

	test('id はほかのテーマと重ならない', () => {
		// 土台（_light と _light-cherrypick など）は元から id を共有しているので、芽吹きの2つだけを数える
		const ids = readdirSync(themesDir).filter(file => file.endsWith('.json5')).map(file => readTheme(file.replace(/\.json5$/u, '')).id);
		expect(ids.filter(id => id === sprout.id)).toHaveLength(1);
		expect(ids.filter(id => id === firefly.id)).toHaveLength(1);
		expect(sprout.id).not.toBe(firefly.id);
	});

	test('地・面・アクセントは Hatask の芽吹き（sprout・firefly）と同じ色', () => {
		const day = resolved(sprout);
		const night = resolved(firefly);
		expect([day('bg'), day('panel'), day('accent'), day('fgOnAccent')]).toEqual([HATA_LOOK_TOKENS.sprout.bg, HATA_LOOK_TOKENS.sprout.panel, HATA_LOOK_TOKENS.sprout.accent, HATA_LOOK_TOKENS.sprout.onAccent]);
		expect([night('bg'), night('panel'), night('accent'), night('fgOnAccent')]).toEqual([HATA_LOOK_TOKENS.firefly.bg, HATA_LOOK_TOKENS.firefly.panel, HATA_LOOK_TOKENS.firefly.accent, HATA_LOOK_TOKENS.firefly.onAccent]);
	});

	test('本文・リンク・ハッシュタグ・ボタンの文字が 4.5:1 以上で読める', () => {
		expect([...failures(sprout), ...failures(firefly)]).toEqual([]);
		// 測り方が効いていること：映像の青（#2F7BEA）をそのままアクセントにすると、白い文字もアクセント色のリンクも 4.5 に届かない
		expect(failures({ ...sprout, props: { ...sprout.props, accent: '#2F7BEA' } }).map(line => line.replace(/ [\d.]+$/u, ''))).toEqual(expect.arrayContaining(['Hataskey Sprout fgOnAccent/accent', 'Hataskey Sprout link/panel']));
	});
});
