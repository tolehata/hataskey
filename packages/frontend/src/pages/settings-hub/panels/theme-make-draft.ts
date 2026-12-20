/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// テーマのカスタマイズの下書き。端末にアカウントごとに 1 つずつ置く（ほかのアカウントの下書きは読まない）

import type { ThemeEdit } from '@/theme/theme-edit.js';
import { miLocalStorage } from '@/local-storage.js';
import { isHataTheme } from '@/theme/hata-theme.js';
import { isHataLookPattern } from '@/theme/hata-pattern.js';

/** entry は、どこから始めた編集か（`edit:<自分のテーマの id>`・`from:<もとにしたテーマの id>`）。違う所から開いたときは使わない */
export type ThemeMakeDraft = { userId: string; entry: string; edit: ThemeEdit; at: string };

const isText = (v: unknown): v is string => typeof v === 'string';
const isTextMap = (v: unknown): v is Record<string, string> => v != null && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(isText);

function isEdit(v: unknown): v is ThemeEdit {
	if (v == null || typeof v !== 'object') return false;
	const e = v as Record<string, unknown>;
	const four = e.four as Record<string, unknown> | null | undefined;
	return isText(e.from) && (e.id === null || isText(e.id)) && isText(e.name) && isText(e.desc)
		&& four != null && ['bg', 'panel', 'text', 'accent'].every(k => isText(four[k]))
		&& isTextMap(e.manual) && isHataLookPattern(e.pattern) && typeof e.pristine === 'boolean'
		&& isHataTheme(e.source as never) && (e.codeDraft === null || isText(e.codeDraft))
		&& (e.flipped === null || (e.flipped != null && typeof e.flipped === 'object'));
}

/** そのアカウントの下書き。無い・壊れている・ほかのアカウントの物なら null */
export function readThemeMakeDraft(userId: string): ThemeMakeDraft | null {
	let value: unknown;
	try {
		value = miLocalStorage.getItemAsJson(`themeMakeDraft:${userId}`) ?? miLocalStorage.getItemAsJson('themeMakeDraft');
	} catch {
		return null;
	}
	if (value == null || typeof value !== 'object') return null;
	const d = value as Record<string, unknown>;
	if (d.userId !== userId || !isText(d.entry) || !isText(d.at) || !isEdit(d.edit)) return null;
	return { userId, entry: d.entry, edit: d.edit, at: d.at };
}

export function writeThemeMakeDraft(userId: string, entry: string, edit: ThemeEdit, now = new Date()): void {
	miLocalStorage.setItemAsJson(`themeMakeDraft:${userId}`, { userId, entry, edit, at: now.toISOString() } satisfies ThemeMakeDraft);
}

export function clearThemeMakeDraft(userId: string): void {
	miLocalStorage.removeItem(`themeMakeDraft:${userId}`);
	// 旧形式の下書きは本人のものだけ消す。別のアカウントでは触らない。
	try {
		if (miLocalStorage.getItemAsJson('themeMakeDraft')?.userId === userId) miLocalStorage.removeItem('themeMakeDraft');
	} catch {
		// 読めない旧形式は復元の対象外
	}
}
