/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hataskey のテーマ（HataTheme）。Misskey のテーマの形に、Hatask の 11 色（hataLook）を添えたもの。
// Misskey のテーマは convertToHataTheme で 11 色に変換する。規則はモック（docs/superpowers/mocks/2026-12-16-settings-redesign/theme-convert.js の
// convert・derive）と同じで、読み込み → 参照と関数の解決（compileSafe）→ 11 色への割り当て → 読みやすさの調整、の順に行う。
// 同じ入力からは必ず同じ中身になる（乱数・時刻・端末の状態を使わない）。

import { compileSafe } from '@/theme.js';
import type { Theme } from '@/theme.js';
import { isHataLookTheme } from '@/utility/hata-look.js';
import type { HataLookTheme, HataLookTokens } from '@/utility/hata-look.js';
import { contrast, labDistance, mix, over, parseColor, readable, toCss, toHex } from './hata-color.js';
import type { Rgba } from './hata-color.js';

export const HATA_LOOK_TOKEN_KEYS = ['bg', 'panel', 'panel2', 'line', 'line2', 'text', 'sub', 'muted', 'accent', 'onAccent', 'accentSoft'] as const;
/** 11 色のほかに、Misskey UI の文字の色として作る 7 色 */
export const HATA_EXTRA_KEYS = ['link', 'mention', 'hashtag', 'renote', 'success', 'warn', 'error'] as const;
export type HataExtraKey = typeof HATA_EXTRA_KEYS[number];

/** 地の模様。`hatask:<id>` は Hata Look のそのテーマの模様（HATA_LOOK_BLENDS）、ほかはテーマの色から作る（hata-pattern.ts） */
export type HataLookPattern = 'none' | 'blend' | 'grid' | 'rule' | 'dots' | 'snow' | `hatask:${HataLookTheme}`;
const PATTERN_NAMES: readonly string[] = ['none', 'blend', 'grid', 'rule', 'dots', 'snow'];

export type HataThemeLook = {
	version: 1;
	/** 組み込みの Hata Look から作ったテーマならその id。変換したテーマや、ファイルから読んだテーマは null */
	look: HataLookTheme | null;
	pattern: HataLookPattern;
	tokens: HataLookTokens;
};

export type HataTheme = Theme & {
	base: 'light' | 'dark';
	hataLook: HataThemeLook;
};

export function isHataLookPattern(v: unknown): v is HataLookPattern {
	if (typeof v !== 'string') return false;
	if (PATTERN_NAMES.includes(v)) return true;
	return v.startsWith('hatask:') && isHataLookTheme(v.slice(7));
}

/** `hataLook` を持ち、11 色がすべて色として読めるテーマか。 */
export function isHataTheme(t: Theme | null | undefined): t is HataTheme {
	const look = (t as { hataLook?: unknown } | null | undefined)?.hataLook as Partial<HataThemeLook> | null | undefined;
	if (look == null || typeof look !== 'object' || look.version !== 1) return false;
	const tokens = look.tokens as Record<string, unknown> | undefined;
	if (tokens == null || typeof tokens !== 'object') return false;
	return HATA_LOOK_TOKEN_KEYS.every(k => typeof tokens[k] === 'string' && parseColor(tokens[k] as string) != null);
}

const WHITE: Rgba = [255, 255, 255, 1];
const BLACK: Rgba = [0, 0, 0, 1];
const roundRgb = (c: Rgba): Rgba => [Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), c[3]];

export type HataTokenHints = {
	panel2?: Rgba;
	line?: Rgba;
	onAccent?: Rgba;
	accentSoft?: Rgba;
};

/**
 * 4 色（背景・カード・文字・差し色）から 11 色を作る（モックの derive）。fix は読みやすさの調整。
 * given は元のテーマが決めていた色で、使える範囲で使う。
 */
export function deriveHataTokens(
	four: { bg: string; panel: string; text: string; accent: string },
	opts: { light: boolean; fix: boolean; given?: HataTokenHints },
): HataLookTokens {
	const { light, fix, given = {} } = opts;
	const B = parseColor(four.bg) ?? (light ? WHITE : BLACK);
	const P = parseColor(four.panel) ?? B;
	const T0 = parseColor(four.text) ?? (light ? BLACK : WHITE);
	const A0 = parseColor(four.accent) ?? T0;
	const p2 = roundRgb(given.panel2 ?? mix(P, T0, light ? 0.035 : 0.06));
	const G = [P, B, p2];
	const T = fix ? readable(T0, G, 7) : T0;
	const rd = (c: Rgba, m: number) => fix ? readable(c, G, m) : c;
	const al0 = Math.min(given.accentSoft?.[3] ?? 1, light ? 0.12 : 0.18);
	let A = rd(A0, 4.5);
	if (fix) {
		// 選択中の背景（淡いアクセント）の上でも読めるようにする
		for (let i = 0; i < 12; i++) {
			const n = readable(A, [...G, ...G.map(g => over([A[0], A[1], A[2], al0], g))]);
			if (n === A) break;
			A = n;
		}
	}
	const soft: Rgba = [A[0], A[1], A[2], al0];
	const on0 = given.onAccent;
	const on = on0 && (!fix || contrast(on0, A) >= 4.5) ? on0 : contrast(WHITE, A) >= 4.5 ? WHITE : mix(A, BLACK, 0.82);
	const onOk = !fix || contrast(on, A) >= 4.5 ? on : contrast(BLACK, A) > contrast(WHITE, A) ? BLACK : WHITE;
	const line = given.line ?? mix(P, T, light ? 0.1 : 0.09);
	return {
		bg: toHex(B),
		panel: toHex(P),
		panel2: toHex(p2),
		line: toHex(line),
		line2: toHex(mix(P, T, light ? 0.22 : 0.18)),
		text: toHex(T),
		sub: toHex(rd(mix(T, P, 0.14), 4.5)),
		muted: toHex(rd(mix(T, P, 0.34), 4.5)),
		accent: toHex(A),
		onAccent: toHex(onOk),
		accentSoft: toCss(soft),
	};
}

