/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingPage } from '@/settings/catalog.js';
import { pageOf, settingCategories, settingDefs } from '@/settings/catalog.js';

export type HubPlace = {
	/** null ならホーム */
	category: string | null;
	/** null ならカテゴリーの先頭のページ */
	page: string | null;
	/** 示す項目の key */
	focus: string | null;
};

export const HUB_HOME = '/settings';

/** ルーター（nirax）と同じく、空の段は捨てる */
function segments(fullPath: string): string[] {
	return fullPath.split(/[?#]/, 1)[0].split('/').filter(part => part !== '');
}

export function isHubPath(fullPath: string): boolean {
	return segments(fullPath)[0] === 'settings';
}

/** 知らないカテゴリーはホーム、知らないページはカテゴリーの先頭。focusSetting があれば、その項目のあるページ */
export function parseHubPath(fullPath: string): HubPlace {
	const focus = new URLSearchParams(fullPath.split('#', 1)[0].split('?')[1]).get('focusSetting');
	const owner = focus == null ? undefined : settingDefs.get(focus)?.page;
	const [root, categoryId, pageId] = segments(owner == null ? fullPath : `${HUB_HOME}/${owner}`);
	const category = root === 'settings' ? settingCategories.find(c => c.id === categoryId) : undefined;
	if (category == null) return { category: null, page: null, focus: null };
	return {
		category: category.id,
		page: pageId != null ? (pageOf(`${categoryId}/${pageId}`) ?? category.pages[0]).path.split('/')[1] : null,
		focus: owner == null ? null : focus,
	};
}

/** 開くページ。ホームなら null */
export function hubPageAt(fullPath: string): SettingPage | null {
	const place = parseHubPath(fullPath);
	const category = settingCategories.find(c => c.id === place.category);
	if (category == null) return null;
	return (place.page != null ? pageOf(`${category.id}/${place.page}`) : undefined) ?? category.pages[0];
}

export function hubPath(category: string, page?: string): string {
	return [HUB_HOME, category, ...(page == null ? [] : [page])].join('/');
}
