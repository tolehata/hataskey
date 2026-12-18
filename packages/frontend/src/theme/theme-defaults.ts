/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 既定のテーマと、今の明暗で使うテーマを決める。テーマの既定はここだけで決める。
// 引き継いだ人は Hataskey の芽吹き（hata-sprout・hata-firefly）、それ以外（ログインしていない人を含む）は CherryPick（l-cherrypick・d-cherrypick）。
// セーフモードは、引き継ぎに関係なく CherryPick のまま。

import JSON5 from 'json5';
import defaultLightTheme from '@@/themes/l-cherrypick.json5';
import defaultDarkTheme from '@@/themes/d-cherrypick.json5';
import { validateTheme } from '@/theme.js';
import type { Theme } from '@/theme.js';
import { instance } from '@/instance.js';
import { findHataBuiltinTheme, hataBuiltinTheme } from './hata-builtin-themes.js';
import { convertToHataTheme, hataReplacementId, isHataTheme } from './hata-theme.js';

export type ThemeScheme = 'light' | 'dark';

function misskeyDefault(scheme: ThemeScheme): Theme {
	return (scheme === 'dark' ? defaultDarkTheme : defaultLightTheme) as Theme;
}

export function builtinDefaultTheme(scheme: ThemeScheme, moved: boolean): Theme {
	if (moved) return hataBuiltinTheme(scheme === 'dark' ? 'firefly' : 'sprout');
	return misskeyDefault(scheme);
}

/** サーバーの既定のテーマ（コントロールパネルで決めたもの）。無い・壊れていれば null */
export function serverDefaultTheme(scheme: ThemeScheme): Theme | null {
	const code = scheme === 'dark' ? instance.defaultDarkTheme : instance.defaultLightTheme;
	if (typeof code !== 'string' || code === '') return null;
	try {
		const theme = JSON5.parse(code);
		return theme != null && typeof theme === 'object' && validateTheme(theme) ? theme as Theme : null;
	} catch {
		return null;
	}
}

// 同じテーマを何度も変換しない（prefer の値は変わるまで同じもの）
const converted = new WeakMap<Theme, Theme>();

/** 引き継いだ人に見せる形にする。Hataskey のテーマはそのまま、芽吹きは組み込みに置き換え、ほかは変換する */
function asMoved(theme: Theme): Theme {
	if (isHataTheme(theme)) return theme;
	const replacement = hataReplacementId(theme.id);
	const builtin = replacement ? findHataBuiltinTheme(replacement) : null;
	if (builtin) return builtin;
	let t = converted.get(theme);
	if (t == null) {
		t = convertToHataTheme(theme);
		converted.set(theme, t);
	}
	return t;
}

/** 今の明暗で当てるテーマ。セーフモード → 自分のテーマ → サーバーの既定 → 組み込みの既定 の順 */
export function effectiveTheme(scheme: ThemeScheme, opts: { safeMode: boolean; moved: boolean; own: Theme | null }): Theme {
	if (opts.safeMode) return misskeyDefault(scheme);
	const chosen = opts.own ?? serverDefaultTheme(scheme);
	if (chosen == null) return builtinDefaultTheme(scheme, opts.moved);
	return opts.moved ? asMoved(chosen) : chosen;
}
