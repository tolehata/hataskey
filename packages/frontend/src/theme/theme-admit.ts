/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマを引き継いだ人に見せる形。DOM も prefer も使わない。
// 同じテーマからは必ず同じ id と中身になる（引き継ぎを 2 回しても、ほかの端末と同時に引き継いでも、同じテーマが 2 つ並ばない）。
// id は、Hataskey のテーマならそのまま、芽吹き・蛍（以前の組み込み）は Hataskey の組み込み、ほかは moved-<元の id>。

import type { Theme } from '@/theme.js';
import { HATA_LOOK_THEMES, HATA_LOOK_TOKENS, toHataLook } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { findHataBuiltinTheme } from './hata-builtin-themes.js';
import { labDistance, parseColor } from './hata-color.js';
import type { Rgba } from './hata-color.js';
import { convertToHataTheme, hataReplacementId, isHataTheme } from './hata-theme.js';
import type { HataTheme } from './hata-theme.js';

const MOVED_PREFIX = 'moved-';

/** 引き継いだ人に見せるときの id */
export function movedThemeId(theme: Theme): string {
	if (isHataTheme(theme)) return theme.id;
	const replacement = hataReplacementId(theme.id);
	if (replacement != null && findHataBuiltinTheme(replacement) != null) return replacement;
	return MOVED_PREFIX + theme.id;
}

// 同じテーマを何度も変換しない（prefer の値は変わるまで同じもの）。読みやすさの調整の有無で分ける
const cache = { fix: new WeakMap<Theme, HataTheme>(), raw: new WeakMap<Theme, HataTheme>() };

/**
 * 引き継いだ人に見せる形にする。Hataskey のテーマはそのまま（同じもの）、芽吹き・蛍は Hataskey の組み込み、
 * ほかは Hataskey のテーマに変換して id を moved-<元の id> にする。fix は読みやすさの調整（既定はする）。
 */
export function toMovedTheme(theme: Theme, opts: { fix?: boolean } = {}): HataTheme {
	if (isHataTheme(theme)) return theme;
	const replacement = hataReplacementId(theme.id);
	const builtin = replacement ? findHataBuiltinTheme(replacement) : null;
	if (builtin) return builtin;
	const fix = opts.fix ?? true;
	const memo = fix ? cache.fix : cache.raw;
	let t = memo.get(theme);
	if (t == null) {
		t = { ...convertToHataTheme(theme, { fix }), id: movedThemeId(theme) };
		memo.set(theme, t);
	}
	return t;
}

// 季節のテーマは「近い配色」に出さない
const SEASONAL = new Set<HataLookTheme>(['holly', 'shogatsu', 'noel']);
const color = (v: string): Rgba => parseColor(v) ?? [0, 0, 0, 1];

/**
 * 明暗が同じ Hatask の配色のうち、地・面・アクセントが近いものから n 個（引き継ぎのウィザードの「近い配色」）。
 * 近さは OKLab の距離で、地 + 面 × 0.7 + アクセント × 1.1。季節のテーマは出さない。
 */
export function nearestHataLooks(theme: Theme, n = 3): HataLookTheme[] {
	const t = toMovedTheme(theme).hataLook.tokens;
	const light = (theme.base ?? theme.kind) === 'light';
	const [bg, panel, accent] = [color(t.bg), color(t.panel), color(t.accent)];
	return HATA_LOOK_THEMES
		.filter(k => !SEASONAL.has(k) && toHataLook(k).light === light)
		.map(k => {
			const o = HATA_LOOK_TOKENS[k];
			return [k, labDistance(bg, color(o.bg)) + labDistance(panel, color(o.panel)) * 0.7 + labDistance(accent, color(o.accent)) * 1.1] as const;
		})
		.sort((a, b) => a[1] - b[1])
		.slice(0, n)
		.map(x => x[0]);
}
