/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';
import { isStoreReady } from './async-store.js';
import { allUis, currentUiId, isUiAvailable, uiName } from './current-ui.js';
import { accountDefs } from './defs/account.js';
import { appsDefs } from './defs/apps.js';
import { dataDefs } from './defs/data.js';
import { linkDefs } from './defs/link.js';
import { lookDefs } from './defs/look.js';
import { muteDefs } from './defs/mute.js';
import { notifyDefs } from './defs/notify.js';
import { postDefs } from './defs/post.js';
import { privacyDefs } from './defs/privacy.js';
import { reactionDefs } from './defs/reaction.js';
import { systemDefs } from './defs/system.js';
import { timelineDefs } from './defs/timeline.js';
import { uiDefs } from './defs/ui.js';
import { uiEachDefs } from './defs/ui-each.js';
import { accountCategory } from './pages/account.js';
import { appsCategory } from './pages/apps.js';
import { dataCategory } from './pages/data.js';
import { linkCategory } from './pages/link.js';
import { lookCategory } from './pages/look.js';
import { muteCategory } from './pages/mute.js';
import { notifyCategory } from './pages/notify.js';
import { postCategory } from './pages/post.js';
import { privacyCategory } from './pages/privacy.js';
import { reactionCategory } from './pages/reaction.js';
import { systemCategory } from './pages/system.js';
import { timelineCategory } from './pages/timeline.js';
import { uiCategory } from './pages/ui.js';
import { isSame } from './same.js';
import { staged } from './staged.js';
import type { SettingDef, UiId } from './types.js';
import type { HataBrand } from '@/utility/hata-app-brand.js';

export { allUis, currentUiId, isUiAvailable, uiName };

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
	| 'visibility' | 'discover' | 'message' | 'pastNotes' | 'mutedWords' | 'mutedUsers' | 'mutedReactions' | 'text' | 'glass' | 'scroll' | 'ui' | 'nav' | 'rss' | 'parts' | 'postForm' | 'picker' | 'receive' | 'toast' | 'push' | 'sound' | 'hata' | 'motion' | 'control' | 'lang' | 'data' | 'linkApi' | 'linkExt' | 'linkHata' | 'dataDrive' | 'dataBackup' | 'dataExport' | 'dataCache'
	| 'appsHatask' | 'appsHatady' | 'appsHataFeed' | 'appsQuake' | 'appsMascot';

export type SettingPage = {
	path: string;
	label: string;
	icon: string;
	origin?: 'hataskey' | 'cherrypick';
	/** アプリと Hataskey のページ。タブの名前を、ロゴの字で出す。Hataskey は絵もロゴにする */
	app?: HataBrand;
	groups: SettingGroup[];
	/** ページの頭に出す見本 */
	scene?: SettingSceneId;
	/** ページの中の切り替え。選んでいる間だけ、同じ tab の組を出す。開いたときは先頭 */
	tabs?: readonly SettingTab[];
	/** ページを開くたびと、「設定する UI」（viewed）を切り替えるたびに呼ぶ。項目を出す条件や値を、サーバーに聞く所 */
	onShown?: (viewed?: UiId) => Promise<void>;
};

export type SettingTab = {
	value: string;
	label: string;
	icon: string;
	/** 名前の下に出す今の状態。分かるまでは null */
	status?: () => { label: string; on: boolean } | null;
};

export type SettingGroup = {
	title?: string;
	/** SettingPage の tabs の value。この切り替えを選んでいる間だけ出す */
	tab?: string;
	/** この UI の物。「設定する UI」で選んでいる間だけ出す。この中では項目の uis を見ない */
	ui?: UiId;
	rows: SettingRow[];
};

/** label は画面に出す短い名前。無ければ SettingDef の label を出す */
export type SettingRow =
	| { as: 'tiles'; items: { key: string; icon: string; label?: string }[]; small?: boolean }
	/** art が無ければ、字だけの選択肢を並べる。fonts は、その字を見せる書体（font-family）で、選択肢の値ごと。hint は、選択肢の下に添える一言 */
	| { as: 'pictures'; key: string; label?: string; art?: Record<string, SettingArt>; fonts?: Record<string, string>; hint?: string }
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
	/** 通知を受け取る相手。値は NotificationRecieve（{ type } か { type: 'list', userListId }）。title は、行のまとまりの見出し */
	| { as: 'whom'; title?: string; items: { key: string; icon: string; label?: string }[] }
	/** 音。値は SoundStore（{ type, volume } か、ドライブの音声）。volume は、音量だけを持つ別の項目の key */
	| { as: 'sound'; key: string; icon: string; label?: string; volume?: string }
	/** when のスイッチがオンの間だけ出す。equals があれば、when の値がそれと同じ間だけ */
	/** 注意書きの枠。警告の印を付けて、以前の設定画面の注意をそのまま出す */
	| { as: 'caution'; lines: readonly string[] }
	/** 控えめな説明の枠。以前の設定画面にあった、負荷・通信・公開範囲などの説明を、出ている項目の分だけ出す。label が無ければ項目の名前 */
	| { as: 'note'; items: readonly { key: string; text: string; label?: string }[] }
	| { as: 'reveal'; when: string; equals?: unknown; rows: SettingRow[] }
	| { as: 'two'; rows: SettingRow[] };

export type SettingChoice = { value: string; icon: string };

export type OrderItem = { id: string; label: string; icon: string };

