/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';
import { miLocalStorage } from '@/local-storage.js';
import { activeUi } from '@/utility/active-ui.js';
import { accountDefs } from './defs/account.js';
import { muteDefs } from './defs/mute.js';
import { privacyDefs } from './defs/privacy.js';
import { timelineDefs } from './defs/timeline.js';
import { accountCategory } from './pages/account.js';
import { muteCategory } from './pages/mute.js';
import { privacyCategory } from './pages/privacy.js';
import { timelineCategory } from './pages/timeline.js';
import { isSame } from './same.js';
import { staged } from './staged.js';
import type { SettingDef, UiId } from './types.js';
import { $i } from '@/i.js';

export type SettingCategory = {
	id: string;
	label: string;
	icon: string;
	/** 色相（0〜360） */
	hue: number;
	pages: SettingPage[];
};

/** 見本の名前。部品は pages/settings-hub/scenes にある */
export type SettingSceneId = 'timeline' | 'note' | 'buttons' | 'media' | 'arrival' | 'reply' | 'profile' | 'badges' | 'security' | 'accounts'
	| 'visibility' | 'discover' | 'message' | 'pastNotes' | 'mutedWords' | 'mutedUsers' | 'mutedReactions';

export type SettingPage = {
	path: string;
	label: string;
	icon: string;
	origin?: 'hataskey' | 'cherrypick';
	groups: SettingGroup[];
	/** ページの頭に出す見本 */
	scene?: SettingSceneId;
	/** ページを開くたびに呼ぶ。項目を出す条件を、サーバーに聞く所 */
	onShown?: () => Promise<void>;
};

export type SettingGroup = {
	title?: string;
	/** この UI の物。「設定する UI」で選んでいる間だけ出す。この中では項目の uis を見ない */
	ui?: UiId;
	rows: SettingRow[];
};

/** label は画面に出す短い名前。無ければ SettingDef の label を出す */
export type SettingRow =
	| { as: 'tiles'; items: { key: string; icon: string; label?: string }[]; small?: boolean }
	/** art が無ければ、字だけの選択肢を並べる */
	| { as: 'pictures'; key: string; label?: string; art?: Record<string, SettingArt> }
	/** value は、右に出す今の値。danger は、取り返しのつかない操作 */
	| { as: 'links'; items: { key: string; icon: string; label?: string; danger?: boolean; value?: () => string }[] }
	/** 字の入力欄。形は SettingDef の kind（text・area）と field で決まる */
	| { as: 'fields'; items: { key: string; icon: string; label?: string }[] }
	/** 1 行の選択。メニューから選ぶ */
	| { as: 'select'; key: string; icon: string; label?: string }
	/** 1 語ずつ足して消す一覧。値は MutedWords（muted-words.ts）。plain なら、字のままの string[] */
	| { as: 'words'; key: string; icon: string; label?: string; placeholder: string; plain?: boolean }
	/** 同じ選択肢が並ぶ項目。名前は SettingDef の options から取る。map は、選択肢の値と保存する値の対応で、無い選択肢は出さない */
	| { as: 'choices'; options: SettingChoice[]; items: { key: string; icon: string; label?: string; map?: Record<string, unknown> }[] }
	/** component には、def（SettingDef）と icon・label を渡す */
	| { as: 'custom'; key: string; component: Component; icon: string; label?: string }
	/** つまみ。low と high は、左右の端の絵。label が空なら、見出しを出さない */
	| { as: 'range'; key: string; label?: string; low: SettingArt; high: SettingArt }
	/** いくつでも選べる札。値は、選んだ選択肢の値の配列（並びは options の順）。icons は、選択肢の値ごとの絵 */
	| { as: 'chips'; key: string; icon: string; label?: string; icons: Record<string, string> }
	/** 並べ替え。値は、出している id の配列。items は選べる物の全部、max は出せる数、fixed は外せない id */
	| { as: 'order'; key: string; label?: string; icon: string; max?: number; fixed?: readonly string[]; items: () => OrderItem[] }
	/** 色の組。値は #rrggbb の配列で、icons と labels も同じ順 */
	| { as: 'colors'; key: string; icons: readonly string[]; labels: readonly string[] }
	/** UI を画面の縮図で選ぶ。値は UiId[]。single なら 1 つだけ選び、値は UiId。art には ui（UiId）と part を渡す。無ければアイコンを出す */
	| { as: 'uis'; key: string; icon: string; label?: string; single?: true; art?: Component; part?: string }
	/** when のスイッチがオンの間だけ出す。equals があれば、when の値がそれと同じ間だけ */
	| { as: 'reveal'; when: string; equals?: unknown; rows: SettingRow[] }
	| { as: 'two'; rows: SettingRow[] };

