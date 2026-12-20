/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey のテーマを全員に出したあとに作ったアカウントは、引き継ぐ Misskey のテーマを持たないので、引き継ぎの案内を出さずに
// はじめから Hataskey のテーマで始める。起動のときに引き継ぎの印だけを書く（テーマの控えは無い）

import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { HATASKEY_THEME_PUBLISHED_AT } from './theme-move-version.js';
import { themeMoved, writeThemeMoved } from './theme-moved.js';

/** 公開日より後に作り、テーマをまだ選んでおらず、印も無いアカウントか。公開日が決まっていない・日時が読めないときは偽 */
export function startsOnHataskeyTheme(createdAt: string, prefs: { lightTheme: unknown; darkTheme: unknown }, moved: boolean, publishedAt: string | null): boolean {
	if (publishedAt == null || moved) return false;
	if (prefs.lightTheme != null || prefs.darkTheme != null) return false;
	const created = Date.parse(createdAt);
	const published = Date.parse(publishedAt);
	return Number.isFinite(created) && Number.isFinite(published) && created >= published;
}

/** 今のアカウントが当てはまれば、引き継ぎの印を書く。書けたら true。書けなければ何も変えず、次の起動でやり直す */
export async function markNewAccountMoved(now = new Date()): Promise<boolean> {
	const me = $i;
	if (me == null) return false;
	if (!startsOnHataskeyTheme(me.createdAt, { lightTheme: prefer.s.lightTheme, darkTheme: prefer.s.darkTheme }, themeMoved.value, HATASKEY_THEME_PUBLISHED_AT)) return false;
	try {
		await writeThemeMoved({ version: 1, at: now.toISOString() });
		return true;
	} catch (err) {
		console.warn('Failed to mark the theme as moved for a new account', err);
		return false;
	}
}
