/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import defaultDarkTheme from '@@/themes/d-cherrypick.json5';
import type { Theme } from '@/theme.js';
import { resolveThemeProps } from '@/theme.js';

let cached: Record<string, string> | null = null;

/**
 * 本物の既定の暗いテーマ（d-cherrypick）を、applyTheme が <html> に書く `--MI_THEME-*` の全部に直した値。
 * 板の中の本物の画面を、使う人のテーマ（明るい・別の新しい見た目）に関わらず暗い既定で描くために、板の入れ物に置く。
 * 土台の混ぜ方も compile も theme.ts の resolveThemeProps と同じ。画面（document）の変数は読まない。
 * 呼ぶたびに別の入れ物を返す（受け取った側が書き換えても次に響かない）。
 */
export function darkBaseVars(): Record<string, string> {
	if (cached == null) {
		cached = Object.fromEntries(
			Object.entries(resolveThemeProps(defaultDarkTheme as Theme)).map(([k, v]) => [`--MI_THEME-${k}`, String(v)]),
		);
	}
	return { ...cached };
}
