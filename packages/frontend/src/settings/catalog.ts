/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';
import { activeUi } from '@/utility/active-ui.js';
import { timelineDefs } from './defs/timeline.js';
import { timelineCategory } from './pages/timeline.js';
import { staged } from './staged.js';
import type { SettingDef, UiId } from './types.js';

export type SettingCategory = {
	id: string;
	label: string;
	icon: string;
	/** 色相（0〜360） */
	hue: number;
	pages: SettingPage[];
};

/** 見本の名前。部品は pages/settings-hub/scenes にある */
export type SettingSceneId = 'timeline' | 'note' | 'buttons' | 'media' | 'arrival' | 'reply';

export type SettingPage = {
	path: string;
	label: string;
	icon: string;
	origin?: 'hataskey' | 'cherrypick';
	groups: SettingGroup[];
	/** ページの頭に出す見本 */
	scene?: SettingSceneId;
};

export type SettingGroup = {
	title?: string;
	rows: SettingRow[];
};

/** label は画面に出す短い名前。無ければ SettingDef の label を出す */
export type SettingRow =
	| { as: 'tiles'; items: { key: string; icon: string; label?: string }[]; small?: boolean }
	/** art が無ければ、字だけの選択肢を並べる */
	| { as: 'pictures'; key: string; label?: string; art?: Record<string, SettingArt> }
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

const uiIds: Readonly<Record<string, UiId>> = {
	simple: 'simple',
	hataskey3: 's',
	code: 'c',
	virtual: 'v',
	default: 'misskey',
	deck: 'misskey',
	// 枠だけの UI。タイムラインは Misskey UI と同じ pages/timeline.vue
	zen: 'misskey',
};

/** 項目が、どのページのどこに出るか */
export type SettingPlace = {
	category: SettingCategory;
	page: SettingPage;
	/** 画面に出す短い名前。SettingDef の label と同じなら無い */
	label?: string;
	/** 開かないと出ない項目の、親のスイッチの key */
	parent?: string;
};

function* placesIn(rows: readonly SettingRow[], place: SettingPlace): Generator<[key: string, place: SettingPlace]> {
	for (const row of rows) {
		switch (row.as) {
			case 'tiles': for (const { key, label } of row.items) yield [key, { ...place, label }]; break;
			case 'links': for (const { key } of row.items) yield [key, place]; break;
			case 'pictures': yield [row.key, { ...place, label: row.label }]; break;
			case 'reveal': yield* placesIn(row.rows, { ...place, parent: row.when }); break;
			case 'two': yield* placesIn(row.rows, place); break;
		}
	}
}

/** key ごとの場所。ほかのページにも添えた項目は、持ち主のページ（def.page）の場所。並びは、カテゴリー・ページ・行の順 */
export const settingPlaces: ReadonlyMap<string, SettingPlace> = collectPlaces(settingCategories, settingDefs);

export function collectPlaces(categories: readonly SettingCategory[], defs: ReadonlyMap<string, Pick<SettingDef, 'page'>>): Map<string, SettingPlace> {
	return new Map(categories.flatMap(category =>
		category.pages.flatMap(page => page.groups.flatMap(group => [...placesIn(group.rows, { category, page })]))
			.filter(([key, { page }]) => defs.get(key)?.page === page.path)));
}

/** 今、表示している UI。?ui= の指定とロールの確認を済ませた、起動（boot/main-boot.ts）の結果を見る */
export function currentUiId(): UiId {
	const ui = activeUi ?? miLocalStorage.getItem('ui');
	// 廃止した UI と知らない値は、起動が Hataskey UI にする
	return (ui != null && Object.hasOwn(uiIds, ui)) ? uiIds[ui] : 'simple';
}

/** 今の UI で効かない項目（uis）と、条件に合わない項目（when）は出さない */
export function isSettingShown(def: SettingDef): boolean {
	return (def.uis == null || def.uis.includes(currentUiId())) && (def.when == null || def.when());
}

/** reveal が開いているか。when は、親の項目の key。数の項目（日数など）は、0 より大きければ開く */
export function isRevealOpen(when: string): boolean {
	const def = settingDefs.get(when);
	const value = def == null ? undefined : staged.valueOf(def);
	return value === true || (typeof value === 'number' && value > 0);
}

/** 今のページで切り替えられるか。閉じた reveal の中の項目は触れない */
export function canChangeSetting(def: SettingDef): boolean {
	for (let parent = settingPlaces.get(def.key)?.parent; parent != null; parent = settingPlaces.get(parent)?.parent) {
		if (!isRevealOpen(parent)) return false;
	}
	return def.enabled?.() !== false;
}

/** 出す項目だけを、定義と一緒に返す */
export function shownItems<T extends { key: string }>(items: readonly T[]): (T & { def: SettingDef })[] {
	return items.flatMap(item => {
		const def = settingDefs.get(item.key);
		return def != null && isSettingShown(def) ? [{ ...item, def }] : [];
	});
}

/** 出す項目が 1 つでもあるか。親がオフで閉じている reveal も、開けば出る物で数える */
export function hasShownRows(rows: readonly SettingRow[]): boolean {
	return rows.some(row => {
		switch (row.as) {
			case 'tiles':
			case 'links': return shownItems(row.items).length > 0;
			case 'pictures': return shownItems([row]).length > 0;
			case 'reveal':
			case 'two': return hasShownRows(row.rows);
		}
	});
}
