/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isSettingShown, settingDefs } from './catalog.js';
import { quickKeys } from './quick-store.js';
import { store } from '@/store.js';

// 最近使用した設定。値を変えて保存できた項目の鍵だけを、新しい順に 8 件まで残す（端末の中・アカウントごと）

export const RECENT_MAX = 8;

/** 出す項目（新しい順）。消えた項目・今出せない項目・簡易トグルにある項目は除く */
export function recentKeys(): string[] {
	const quick = quickKeys();
	return store.r.settingsRecent.value.filter(key => {
		const def = settingDefs.get(key);
		return def != null && isSettingShown(def) && !quick.includes(key);
	}).slice(0, RECENT_MAX);
}

/** 変えた項目を先頭に記録する。簡易トグルにある項目と、テーマの引き継ぎは記録しない */
export function recordRecent(key: string): void {
	if (!settingDefs.has(key) || key.startsWith('themeMove') || quickKeys().includes(key)) return;
	store.set('settingsRecent', [key, ...store.r.settingsRecent.value.filter(k => k !== key)].slice(0, RECENT_MAX));
}

/** 消去する */
export function clearRecent(): void {
	store.set('settingsRecent', []);
}