/** 11 色から、Misskey のテーマの props の鍵に書く値（モックの file() が書く鍵のうち、11 色で決まるもの） */
export function hataTokenProps(t: HataLookTokens): Record<string, string> {
	return {
		accent: t.accent,
		bg: t.bg,
		fg: t.text,
		panel: t.panel,
		panelHighlight: t.panel2,
		divider: t.line,
		fgHighlighted: t.text,
		fgOnAccent: t.onAccent,
		accentedBg: t.accentSoft,
	};
}

function fileTokens(v: unknown): Partial<HataLookTokens> {
	if (v == null || typeof v !== 'object') return {};
	const o = v as Record<string, unknown>;
	const out: Partial<HataLookTokens> = {};
	for (const k of HATA_LOOK_TOKEN_KEYS) {
		const x = o[k];
		if (typeof x === 'string' && parseColor(x) != null) out[k] = x;
	}
	return out;
}

/**
 * Misskey のテーマを Hataskey のテーマにする（モックの convert）。fix は既定で true（読みやすさの調整をする）。
 * id・name・author・desc・base・codeHighlighter は残す。props は元の props に、11 色で決まる鍵と 7 色を重ねる。
 * 元のテーマが hataLook を持っていれば、その 11 色（色として読めるものだけ）と模様をそのまま使う。
 */
export function convertToHataTheme(theme: Theme, opts: { fix?: boolean } = {}): HataTheme {
	const fix = opts.fix ?? true;
	const light = (theme.base ?? theme.kind) === 'light';
	const base: 'light' | 'dark' = light ? 'light' : 'dark';
	const compiled = compileSafe({ ...theme, base, props: theme.props ?? {} });
	const c = (k: string): Rgba | null => typeof compiled[k] === 'string' ? parseColor(compiled[k]) : null;

	const ground: Rgba = light ? WHITE : BLACK;
	const bg = over(c('bg') ?? ground, ground);
	const panel = over(c('panel') ?? bg, bg);
	const text = over(c('fg') ?? (light ? [40, 40, 40, 1] : [220, 220, 220, 1]), panel);
	const accent = over(c('accent') ?? text, panel);
	const h = c('panelHighlight') ?? c('buttonBg');
	const p2 = h ? over(h, panel) : null;
	const d = c('divider');
	const given: HataTokenHints = {
		panel2: p2 && labDistance(p2, panel) > 0.008 && labDistance(p2, panel) < 0.12 ? p2 : undefined,
		line: d ? over(d, panel) : undefined,
		onAccent: c('fgOnAccent') ?? undefined,
		accentSoft: c('accentedBg') ?? undefined,
	};
	if (given.line && contrast(given.line, panel) < 1.08) delete given.line;

	const file = (theme as { hataLook?: Partial<HataThemeLook> }).hataLook;
	const derived = deriveHataTokens({ bg: toHex(bg), panel: toHex(panel), text: toHex(text), accent: toHex(accent) }, { light, fix, given });
	const tokens: HataLookTokens = { ...derived, ...fileTokens(file?.tokens) };
	const pattern: HataLookPattern = isHataLookPattern(file?.pattern) ? file.pattern : 'none';

	const G = [panel, bg];
	const extras = Object.fromEntries(HATA_EXTRA_KEYS.map(n => {
		const x = over(c(n) ?? accent, panel);
		return [n, toHex(fix ? readable(x, G) : x)];
	})) as Record<HataExtraKey, string>;

	const out: HataTheme = {
		id: theme.id,
		name: theme.name,
		author: theme.author ?? '',
		base,
		props: { ...(theme.props ?? {}), ...hataTokenProps(tokens), ...extras },
		hataLook: { version: 1, look: null, pattern, tokens },
	};
	if (theme.desc != null) out.desc = theme.desc;
	if (theme.codeHighlighter != null) out.codeHighlighter = theme.codeHighlighter;
	return out;
}

// 以前の組み込みのテーマのうち、Hataskey の組み込みテーマに置き換わるもの。id（ファイル名と、ファイルの中の id の両方）→ 置き換え先
const REPLACEMENTS: Record<string, string> = {
	'l-sprout': 'hata-sprout',
	'5cb39b6c-c283-48bf-ace4-efa160a0f033': 'hata-sprout',
	'd-firefly': 'hata-firefly',
	'278a50c6-1174-444e-a454-b289bad0dd48': 'hata-firefly',
};

/** 引き継ぐときに、Hataskey の組み込みのテーマに置き換える以前のテーマか。置き換え先の id、無ければ null。 */
export function hataReplacementId(id: string): string | null {
	return Object.hasOwn(REPLACEMENTS, id) ? REPLACEMENTS[id] : null;
}