export type SettingChoice = { value: string; icon: string };

export type OrderItem = { id: string; label: string; icon: string };

/** 選択肢の絵。rects は 72×46 の図 */
export type SettingArt =
	| { icon: string; twice?: boolean }
	| { text: string }
	| { rects: readonly [x: number, y: number, w: number, h: number, tone?: 'accent' | 'panel' | 'hatch' | 'dashed', radius?: number][] };

// ページの無いカテゴリーは入れない
export const settingCategories: readonly SettingCategory[] = [accountCategory, privacyCategory, muteCategory, timelineCategory];

export const settingDefs: ReadonlyMap<string, SettingDef> = new Map([...accountDefs, ...privacyDefs, ...muteDefs, ...timelineDefs].map(def => [def.key, def]));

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

const uiNames: Readonly<Record<UiId, string>> = {
	simple: 'Hataskey UI',
	s: 'Hataskey UI S',
	c: 'Hataskey UI C',
	v: 'Hataskey UI V',
	misskey: 'Misskey UI',
};

/** 画面に並べる順 */
export const allUis = Object.keys(uiNames) as readonly UiId[];

export function uiName(id: UiId): string {
	return uiNames[id];
}

/** 自分が使える UI か。UI C は、ロールで使えないことがある */
export function isUiAvailable(id: UiId): boolean {
	return id !== 'c' || $i?.policies.canUseUiC === true;
}

/** 「設定する UI」で viewed を選んでいるときに出す組 */
export function groupsFor(page: SettingPage, viewed: UiId): SettingGroup[] {
	return page.groups.filter(group => group.ui == null || group.ui === viewed);
}

/** 項目が、どのページのどこに出るか */
export type SettingPlace = {
	category: SettingCategory;
	page: SettingPage;
	/** 画面に出す短い名前。SettingDef の label と同じなら無い */
	label?: string;
	/** 開かないと出ない項目の、親のスイッチの key */
	parent?: string;
	/** 親が開く値。無ければ、オンか 0 より大きい数 */
	equals?: unknown;
	/** 「設定する UI」で、この UI を選んでいる間だけ出る */
	ui?: UiId;
};

function* placesIn(rows: readonly SettingRow[], place: SettingPlace): Generator<[key: string, place: SettingPlace]> {
	for (const row of rows) {
		switch (row.as) {
			case 'tiles':
			case 'links':
			case 'fields':
			case 'choices': for (const { key, label } of row.items) yield [key, { ...place, label }]; break;
			case 'pictures':
			case 'select':
			case 'words':
			case 'range':
			case 'chips':
			case 'order':
			case 'uis':
			case 'custom': yield [row.key, { ...place, label: row.label }]; break;
			case 'colors': yield [row.key, place]; break;
			case 'reveal': yield* placesIn(row.rows, { ...place, parent: row.when, equals: row.equals }); break;
			case 'two': yield* placesIn(row.rows, place); break;
		}
	}
}

/** key ごとの場所。ほかのページにも添えた項目は、持ち主のページ（def.page）の場所。並びは、カテゴリー・ページ・行の順 */
export const settingPlaces: ReadonlyMap<string, SettingPlace> = collectPlaces(settingCategories, settingDefs);

