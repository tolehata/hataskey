/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hataskey のテーマ（HataTheme）を、Misskey UI の色（--MI_THEME-*）に読み替える。Misskey UI はこの変数だけで描かれる。
// 規則はモック（docs/superpowers/mocks/2026-12-16-settings-redesign/theme-convert.js の full・raw・misskey・PAIRS・file）と同じ。
// 元のテーマが決めた細部の色は残し、文字と地の組で読めないときは、色みを保って文字の明るさだけを変える。

import { compileSafe } from '@/theme.js';
import type { Theme } from '@/theme.js';
import type { HataLookTokens } from '@/utility/hata-look.js';
import { contrast, fromHsl, mix, over, parseColor, readable, toCss, toHex, toHsl } from './hata-color.js';
import type { Rgba } from './hata-color.js';
import { HATA_EXTRA_KEYS, HATA_LOOK_TOKEN_KEYS, hataTokenProps } from './hata-theme.js';
import type { HataExtraKey, HataTheme } from './hata-theme.js';

/** [文字, 地] の組。地が null の fgOnWhite は白の上 */
export const HATA_MISSKEY_PAIRS: readonly (readonly [string, string | null])[] = [
	['navFg', 'navBg'], ['navActive', 'navBg'], ['panelHeaderFg', 'panelHeaderBg'], ['pageHeaderFg', 'pageHeaderBg'],
	['infoFg', 'infoBg'], ['infoWarnFg', 'infoWarnBg'], ['fg', 'popup'], ['fg', 'buttonBg'], ['fg', 'buttonHoverBg'],
	['fg', 'messageBg'], ['fg', 'chatReadBg'], ['fg', 'deckBg'], ['fgOnAccent', 'buttonGradateA'], ['fgOnAccent', 'buttonGradateB'],
	['switchOnFg', 'switchOnBg'], ['fgOnWhite', null],
];

// 11 色と 7 色で決まる鍵（元のテーマの値は使わない）と、組に入る鍵。
// theme.ts・hata-theme.ts とは互いに読み込み合うので、読み込みの途中で HATA_EXTRA_KEYS を読まないよう、初めて使うときに作る
let keySets: { from: ReadonlySet<string>; ground: ReadonlySet<string> } | null = null;

function sets() {
	keySets ??= {
		from: new Set(['accent', 'accentedBg', 'bg', 'fg', 'fgHighlighted', 'fgOnAccent', 'panel', 'panelHighlight', 'divider', ...HATA_EXTRA_KEYS]),
		ground: new Set(HATA_MISSKEY_PAIRS.flat().filter((k): k is string => k != null)),
	};
	return keySets;
}

const WHITE: Rgba = [255, 255, 255, 1];
const BLACK: Rgba = [0, 0, 0, 1];
const roundRgb = (c: Rgba): Rgba => [Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), c[3]];
const withAlpha = (c: Rgba, a: number) => toCss([c[0], c[1], c[2], a]);
const col = (s: string): Rgba => parseColor(s) ?? BLACK;

/** 元のテーマの値（土台を混ぜて解決したもの）。色は css の形に、`"` で始まる文字の値はそのまま */
function rawProps(theme: Theme): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(compileSafe(theme))) {
		const c = parseColor(v);
		if (c) out[k] = toCss(c);
		else out[k] = v;
	}
	return out;
}

/** 色として読める元の値だけ */
function rawColors(theme: Theme): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(rawProps(theme))) if (parseColor(v)) out[k] = v;
	return out;
}

/** 7 色（リンク・メンション・ハッシュタグ・リノート・成功・注意・誤り）。props にあればそれを、無ければモックの full() の色を、カードと背景の上で読めるようにして使う */
export function hataExtraColors(theme: HataTheme): Record<HataExtraKey, string> {
	const t = theme.hataLook.tokens, light = theme.base === 'light';
	const P = col(t.panel), B = col(t.bg), G = [P, B];
	const own = rawColors(theme);
	const fallback: Record<HataExtraKey, string> = {
		link: t.accent,
		mention: t.accent,
		hashtag: light ? '#a3480c' : '#ffa36b',
		renote: light ? '#157a63' : '#4fd1b0',
		success: light ? '#3f7d17' : '#8fd16a',
		warn: light ? '#8a6200' : '#f0c050',
		error: light ? '#c8384f' : '#ff9c96',
	};
	return Object.fromEntries(HATA_EXTRA_KEYS.map(k => {
		const v = Object.hasOwn(theme.props ?? {}, k) && own[k] ? over(col(own[k]), P) : col(fallback[k]);
		return [k, toHex(readable(v, G))];
	})) as Record<HataExtraKey, string>;
}

