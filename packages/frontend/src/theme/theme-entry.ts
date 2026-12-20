/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマを適用・保存する入口。引き継いだアカウントでは、どの入口から来た Misskey のテーマも
// ここで Hataskey のテーマに変換してから使う（ロック）。ロックするかどうかは、ここだけで決める。
// 引き継ぐ前の人には、今までと同じ値をそのまま保存する。

import JSON5 from 'json5';
import { addTheme, getBuiltinThemes, parseThemeCode, validateTheme } from '@/theme.js';
import type { Theme } from '@/theme.js';
import { prefer } from '@/preferences.js';
import { deepClone } from '@/utility/clone.js';
import { findHataBuiltinTheme, getHataBuiltinThemes } from './hata-builtin-themes.js';
import { isHataTheme } from './hata-theme.js';
import { toMovedTheme } from './theme-admit.js';
import { isAutoMoved, themeMoved } from './theme-moved.js';

/** 引き継いでいなければそのまま、引き継いでいれば Hataskey のテーマにしたもの */
export function admitTheme(theme: Theme): Theme {
	return themeMoved.value ? toMovedTheme(theme, { fix: prefer.s.themeReadableFix }) : theme;
}

/** 追加したテーマの一覧に入れる。同じ id があればその位置で置き換える */
function upsertTheme(theme: Theme): void {
	const themes = prefer.s.themes;
	const i = themes.findIndex(t => t.id === theme.id);
	prefer.commit('themes', i === -1 ? [...themes, theme] : themes.map((t, j) => (j === i ? theme : t)));
}

/**
 * ライト・ダークで使うテーマを保存する。引き継いだあとは変換したものを保存し、Hataskey の組み込みでないものは
 * 追加したテーマの一覧にも入れる（一覧から選び直せるように）。
 */
export function commitSchemeTheme(scheme: 'light' | 'dark', theme: Theme | null): void {
	const key = scheme === 'light' ? 'lightTheme' : 'darkTheme';
	if (theme == null) {
		prefer.commit(key, null);
		return;
	}
	const t = admitTheme(theme);
	if (themeMoved.value && findHataBuiltinTheme(t.id) == null && !prefer.s.themes.some(x => x.id === t.id && x === t)) upsertTheme(t);
	prefer.commit(key, t);
}

/**
 * テーマのコードを読んで、追加したテーマに入れる。引き継ぐ前は今までどおり（入れ済み・組み込みと同じ id はエラー）。
 * 引き継いだあとは変換して入れ、同じ id があれば置き換える（同じファイルを何度入れても 1 つ）。
 */
export async function installThemeCode(code: string): Promise<Theme> {
	if (!themeMoved.value) {
		const theme = parseThemeCode(code);
		const builtins = await getBuiltinThemes();
		if (builtins.some(t => t.id === theme.id)) throw new Error('builtin theme');
		if (prefer.s.themes.some(t => t.id === theme.id)) throw new Error('already exists');
		prefer.commit('themes', [...prefer.s.themes, theme]);
		return theme;
	}
	let parsed: unknown;
	try {
		parsed = JSON5.parse(code);
	} catch {
		throw new Error('Failed to parse theme json');
	}
	if (parsed == null || typeof parsed !== 'object' || !validateTheme(parsed)) throw new Error('This theme is invaild');
	const theme = admitTheme(parsed as Theme);
	upsertTheme(theme);
	return theme;
}

/** 選べる組み込みのテーマ。引き継いだあとは Hataskey の組み込みだけ（Misskey の組み込みは使えない） */
export function builtinThemeChoices(misskey: Theme[]): Theme[] {
	return themeMoved.value ? getHataBuiltinThemes() : misskey;
}

/** 一覧に出すテーマ。引き継いだあとは Hataskey のテーマだけ（変換していないものは出さない） */
export function listedThemes(themes: Theme[]): Theme[] {
	return themeMoved.value ? themes.filter(t => isHataTheme(t)) : themes;
}

/**
 * テーマの作成画面で作ったテーマを、追加したテーマに入れて今の明暗で使う。引き継いだあとは変換して入れる。
 * 画面の編集中のテーマ（同じオブジェクトを書き換え続ける）とは切り離して保存する。保存したもの（変換したもの）を返す
 */
export async function saveNewTheme(theme: Theme, scheme: 'light' | 'dark'): Promise<Theme> {
	const copy = deepClone(theme);
	await addTheme(copy);
	const saved = admitTheme(copy);
	commitSchemeTheme(scheme, saved);
	return saved;
}

/**
 * 追加したテーマを、同じ id のまま中身だけ置き換える（カスタマイズの「上書き」）。ライト・ダークでそのテーマを使っていれば、
 * 新しい中身に替える。上書きで明暗が変わったら、合わなくなった側は既定のテーマに戻す（表示を切り替えないため）。
 * 引き継いだあとは変換したものを保存する。保存したもの（編集中のものとは別のもの）を返す
 */
export async function overwriteTheme(theme: Theme): Promise<Theme> {
	const saved = admitTheme(deepClone(theme));
	upsertTheme(saved);
	const fits = saved.base === 'dark' ? 'darkTheme' : 'lightTheme';
	const other = fits === 'darkTheme' ? 'lightTheme' : 'darkTheme';
	if (prefer.s[fits]?.id === saved.id) prefer.commit(fits, saved);
	if (prefer.s[other]?.id === saved.id) prefer.commit(other, null);
	return saved;
}

/**
 * 引き継いだアカウントの端末で、変換していないテーマ（同期・設定の復元・引き継ぐ前の端末から入ったもの）を変換して保存し直す。
 * 一覧は元の位置で置き換え、同じテーマは 1 つにする。変えたら true。引き継いでいなければ何もしない。
 * 自動統合（auto: true）のアカウントでは、追加済みのテーマ（themes）を 1 文字も触らず、lightTheme・darkTheme だけを変換する。
 */
export function convertDeviceThemes(): boolean {
	if (!themeMoved.value) return false;
	let changed = false;
	if (isAutoMoved.value) {
		for (const scheme of ['light', 'dark'] as const) {
			const key = scheme === 'light' ? 'lightTheme' : 'darkTheme';
			const t = prefer.s[key];
			if (t != null && !isHataTheme(t)) {
				prefer.commit(key, toMovedTheme(t, { fix: prefer.s.themeReadableFix }));
				changed = true;
			}
		}
		return changed;
	}
	const themes = prefer.s.themes;
	const seen = new Set<string>();
	const next: Theme[] = [];
	for (const t of themes) {
		const m = toMovedTheme(t, { fix: prefer.s.themeReadableFix });
		if (m !== t) changed = true;
		if (seen.has(m.id)) {
			changed = true;
			continue;
		}
		seen.add(m.id);
		next.push(m);
	}
	if (changed) prefer.commit('themes', next);
	for (const scheme of ['light', 'dark'] as const) {
		const t = scheme === 'light' ? prefer.s.lightTheme : prefer.s.darkTheme;
		if (t != null && !isHataTheme(t)) {
			commitSchemeTheme(scheme, t);
			changed = true;
		}
	}
	return changed;
}
