/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefPair } from './stores.js';
import type { OrderItem } from './catalog.js';
import type { PrefKey, SettingStore, UiId } from './types.js';
import type { DefaultValues } from '@/preferences/manager.js';
import type { BasicTimelineType } from '@/timelines.js';
import { reorderHk3TopNav } from '@/components/hataskey3/hk3-mobile-order.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { getInitialPrefValue } from '@/preferences/manager.js';
import { prefer } from '@/preferences.js';
import { basicTimelineIconClass, basicTimelineTypes } from '@/timelines.js';
import { mergeMissingNavItems } from '@/utility/hatasaba-navigation.js';
import { isHataskeyTimelineAllowed } from '@/utility/hataskey-timeline-availability.js';
import { orderedBasicTabs, positionExtraTabs } from '@/utility/hataskey-timeline-order.js';
import { normalizeTopNavIcons } from '@/utility/timeline-icons.js';

// タイムラインのタブは、UI ごとに保存先が違う。値は、出しているタブの id を並べた配列

export type TimelineTabs = {
	store: SettingStore<string[]>;
	/** 選べるタブの全部。ロールで使えないタイムラインは入れない */
	items: () => OrderItem[];
	/** 順番を変えられるか */
	ordered: boolean;
};

// #region Hataskey UI と UI S
const SHARED_KEYS = ['simpleUi.topNav', 'simpleUi.showTrendingTab', 'simpleUi.showHatadyTab', 'simpleUi.extraTabOrder'] as const;
type Shared = Pick<DefaultValues, typeof SHARED_KEYS[number]>;
/** UI S のスマホの一覧だけの並び（Hk3Timeline.vue） */
const MOBILE_ORDER = 'hataskeyUi3MobileOrder';

const sharedLabels: Readonly<Record<string, string>> = {
	following: i18n.ts._timelines.home,
	local: i18n.ts._timelines.local,
	social: i18n.ts._timelines.social,
	mixed: i18n.ts._timelines.global,
};

function isShared(id: string): boolean {
	return Object.hasOwn(sharedLabels, id) && isHataskeyTimelineAllowed(id);
}

/** 保存した並びに無い物は、隠した物として補う */
function topNavOf(v: Shared): Shared['simpleUi.topNav'] {
	return mergeMissingNavItems(normalizeTopNavIcons(v['simpleUi.topNav']), getInitialPrefValue('simpleUi.topNav').map(item => ({ ...item, visible: false })));
}

function readShared(v: Shared): string[] {
	const tabs = topNavOf(v).filter(item => item.visible && isShared(item.id)).map(({ id }) => ({ id }));
	if (v['simpleUi.showTrendingTab']) tabs.push({ id: 'trending' });
	if (v['simpleUi.showHatadyTab']) tabs.push({ id: 'hatady' });
	return positionExtraTabs(tabs, v['simpleUi.extraTabOrder']).map(tab => tab.id);
}

function writeShared(ids: string[]): Shared {
	const nav = topNavOf(prefer.s).map(item => isShared(item.id) ? { ...item, visible: ids.includes(item.id) } : item);
	return {
		// 渡す並びは、UI S の一覧と同じ逆の順
		'simpleUi.topNav': reorderHk3TopNav(nav, ids.toReversed()),
		'simpleUi.showTrendingTab': ids.includes('trending'),
		'simpleUi.showHatadyTab': ids.includes('hatady'),
		'simpleUi.extraTabOrder': ids,
	};
}

const sharedPrefs = prefPair(SHARED_KEYS, readShared, writeShared);

const sharedStore: SettingStore<string[]> = {
	...sharedPrefs,
	set: ids => {
		// 残すと、UI S のスマホの一覧だけが前の並びのままになる
		miLocalStorage.removeItem(MOBILE_ORDER);
		return sharedPrefs.set(ids);
	},
	reset: () => sharedStore.set(sharedStore.initial()),
	snapshot: () => {
		const restore = sharedPrefs.snapshot();
		const mobile = miLocalStorage.getItem(MOBILE_ORDER);
		return () => {
			if (mobile == null) miLocalStorage.removeItem(MOBILE_ORDER); else miLocalStorage.setItem(MOBILE_ORDER, mobile);
			return restore();
		};
	},
};