/** HataTheme を、Misskey UI の変数の値（resolveThemeProps と同じ形）にする（モックの misskey）。土台の鍵をすべて含む */
export function hataMisskeyProps(theme: HataTheme): Record<string, string> {
	const light = theme.base === 'light';
	const tk: HataLookTokens = theme.hataLook.tokens;
	const mk = hataExtraColors(theme);
	const P = col(tk.panel), B = col(tk.bg), X = col(tk.text), G0 = [P, B];
	const sa = col(tk.accentSoft)[3];

	// Misskey UI は選択中の地の上にアクセントの字を置くので、そこでも読める明るさにする
	let a0 = col(tk.accent);
	for (let i = 0; i < 12; i++) {
		const n = readable(a0, [...G0, ...G0.map(g => over([a0[0], a0[1], a0[2], sa], g))]);
		if (n === a0) break;
		a0 = n;
	}
	const accent = toHex(a0), accentSoft = withAlpha(a0, sa), A = col(accent);
	const on = col(tk.onAccent), E = (k: HataExtraKey) => col(mk[k]);

	const info = roundRgb(mix(P, A, light ? 0.1 : 0.16));
	const warn = roundRgb(mix(P, E('warn'), light ? 0.12 : 0.16));
	const hsl = toHsl(A);
	const gB = readable(fromHsl([hsl[0] + 20, hsl[1], hsl[2], hsl[3]]), [on]);
	const btn = roundRgb(mix(col(tk.panel2), X, 0.05));
	const base = rawProps({ id: '', name: '', author: '', base: light ? 'light' : 'dark', props: {} });

	const auto: Record<string, string> = {
		...base,
		accent, accentedBg: accentSoft, focus: withAlpha(A, 0.3), bg: tk.bg, fg: tk.text, fgHighlighted: tk.text, fgOnAccent: tk.onAccent,
		fgOnWhite: toHex(readable(A, [WHITE])), divider: tk.line, indicator: accent,
		panel: tk.panel, panelHighlight: tk.panel2, panelHeaderBg: tk.panel, panelHeaderFg: tk.text, windowHeader: withAlpha(P, 0.85),
		popup: tk.panel, header: withAlpha(P, 0.7), navBg: tk.panel, navFg: tk.text, navActive: accent, navIndicator: accent,
		pageHeaderBg: tk.bg, pageHeaderFg: tk.text,
		// 製品で使っているのに、どのテーマも決めていない 4 つ
		fgMuted: tk.muted, fgTransparent: tk.sub, fgTransparentWeak: tk.muted, fgOnPanel: tk.text,
		...mk, mentionMe: mk.mention, renoteHover: toHex(mix(E('renote'), X, 0.2)), nameHover: tk.text, dateLabelFg: tk.text,
		scrollbarHandle: withAlpha(X, 0.2), scrollbarHandleHover: withAlpha(X, 0.4),
		infoBg: toHex(info), infoFg: toHex(readable(X, [info])), infoWarnBg: toHex(warn), infoWarnFg: toHex(readable(X, [warn])),
		folderHeaderBg: withAlpha(X, 0.05), folderHeaderHoverBg: withAlpha(X, 0.1),
		buttonBg: tk.panel2, buttonHoverBg: toHex(btn), buttonGradateA: accent, buttonGradateB: toHex(gB),
		switchBg: withAlpha(X, 0.15), switchOffBg: withAlpha(X, light ? 0.3 : 0.2), switchOffFg: light ? tk.panel : tk.text,
		switchOnBg: accent, switchOnFg: tk.onAccent, inputBorder: tk.line2, inputBorderHover: tk.muted, messageBg: tk.bg,
		deckBg: toHex(roundRgb(mix(B, BLACK, light ? 0.04 : 0.2))), htmlThemeColor: tk.bg, chatReadBg: toHex(roundRgb(mix(B, P, 0.4))),
	};

	const own = theme.props ?? {};
	if (Object.keys(own).length === 0) return auto;

	// 元のテーマが決めた細部の色（11 色と 7 色で決まらず、文字と地の組にも入らないもの）は残す
	const { from: FROM, ground: GROUND } = sets();
	const was = rawProps(theme), o = { ...auto };
	for (const k of Object.keys(own)) if (was[k] != null && !FROM.has(k) && !GROUND.has(k)) o[k] = was[k];

	// 文字と地の組は、地ごとにまとめて、全部読めるときだけ元の色を使う
	const softA = col(accentSoft)[3];
	for (const bgk of new Set(HATA_MISSKEY_PAIRS.map(x => x[1]).filter((k): k is string => k != null))) {
		const fs = HATA_MISSKEY_PAIRS.filter(x => x[1] === bgk).map(x => x[0]);
		const c = { ...o };
		for (const k of [bgk, ...fs]) if (k in own && !FROM.has(k) && was[k] != null && parseColor(was[k])) c[k] = was[k];
		let G = over(col(c[bgk]), B);
		if (bgk.startsWith('buttonGradate') && contrast(on, G) < 4.5) {
			G = readable(G, [on]);
			c[bgk] = toHex(G);
		}
		// 選択中の項目は、淡いアクセントの上でも読めるようにする
		const on2 = over(col(accentSoft), G);
		const gs = (f: string) => f === 'navActive' ? [G, on2] : [G];
		for (const f of fs) {
			if (!FROM.has(f) && gs(f).some(g => contrast(over(col(c[f]), g), g) < 4.5)) c[f] = toHex(readable(over(col(c[f]), G), gs(f)));
		}
		const allRead = fs.every(f => contrast(over(col(c[f]), G), G) >= 4.5);
		const navOk = bgk !== 'navBg' || contrast(A, over([A[0], A[1], A[2], softA], G)) >= 4.5;
		if (allRead && navOk) for (const k of [bgk, ...fs]) o[k] = c[k];
	}
	return o;
}

