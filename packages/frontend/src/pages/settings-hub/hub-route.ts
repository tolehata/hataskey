/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingPage } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';
import { hasRowOf, isPageShown, isSettingShown, pageOf, settingCategories, settingDefs } from '@/settings/catalog.js';
import { LEGACY_SETTINGS_PATHS } from '@/settings/legacy-paths.js';

export type HubPlace = {
	/** null ならホーム */
	category: string | null;
	/** null ならカテゴリーの先頭のページ */
	page: string | null;
	/** 示す項目の key */
	focus: string | null;
	/** ページの中で開く項目の key */
	panel: string | null;
};

export const HUB_HOME = '/settings';

/** ルーター（nirax）と同じく、空の段は捨てる */
function segments(fullPath: string): string[] {
	return fullPath.split(/[?#]/, 1)[0].split('/').filter(part => part !== '');
}

export function isHubPath(fullPath: string): boolean {
	return segments(fullPath)[0] === 'settings';
}

function queryOf(fullPath: string): URLSearchParams {
	return new URLSearchParams(fullPath.split('#', 1)[0].split('?')[1]);
}

/** まだ新しい画面に移していない設定か。以前の画面で開く */
export function isPreviousSettingsPath(fullPath: string): boolean {
	const [root, categoryId] = segments(fullPath);
	if (root !== 'settings') return false;
	const focus = queryOf(fullPath).get('focusSetting');
	if (focus != null && settingDefs.has(focus)) return false;
	return categoryId == null ? focus != null : !settingCategories.some(c => c.id === categoryId);
}

/**
 * 新しい画面の道筋か（カテゴリーか、新しい項目の鍵を指す）。以前の設定画面を選んだ端末でも、新しい画面で開く。
 * HATabo・アプリの歯車・通知のリンクを、選んだ画面ごとに出し分けずに済むように
 */
export function isNewSettingsPath(fullPath: string): boolean {
	const parts = segments(fullPath);
	const [root, categoryId] = parts;
	if (root !== 'settings' || isPreviousSettingsPath(fullPath)) return false;
	// 以前の道筋と同じ名前のカテゴリーだけの道筋（/settings/privacy・/settings/timeline・/settings/apps）は、以前の画面の道筋。
	// 新しい画面は、このカテゴリーには先頭のページを付けて開く（hubPath）
	if (parts.length === 2 && LEGACY_SETTINGS_PATHS.includes(categoryId!) && queryOf(fullPath).get('focusSetting') == null) return false;
	return categoryId != null || queryOf(fullPath).get('focusSetting') != null;
}

/** 知らないカテゴリーはホーム、知らないページはカテゴリーの先頭。focusSetting があれば、その項目のあるページ */
export function parseHubPath(fullPath: string): HubPlace {
	// /settings/apps は以前から連携アプリの道筋。「Hataskeyアプリ」のカテゴリーと同じ名前なので、連携アプリの一覧に読み替える
	if (segments(fullPath).join('/') === 'settings/apps') return { category: 'link', page: 'api', focus: null, panel: 'appsList' };
	const query = queryOf(fullPath);
	const focus = query.get('focusSetting');
	const owner = focus == null ? undefined : settingDefs.get(focus)?.page;
	const [root, categoryId, pageId] = segments(owner == null ? fullPath : `${HUB_HOME}/${owner}`);
	const category = root === 'settings' ? settingCategories.find(c => c.id === categoryId) : undefined;
	if (category == null) return { category: null, page: null, focus: null, panel: null };
	return {
		category: category.id,
		page: pageId != null ? (pageOf(`${categoryId}/${pageId}`) ?? category.pages[0]).path.split('/')[1] : null,
		focus: owner == null ? null : focus,
		panel: owner == null ? query.get('open') : null,
	};
}

/** 開くページ。ホームなら null */
export function hubPageAt(fullPath: string): SettingPage | null {
	const place = parseHubPath(fullPath);
	const category = settingCategories.find(c => c.id === place.category);
	if (category == null) return null;
	const page = place.page != null ? pageOf(`${category.id}/${place.page}`) : undefined;
	return page != null && isPageShown(page) ? page : category.pages[0];
}

/** ページの中で開く項目。?open= の鍵が、今そのページに出している nav の項目でなければ null で、ふつうにページを出す */
export function hubPanelAt(fullPath: string): SettingDef | null {
	const place = parseHubPath(fullPath);
	const category = settingCategories.find(c => c.id === place.category);
	const page = hubPageAt(fullPath);
	const def = place.panel == null ? undefined : settingDefs.get(place.panel);
	if (category == null || page == null || def?.kind !== 'nav' || def.panel == null) return null;
	return isSettingShown(def) && hasRowOf(category, page, def.key) ? def : null;
}

export function hubPath(category: string, page?: string, panel?: string): string {
	// 以前の道筋と同じ名前のカテゴリーは、先頭のページを付けて開く。/settings/apps は連携アプリ（parseHubPath）、
	// /settings/timeline は以前の「タイムライン」（表示するタイムラインの並び）として読み替える（settings/legacy-paths.ts）
	const at = page ?? (LEGACY_SETTINGS_PATHS.includes(category) ? settingCategories.find(c => c.id === category)?.pages[0]?.path.split('/')[1] : undefined);
	return [HUB_HOME, category, ...(at == null ? [] : [at])].join('/') + (panel == null ? '' : `?open=${encodeURIComponent(panel)}`);
}
