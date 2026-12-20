/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: テーマの地の模様。`hatask:<id>` は Hata Look のそのテーマの模様（HATA_LOOK_BLENDS）を、
// ほかはテーマの色から作る（モック theme-convert.js の PATTERN と同じ）。

import { HATA_LOOK_BLENDS, isHataLookTheme } from '@/utility/hata-look.js';
import type { HataLookTheme, HataLookTokens } from '@/utility/hata-look.js';
import { fromHsl, parseColor, toCss, toHex, toHsl } from './hata-color.js';
import type { HataLookPattern } from './hata-theme.js';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const alpha = (h: string, a: number) => {
	const c = parseColor(h) ?? [0, 0, 0, 1];
	return toCss([c[0], c[1], c[2], a]);
};
const hueOf = (h: string, d: number) => {
	const x = toHsl(parseColor(h) ?? [0, 0, 0, 1]);
	return toHex(fromHsl([x[0] + d, Math.max(0.45, x[1]), clamp(x[2], 0.4, 0.66)]));
};
const svg = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;

const PATTERN: Record<Exclude<HataLookPattern, 'none' | `hatask:${string}`>, (t: HataLookTokens, light: boolean) => string> = {
	blend: (t, light) => `radial-gradient(120% 90% at 0% 0%, ${alpha(t.accent, light ? 0.16 : 0.2)}, transparent 55%), radial-gradient(110% 90% at 100% 10%, ${alpha(hueOf(t.accent, 70), 0.16)}, transparent 55%), radial-gradient(120% 100% at 50% 110%, ${alpha(hueOf(t.accent, -60), 0.14)}, transparent 60%)`,
	grid: t => `repeating-linear-gradient(0deg, ${alpha(t.accent, 0.09)} 0 1px, transparent 1px 22px), repeating-linear-gradient(90deg, ${alpha(t.accent, 0.09)} 0 1px, transparent 1px 22px)`,
	rule: t => `repeating-linear-gradient(0deg, ${alpha(t.text, 0.07)} 0 1px, transparent 1px 26px)`,
	dots: t => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="4" cy="4" r="1.2" fill="${t.accent}" fill-opacity=".28"/></svg>`),
	snow: t => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" fill="none" stroke="${t.accent}" stroke-opacity=".26" stroke-width="1.4" stroke-linecap="round">${
		[[28, 30, 11], [88, 82, 15]].map(([x, y, r]) => [0, 60, 120].map(a => `<path transform="rotate(${a} ${x} ${y})" d="M${x - r} ${y}H${x + r}M${x - r * 0.62} ${y - r * 0.3}l${r * 0.24} ${r * 0.3}l${-r * 0.24} ${r * 0.3}M${x + r * 0.62} ${y - r * 0.3}l${-r * 0.24} ${r * 0.3}l${r * 0.24} ${r * 0.3}"/>`).join('')).join('')
	}</svg>`),
};

function hataskLook(pattern: HataLookPattern): HataLookTheme | null {
	if (!pattern.startsWith('hatask:')) return null;
	const id = pattern.slice(7);
	return isHataLookTheme(id) ? id : null;
}

/** 地の模様（`--hl-bg-image` の値）。模様が無ければ 'none'。 */
const PATTERN_NAMES: readonly string[] = ['none', 'blend', 'grid', 'rule', 'dots', 'snow'];

export function isHataLookPattern(v: unknown): v is HataLookPattern {
	if (typeof v !== 'string') return false;
	if (PATTERN_NAMES.includes(v)) return true;
	return v.startsWith('hatask:') && isHataLookTheme(v.slice(7));
}

export function hataPatternImage(pattern: HataLookPattern, tokens: HataLookTokens, light: boolean): string {
	const look = hataskLook(pattern);
	if (look != null) return HATA_LOOK_BLENDS[look]?.bgImage ?? 'none';
	if (pattern === 'none' || !Object.hasOwn(PATTERN, pattern)) return 'none';
	return PATTERN[pattern as keyof typeof PATTERN](tokens, light);
}

/** 選択中のピル・＋の塗り（`--hl-accent-fill` の値）。 */
export function hataPatternFill(pattern: HataLookPattern, tokens: HataLookTokens): string {
	const look = hataskLook(pattern);
	if (look != null) return HATA_LOOK_BLENDS[look]?.fill ?? tokens.accent;
	return tokens.accent;
}