const quote = (v: unknown) => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' ')}'`;
const key = (k: string) => /^[A-Za-z_]\w*$/.test(k) ? k : quote(k);

/**
 * テーマコード（JSON5）に書き出す（モックの file）。ほかの Misskey サーバーでも使えるよう、props に読み替えた色を書き、
 * Hatask の配色（hataLook）を添える。
 */
export function hataThemeCode(theme: HataTheme): string {
	const mi = hataMisskeyProps(theme), t = theme.hataLook.tokens;
	const props: Record<string, string> = {
		...theme.props,
		...hataTokenProps(t),
		...Object.fromEntries(['navBg', 'navFg', 'buttonBg', 'buttonGradateA', 'buttonGradateB', 'inputBorder'].map(k => [k, mi[k]])),
		...hataExtraColors(theme),
	};
	const lines = [
		'{',
		`\tid: ${quote(theme.id)},`,
		`\tname: ${quote(theme.name)},`,
		`\tauthor: ${quote(theme.author)},`,
		...(theme.desc ? [`\tdesc: ${quote(theme.desc)},`] : []),
		`\tbase: '${theme.base}',`,
		'\tprops: {',
		...Object.entries(props).map(([k, v]) => `\t\t${key(k)}: ${quote(v)},`),
		'\t},',
		...(theme.codeHighlighter ? [`\tcodeHighlighter: ${JSON.stringify(theme.codeHighlighter)},`] : []),
		'\thataLook: {',
		'\t\tversion: 1,',
		`\t\tpattern: ${quote(theme.hataLook.pattern ?? 'none')},`,
		'\t\ttokens: {',
		...HATA_LOOK_TOKEN_KEYS.map(k => `\t\t\t${k}: ${quote(t[k])},`),
		'\t\t},',
		'\t},',
		'}',
	];
	return `${lines.join('\n')}\n`;
}