/** 選択肢の絵。rects は 72×46 の図 */
export type SettingArt =
	| { icon: string; twice?: boolean }
	| { text: string }
	/** 画像の URL */
	| { image: string }
	| { rects: readonly [x: number, y: number, w: number, h: number, tone?: 'accent' | 'panel' | 'hatch' | 'dashed', radius?: number][] };

// ページの無いカテゴリーは入れない
export const settingCategories: readonly SettingCategory[] = [accountCategory, privacyCategory, muteCategory, lookCategory, uiCategory, timelineCategory, postCategory, reactionCategory, notifyCategory, systemCategory, appsCategory, linkCategory, dataCategory];

export const settingDefs: ReadonlyMap<string, SettingDef> = new Map([...accountDefs, ...privacyDefs, ...muteDefs, ...lookDefs, ...uiDefs, ...uiEachDefs, ...timelineDefs, ...postDefs, ...reactionDefs, ...notifyDefs, ...systemDefs, ...appsDefs, ...linkDefs, ...dataDefs].map(def => [def.key, def]));

const pages = new Map(settingCategories.flatMap(category => category.pages).map(page => [page.path, page]));

export function pageOf(path: string): SettingPage | undefined {
	return pages.get(path);
}

/** 「設定する UI」で viewed を、ページの中の切り替えで tab を選んでいるときに出す組 */
export function groupsFor(page: SettingPage, viewed: UiId, tab: string | undefined = page.tabs?.[0].value): SettingGroup[] {
	return page.groups.filter(group => (group.ui == null || group.ui === viewed) && (group.tab == null || group.tab === tab));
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
			case 'whom':
			case 'choices': for (const { key, label } of row.items) yield [key, { ...place, label }]; break;
			case 'pictures':
			case 'select':
			case 'words':
			case 'range':
			case 'chips':
			case 'order':
			case 'uis':
			case 'custom': yield [row.key, { ...place, label: row.label }]; break;
			case 'sound':
				yield [row.key, { ...place, label: row.label }];
				if (row.volume != null) yield [row.volume, place];
				break;
			case 'colors': yield [row.key, place]; break;
			case 'reveal': yield* placesIn(row.rows, { ...place, parent: row.when, equals: row.equals }); break;
			case 'two': yield* placesIn(row.rows, place); break;
			case 'caution':
			case 'note': break;
		}
	}
}

/** key ごとの場所。ほかのページにも添えた項目は、持ち主のページ（def.page）の場所。並びは、カテゴリー・ページ・行の順 */
export const settingPlaces: ReadonlyMap<string, SettingPlace> = collectPlaces(settingCategories, settingDefs);

export function collectPlaces(categories: readonly SettingCategory[], defs: ReadonlyMap<string, Pick<SettingDef, 'page'>>): Map<string, SettingPlace> {
	const places = new Map<string, SettingPlace>();
	const entries = categories.flatMap(category =>
		category.pages.flatMap(page => page.groups.flatMap(group => [...placesIn(group.rows, { category, page, ui: group.ui })]))
			.filter(([key, { page }]) => defs.get(key)?.page === page.path));
	// 同じページに 2 つの UI の組で出る項目（tabSwipe）は、先に出る組の場所にする
	for (const [key, place] of entries) if (!places.has(key)) places.set(key, place);
	return places;
}

/** ページに、この項目の行があるか。ほかのページの項目を添えた行も含む */
export function hasRowOf(category: SettingCategory, page: SettingPage, key: string): boolean {
	return groupOf(category, page, key) != null;
}

/** ページの中で、この項目の行がある組。ほかのページの項目を添えた行も含む */
export function groupOf(category: SettingCategory, page: SettingPage, key: string): SettingGroup | undefined {
	return page.groups.find(group => [...placesIn(group.rows, { category, page })].some(([placed]) => placed === key));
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

/** reveal が開いているか。when は、親の項目の key。equals があれば値が同じとき、無ければオンか、0 より大きい数（日数など）か、空でない並び（選んだ端末など）のときに開く */
export function isRevealOpen(when: string, equals?: unknown): boolean {
	const def = settingDefs.get(when);
	const value = def == null ? undefined : staged.valueOf(def);
	if (equals !== undefined) return isSame(value, equals);
	return value === true || (typeof value === 'number' && value > 0) || (Array.isArray(value) && value.length > 0);
}

/** 今のページで切り替えられるか。閉じた reveal の中の項目と、読み込みを待っている項目は触れない */
export function canChangeSetting(def: SettingDef): boolean {
	for (let place = settingPlaces.get(def.key); place?.parent != null; place = settingPlaces.get(place.parent)) {
		if (!isRevealOpen(place.parent, place.equals)) return false;
	}
	return def.enabled?.() !== false && isStoreReady(def.store);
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
			case 'whom':
			case 'choices': return shownItems(row.items, anyUi).length > 0;
			case 'pictures':
			case 'select':
			case 'words':
			case 'range':
			case 'chips':
			case 'order':
			case 'colors':
			case 'uis':
			case 'sound':
			case 'custom': return shownItems([row], anyUi).length > 0;
			case 'reveal':
			case 'two': return hasShownRows(row.rows, anyUi);
			case 'caution':
			case 'note': return false; // 注意書きと説明だけの組は出さない
		}
	});
}

/** 出す項目が 1 つも無いページ（使えない機能だけのページ）は、タブに出さず、開かない */
export function isPageShown(page: SettingPage): boolean {
	return page.groups.some(group => (group.ui == null || isUiAvailable(group.ui)) && hasShownRows(group.rows, group.ui != null));
}