export function collectPlaces(categories: readonly SettingCategory[], defs: ReadonlyMap<string, Pick<SettingDef, 'page'>>): Map<string, SettingPlace> {
	return new Map(categories.flatMap(category =>
		category.pages.flatMap(page => page.groups.flatMap(group => [...placesIn(group.rows, { category, page, ui: group.ui })]))
			.filter(([key, { page }]) => defs.get(key)?.page === page.path)));
}

/** ページに、この項目の行があるか。ほかのページの項目を添えた行も含む */
export function hasRowOf(category: SettingCategory, page: SettingPage, key: string): boolean {
	return page.groups.some(group => [...placesIn(group.rows, { category, page })].some(([placed]) => placed === key));
}

/** 今、表示している UI。?ui= の指定とロールの確認を済ませた、起動（boot/main-boot.ts）の結果を見る */
export function currentUiId(): UiId {
	const ui = activeUi ?? miLocalStorage.getItem('ui');
	// 廃止した UI と知らない値は、起動が Hataskey UI にする
	return (ui != null && Object.hasOwn(uiIds, ui)) ? uiIds[ui] : 'simple';
}

/**
 * 今の UI で効かない項目（uis）と、条件に合わない項目（when）は出さない。
 * anyUi は uis を見ないか（SettingGroup の ui の中）。渡さなければ、持ち主のページでの場所で決める
 */
export function isSettingShown(def: SettingDef, anyUi?: boolean): boolean {
	const ui = anyUi == null ? settingPlaces.get(def.key)?.ui : undefined;
	if (ui != null && !isUiAvailable(ui)) return false;
	return (anyUi === true || ui != null || def.uis == null || def.uis.includes(currentUiId())) && (def.when == null || def.when());
}

/** reveal が開いているか。when は、親の項目の key。equals があれば値が同じとき、無ければオンか、0 より大きい数（日数など）のときに開く */
export function isRevealOpen(when: string, equals?: unknown): boolean {
	const def = settingDefs.get(when);
	const value = def == null ? undefined : staged.valueOf(def);
	if (equals !== undefined) return isSame(value, equals);
	return value === true || (typeof value === 'number' && value > 0);
}

/** 今のページで切り替えられるか。閉じた reveal の中の項目は触れない */
export function canChangeSetting(def: SettingDef): boolean {
	for (let place = settingPlaces.get(def.key); place?.parent != null; place = settingPlaces.get(place.parent)) {
		if (!isRevealOpen(place.parent, place.equals)) return false;
	}
	return def.enabled?.() !== false;
}

/** 出す項目だけを、定義と一緒に返す。anyUi は isSettingShown と同じ */
export function shownItems<T extends { key: string }>(items: readonly T[], anyUi = false): (T & { def: SettingDef })[] {
	return items.flatMap(item => {
		const def = settingDefs.get(item.key);
		return def != null && isSettingShown(def, anyUi) ? [{ ...item, def }] : [];
	});
}

/** 出す項目が 1 つでもあるか。親がオフで閉じている reveal も、開けば出る物で数える */
export function hasShownRows(rows: readonly SettingRow[], anyUi = false): boolean {
	return rows.some(row => {
		switch (row.as) {
			case 'tiles':
			case 'links':
			case 'fields':
			case 'choices': return shownItems(row.items, anyUi).length > 0;
			case 'pictures':
			case 'select':
			case 'words':
			case 'range':
			case 'chips':
			case 'order':
			case 'colors':
			case 'uis':
			case 'custom': return shownItems([row], anyUi).length > 0;
			case 'reveal':
			case 'two': return hasShownRows(row.rows, anyUi);
		}
	});
}

/** 出す項目が 1 つも無いページ（使えない機能だけのページ）は、タブに出さず、開かない */
export function isPageShown(page: SettingPage): boolean {
	return page.groups.some(group => (group.ui == null || isUiAvailable(group.ui)) && hasShownRows(group.rows, group.ui != null));
}
