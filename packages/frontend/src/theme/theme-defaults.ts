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

function serverDefaultCode(scheme: ThemeScheme): string | null {
	const code = scheme === 'dark' ? instance.defaultDarkTheme : instance.defaultLightTheme;
	return typeof code === 'string' && code !== '' ? code : null;
}

/**
 * 引き継ぐ前の人の prefer に保存するサーバーの既定。変更前と同じく JSON.parse で読み、読めなければ null（保存しない）。
 * 中身は確かめない（変更前と同じ値を保存するため）
 */
export function legacyServerDefaultTheme(scheme: ThemeScheme): Theme | null {
	const code = serverDefaultCode(scheme);
	if (code == null) return null;
	try {
		return JSON.parse(code) as Theme;
	} catch {
		return null;
	}
}

// 同じコードからは同じものを返す（引き継いだ人は描くたびに読むので、変換の控え（WeakMap）が当たるように）
const serverDefaults: Record<ThemeScheme, { code: string; theme: Theme | null } | null> = { light: null, dark: null };

/** 引き継いだ人に当てるサーバーの既定（コントロールパネルで決めたもの）。JSON5 で読み、テーマとして正しくなければ null */
export function serverDefaultTheme(scheme: ThemeScheme): Theme | null {
	const code = serverDefaultCode(scheme);
	if (code == null) return null;
	const cached = serverDefaults[scheme];
	if (cached?.code === code) return cached.theme;
	let theme: Theme | null = null;
	try {
		const parsed = JSON5.parse(code);
		theme = parsed != null && typeof parsed === 'object' && validateTheme(parsed) ? parsed as Theme : null;
	} catch {
		theme = null;
	}
	serverDefaults[scheme] = { code, theme };
	return theme;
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

/**
 * 今の明暗で当てるテーマ。セーフモード → 自分のテーマ → （引き継いだ人だけ）サーバーの既定 → 組み込みの既定 の順。
 * 引き継ぐ前の人は今までどおり、サーバーの既定は prefer に保存されてから当たる（boot/common.ts）
 */
export function effectiveTheme(scheme: ThemeScheme, opts: { safeMode: boolean; moved: boolean; own: Theme | null }): Theme {
	if (opts.safeMode) return misskeyDefault(scheme);
	if (!opts.moved) return opts.own ?? misskeyDefault(scheme);
	const chosen = opts.own ?? serverDefaultTheme(scheme);
	if (chosen == null) return builtinDefaultTheme(scheme, opts.moved);
	return asMoved(chosen);
}
