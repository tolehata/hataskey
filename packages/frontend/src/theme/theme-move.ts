/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマの引き継ぎ（Misskey のテーマから Hataskey のテーマへの一本化）を実行する。
// 順番は固定：①控え（registry の themeBeforeMove）を書く → ②変換して themes・lightTheme・darkTheme を保存 → ③最後に印（themeMoved）。
// 印より前で失敗したら、テーマを引き継ぐ前の値に戻し、印は書かない（ロックされず、もう一度実行できる）。
// 印の書き込みだけが失敗したときは、保存した Hataskey のテーマはそのまま残す（引き継ぐ前の人にも使えるテーマなので）。

import type { Theme } from '@/theme.js';
import { prefer } from '@/preferences.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { findHataBuiltinTheme, hataBuiltinTheme } from './hata-builtin-themes.js';
import type { HataTheme } from './hata-theme.js';
import { nearestHataLooks, toMovedTheme } from './theme-admit.js';
import { effectiveTheme } from './theme-defaults.js';
import { THEME_MOVED_SCOPE, writeThemeMoved } from './theme-moved.js';

export const THEME_BEFORE_MOVE_KEY = 'themeBeforeMove';
export { THEME_AUTO_MOVE_VERSION } from './theme-move-version.js';
const LOOK_SCOPE = ['client', 'hatagoes'];
const LOOK_KEY = 'look';

export type ThemeMoveSelection = { light: Theme; dark: Theme; more: Theme[]; fix: boolean };
export type ThemeBeforeMove = { version: 1; at: string; lightTheme: Theme | null; darkTheme: Theme | null; themes: Theme[]; look: unknown };

async function registryGet(scope: readonly string[], key: string): Promise<unknown> {
	try {
		return await misskeyApi('i/registry/get', { scope: [...scope], key });
	} catch (err) {
		if ((err as { code?: string } | null)?.code === 'NO_SUCH_KEY') return undefined;
		throw err;
	}
}

/** 控えを書く。前に書いた控え（引き継ぐ前の値）があれば、上書きしない */
async function writeBackup(now: string): Promise<void> {
	const existing = await registryGet(THEME_MOVED_SCOPE, THEME_BEFORE_MOVE_KEY);
	if ((existing as { version?: unknown } | null | undefined)?.version === 1) return;
	const look = await registryGet(LOOK_SCOPE, LOOK_KEY);
	const value: ThemeBeforeMove = {
		version: 1,
		at: now,
		lightTheme: prefer.s.lightTheme ?? null,
		darkTheme: prefer.s.darkTheme ?? null,
		themes: prefer.s.themes,
		look: look ?? null,
	};
	await misskeyApi('i/registry/set', { scope: [...THEME_MOVED_SCOPE], key: THEME_BEFORE_MOVE_KEY, value });
}

/**
 * テーマを引き継ぐ。count は引き継いだテーマの数（ライト・ダーク・選んだほかのテーマ・追加済みのテーマの、重ならない数）。
 * 失敗したら投げる（控えと印のどちらで失敗したかに関わらず、ロックはされておらず、テーマは引き継ぐ前に戻っている）。
 */
export async function runThemeMove(sel: ThemeMoveSelection, now = new Date()): Promise<{ count: number; light: HataTheme; dark: HataTheme }> {
	const at = now.toISOString();
	await writeBackup(at);

	const opts = { fix: sel.fix };
	const light = toMovedTheme(sel.light, opts);
	const dark = toMovedTheme(sel.dark, opts);
	const list: HataTheme[] = [];
	const seen = new Set<string>();
	const push = (t: HataTheme) => {
		if (seen.has(t.id)) return;
		seen.add(t.id);
		list.push(t);
	};
	for (const t of prefer.s.themes) push(toMovedTheme(t, opts));
	for (const t of sel.more) push(toMovedTheme(t, opts));
	for (const t of [light, dark]) if (findHataBuiltinTheme(t.id) == null) push(t);
	const count = new Set([...list.map(t => t.id), light.id, dark.id]).size;

	// 印を書き終えるまでのどこで失敗しても（端末への保存・端末間の同期・印）、テーマを引き継ぐ前に戻す。
	// 読みやすさの調整も、ウィザードで選んだ値をテーマのページと同じ設定に残す
	const before = { themes: prefer.s.themes, lightTheme: prefer.s.lightTheme, darkTheme: prefer.s.darkTheme, themeReadableFix: prefer.s.themeReadableFix };
	try {
		await Promise.all([
			prefer.commit('themes', list),
			prefer.commit('lightTheme', light),
			prefer.commit('darkTheme', dark),
			prefer.commit('themeReadableFix', sel.fix),
		]);
		await writeThemeMoved({ version: 1, at });
	} catch (err) {
		const undo = (Object.keys(before) as (keyof typeof before)[]).map(key => {
			try {
				return Promise.resolve(prefer.commit(key, before[key] as never)).catch(() => {});
			} catch {
				return Promise.resolve();
			}
		});
		await Promise.all(undo);
		throw err;
	}
	return { count, light, dark };
}

/**
 * ウィザードのライト・ダークの段の候補。「これまでの配色」（今その側で当てているテーマ）・「Hatask で使用中」（Hatask の配色の明暗が
 * 同じときだけ）・「近い配色」（3 つ）。
 */
export function themeMoveCandidates(scheme: 'light' | 'dark', hatask: HataLookTheme | null): { current: Theme; hatask: HataLookTheme | null; near: HataLookTheme[] } {
	const own = (scheme === 'light' ? prefer.s.lightTheme : prefer.s.darkTheme) ?? null;
	const current = effectiveTheme(scheme, { safeMode: false, moved: false, own });
	const sameSide = hatask != null && hataBuiltinTheme(hatask).base === scheme;
	return { current, hatask: sameSide ? hatask : null, near: nearestHataLooks(current) };
}
