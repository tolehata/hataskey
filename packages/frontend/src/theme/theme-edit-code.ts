/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマのカスタマイズの「テーマコード」。読めないコードは行の番号つきで知らせ、反映も保存もしない。
// 書き出すときは、元のテーマの props の鍵とコードの色分け（codeHighlighter）を残す。

import JSON5 from 'json5';
import { toUnicode } from 'punycode.js';
import { host } from '@@/js/config.js';
import { validateTheme } from '@/theme.js';
import type { Theme } from '@/theme.js';
import { $i } from '@/i.js';
import { hataThemeCode } from './hata-misskey.js';
import { isHataTheme } from './hata-theme.js';
import { toMovedTheme } from './theme-admit.js';
import { buildEditedTheme } from './theme-edit.js';
import type { ThemeEdit } from './theme-edit.js';

/** 読み込むテーマコードの上限（字） */
export const THEME_CODE_LIMIT = 200_000;

export type ThemeCodeError = { ok: false; reason: 'syntax'; line: number } | { ok: false; reason: 'format' | 'tooLarge' };

/** テーマコードを読む。JSON5 の誤りは行の番号を返す。hataLook があるのに色が読めないものは形式の誤り */
export function readThemeCodeAt(code: string): { ok: true; theme: Theme } | ThemeCodeError {
	if (code.length > THEME_CODE_LIMIT) return { ok: false, reason: 'tooLarge' };
	let parsed: unknown;
	try {
		parsed = JSON5.parse(code);
	} catch (err) {
		const line = (err as { lineNumber?: unknown }).lineNumber;
		return { ok: false, reason: 'syntax', line: typeof line === 'number' ? line : 1 };
	}
	if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed) || !validateTheme(parsed)) return { ok: false, reason: 'format' };
	const theme = parsed as Theme;
	if (Object.hasOwn(theme, 'hataLook') && !isHataTheme(theme)) return { ok: false, reason: 'format' };
	return { ok: true, theme };
}

/** 編集中のテーマのテーマコード */
export function editCode(e: ThemeEdit, meta: { id: string; author: string }): string {
	return hataThemeCode(buildEditedTheme(e, meta));
}

/**
 * テーマコードを編集に反映する。読めたら名前・説明・色・模様をコードのものにし、コードの props とコードの色分けも引き継ぐ。
 * もとにしたテーマ（from）と上書きする id は変えない。
 */
export function applyCode(e: ThemeEdit, code: string, opts: { fix?: boolean } = {}): { ok: true; edit: ThemeEdit } | ThemeCodeError {
	const r = readThemeCodeAt(code);
	if (!r.ok) return r;
	const src = isHataTheme(r.theme) ? r.theme : toMovedTheme(r.theme, { fix: opts.fix ?? true });
	const t = src.hataLook.tokens;
	return {
		ok: true,
		edit: {
			...e,
			name: r.theme.name,
			desc: r.theme.desc ?? '',
			four: { bg: t.bg, panel: t.panel, text: t.text, accent: t.accent },
			manual: {},
			pattern: src.hataLook.pattern ?? 'none',
			pristine: true,
			source: src,
			codeDraft: null,
			flipped: null,
		},
	};
}

/** 作るテーマの作者（@ユーザー名@サーバー） */
export function themeAuthor(): string {
	return `@${$i?.username ?? ''}@${toUnicode(host)}`;
}
