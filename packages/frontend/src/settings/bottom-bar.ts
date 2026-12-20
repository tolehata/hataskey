/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pref, prefPair } from './stores.js';
import type { OrderItem } from './catalog.js';
import type { SettingStore, UiId } from './types.js';
import type { HatasabaNavItem } from '@/utility/hatasaba-navigation.js';
import { reorderHk3TopNav } from '@/components/hataskey3/hk3-mobile-order.js';
import { i18n } from '@/i18n.js';
import { getInitialPrefValue } from '@/preferences/manager.js';
import { prefer } from '@/preferences.js';
import { getUiSBottomNavDefaults, getVisibleBottomNav, HATASABA_BOTTOM_NAV_MAX, mergeMissingNavItems, normalizeBottomNavItems, normalizeUiSBottomNav, resolveUiSBottomNav, UI_S_BOTTOM_NAV_MAX } from '@/utility/hatasaba-navigation.js';

// 下部のバー。値は、出している項目の id を並べた配列

export type BottomBar = {
	store: SettingStore<string[]>;
	items: () => OrderItem[];
	max: number;
	/** 外せない項目 */
	fixed?: readonly string[];
};

const names = i18n.ts._hata._hatasabaUi._editWindow;
const labels: Readonly<Record<string, string>> = {
	search: names.navSearch,
	home: names.navHome,
	notifications: names.navNotifications,
	hatagoes: 'Hatask',
	widgets: names.navWidgets,
};

const defaults = (): HatasabaNavItem[] => normalizeBottomNavItems(getInitialPrefValue('simpleUi.bottomNav'));

const items = (): OrderItem[] => defaults().map(({ id, icon }) => ({ id, label: labels[id] ?? id, icon: icon ?? 'ti ti-circle' }));

/** 隠した項目の場所を残したまま、ids の順にする。絵と名前の無い項目には、既定の物を入れる */
function arrange(saved: readonly HatasabaNavItem[], standard: readonly HatasabaNavItem[], ids: readonly string[]) {
	const filled = saved.map(item => {
		const own = standard.find(({ id }) => id === item.id);
		return { ...item, icon: item.icon ?? own?.icon ?? '', label: item.label ?? own?.label ?? item.id, visible: ids.includes(item.id) };
	});
	// 渡す並びは、UI S の一覧と同じ逆の順
	return reorderHk3TopNav(filled, ids.toReversed());
}

const simple: BottomBar = {
	store: prefPair(
		['simpleUi.bottomNav'],
		v => getVisibleBottomNav(v['simpleUi.bottomNav']).map(item => item.id),
		ids => ({ 'simpleUi.bottomNav': arrange(mergeMissingNavItems(normalizeBottomNavItems<HatasabaNavItem>(prefer.s['simpleUi.bottomNav']), defaults()), defaults(), ids) }),
	),
	items,
	max: HATASABA_BOTTOM_NAV_MAX,
};

// 一度も変えていなければ null で、Hataskey UI の値が出る
const savedS = pref('hataskeyUi3BottomNav');
const resolveS = (saved: typeof prefer.s.hataskeyUi3BottomNav, legacy: readonly HatasabaNavItem[]) => resolveUiSBottomNav(saved, legacy, getInitialPrefValue('simpleUi.bottomNav'));
const shownS = (resolved: readonly HatasabaNavItem[]) => normalizeUiSBottomNav(resolved).map(item => item.id);

const s: BottomBar = {
	store: {
		...savedS,
		get: () => shownS(resolveS(savedS.get(), prefer.r['simpleUi.bottomNav'].value)),
		set: ids => savedS.set(arrange(resolveS(prefer.s.hataskeyUi3BottomNav, prefer.s['simpleUi.bottomNav']), getUiSBottomNavDefaults(defaults()), ids)),
		initial: () => shownS(resolveS(null, defaults())),
	},
	items,
	max: UI_S_BOTTOM_NAV_MAX,
	fixed: ['home'],
};

export function bottomBar(ui: UiId): BottomBar | null {
	return { simple, s, c: null, v: null, misskey: null }[ui];
}
