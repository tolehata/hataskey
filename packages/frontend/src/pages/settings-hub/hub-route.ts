/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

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

export function isHubPath(fullPath: string): boolean {
	return /^\/settings(?=[/?#]|$)/.test(fullPath);
}

/** 知らないカテゴリーはホーム、知らないページはカテゴリーの先頭。focusSetting があれば、その項目のあるページ */
export function parseHubPath(fullPath: string): HubPlace {
	const [path, query] = fullPath.split('#', 1)[0].split('?');
	const focus = new URLSearchParams(query).get('focusSetting');
	const owner = focus == null ? undefined : settingDefs.get(focus)?.page;
	const [categoryId, pageId] = (owner ?? path.replace(/^\/settings\/?/, '')).split('/');
	const category = settingCategories.find(c => c.id === categoryId);
	if (category == null) return { category: null, page: null, focus: null };
	return {
		category: category.id,
		page: pageId ? (pageOf(`${categoryId}/${pageId}`) ?? category.pages[0]).path.split('/')[1] : null,
		focus: owner == null ? null : focus,
	};
}

export function hubPath(category: string, page?: string): string {
	return [HUB_HOME, category, ...(page == null ? [] : [page])].join('/');
}
