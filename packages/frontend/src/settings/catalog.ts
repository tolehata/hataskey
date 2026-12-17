/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { timelineDefs } from './defs/timeline.js';
import { timelineCategory } from './pages/timeline.js';
import type { Component } from 'vue';
import type { SettingDef } from './types.js';

export type SettingCategory = {
	id: string;
	label: string;
	icon: string;
	/** 色相（0〜360） */
	hue: number;
	pages: SettingPage[];
};

export type SettingPage = {
	path: string;
	label: string;
	icon: string;
	origin?: 'hataskey' | 'cherrypick';
	groups: SettingGroup[];
	/** ページの頭に置く見本 */
	scene?: () => Promise<Component>;
};

export type SettingGroup = {
	title?: string;
	rows: SettingRow[];
};

/** label は画面に出す短い名前。無ければ SettingDef の label を出す */
export type SettingRow =
	| { as: 'tiles'; items: { key: string; icon: string; label?: string }[]; small?: boolean }
	| { as: 'pictures'; key: string; label?: string; art: Record<string, SettingArt> }
	| { as: 'links'; items: { key: string; icon: string }[] }
	/** when のスイッチがオンの間だけ出す */
	| { as: 'reveal'; when: string; rows: SettingRow[] }
	| { as: 'two'; rows: SettingRow[] };

/** 選択肢の絵。rects は 72×46 の図 */
export type SettingArt =
	| { icon: string; twice?: boolean }
	| { text: string }
	| { rects: readonly [x: number, y: number, w: number, h: number, tone?: 'accent' | 'panel' | 'hatch' | 'dashed', radius?: number][] };

// ページの無いカテゴリーは入れない
export const settingCategories: readonly SettingCategory[] = [timelineCategory];

export const settingDefs: ReadonlyMap<string, SettingDef> = new Map(timelineDefs.map(def => [def.key, def]));

const pages = new Map(settingCategories.flatMap(category => category.pages).map(page => [page.path, page]));

export function pageOf(path: string): SettingPage | undefined {
	return pages.get(path);
}