const shared: TimelineTabs = {
	store: sharedStore,
	items: () => [
		...normalizeTopNavIcons(mergeMissingNavItems(prefer.r['simpleUi.topNav'].value, getInitialPrefValue('simpleUi.topNav')))
			.filter(item => isShared(item.id))
			.map(({ id, icon }) => ({ id, label: sharedLabels[id], icon })),
		{ id: 'trending', label: i18n.ts._hata._hataskeyUi3.tabTrending, icon: 'ti ti-flame' },
		{ id: 'hatady', label: i18n.ts._hata._hataskeyUi3.tabHatady, icon: 'ti ti-book-2' },
	],
	ordered: true,
};
// #endregion

// #region UI V と Misskey UI
const basicKeys = {
	home: 'enableHomeTimeline',
	local: 'enableLocalTimeline',
	social: 'enableSocialTimeline',
	global: 'enableGlobalTimeline',
	media: 'enableMediaTimeline',
	bubble: 'enableBubbleTimeline',
} as const satisfies Record<BasicTimelineType, PrefKey>;

const otherKeys = {
	list: 'enableListTimeline',
	antenna: 'enableAntennaTimeline',
	channel: 'enableChannelTimeline',
} as const satisfies Record<string, PrefKey>;

const allKeys = { ...basicKeys, ...otherKeys };
type Switches = Record<typeof allKeys[keyof typeof allKeys], boolean>;

/** ロールで使えるタイムラインのスイッチだけを、ids に合わせる */
function switchesFor(keys: Partial<typeof allKeys>, ids: readonly string[]): Partial<Switches> {
	return Object.fromEntries(Object.entries(keys).filter(([id]) => isHataskeyTimelineAllowed(id)).map(([id, key]) => [key, ids.includes(id)]));
}

const basicItems = (): OrderItem[] => basicTimelineTypes.filter(isHataskeyTimelineAllowed).map(id => ({ id, label: i18n.ts._timelines[id], icon: basicTimelineIconClass(id) }));

/** 使えないタイムラインと隠したタイムラインの場所を残したまま、ids の順にする */
function orderWith(ids: readonly string[]): string[] {
	const rest = [...ids];
	const saved = prefer.s['virtual.timelineOrder'].flatMap(id => ids.includes(id) ? rest.shift() ?? [] : [id]);
	return [...new Set([...saved, ...rest])];
}

const virtual: TimelineTabs = {
	store: prefPair(
		['virtual.timelineOrder', ...Object.values(basicKeys)],
		v => orderedBasicTabs<string>(basicTimelineTypes.filter(id => isHataskeyTimelineAllowed(id) && v[basicKeys[id]]), v['virtual.timelineOrder']),
		ids => ({ 'virtual.timelineOrder': orderWith(ids), ...switchesFor(basicKeys, ids) }),
	),
	items: basicItems,
	ordered: true,
};

const misskey: TimelineTabs = {
	store: prefPair(
		Object.values(allKeys),
		v => Object.entries(allKeys).filter(([id, key]) => isHataskeyTimelineAllowed(id) && v[key]).map(([id]) => id),
		ids => switchesFor(allKeys, ids),
	),
	items: () => [
		...basicItems(),
		{ id: 'list', label: i18n.ts.lists, icon: 'ti ti-list' },
		{ id: 'antenna', label: i18n.ts.antennas, icon: 'ti ti-antenna' },
		{ id: 'channel', label: i18n.ts.channel, icon: 'ti ti-device-tv' },
	],
	ordered: false,
};
// #endregion

/** UI C のタイムラインの並びは、サイドメニューの編集の中にある */
export function timelineTabs(ui: UiId): TimelineTabs | null {
	return { simple: shared, s: shared, c: null, v: virtual, misskey }[ui];
}
