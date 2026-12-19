/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 「Hataskeyアプリ › Hatask」の＋メニュー（HatagoesPinsPanel.vue）とナビゲーション（HatagoesNavPanel.vue）の並べ替え。
// 板の中だけで使い、検索は hgPlus・hgNav で当てる。候補は、その人が HataGoes で開ける画面だけ

import { hatagoesAppPinsStore, hatagoesHataskDesktopPinsStore, hatagoesHataskPinsStore, hatagoesPinsStore, loadHatagoesPins } from '../hatagoes-stores.js';
import { setting } from './define.js';
import type { OrderItem } from '../catalog.js';
import type { SettingDef } from '../types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { getHatagoesAppPinCandidates, HATAGOES_APP_PIN_LIMIT } from '@/utility/hatagoes-app-pins.js';
import { HATAGOES_PIN_LIMIT } from '@/utility/hatagoes-catalog.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import { HATAGOES_HATASK_DESKTOP_PIN_LIMIT, HATAGOES_HATASK_PIN_LIMIT, isHatagoesHataskPinCandidate } from '@/utility/hatagoes-hatask-pins.js';
import { hatagoesScreensFor } from '@/utility/hatagoes-screens.js';

export { loadHatagoesPins };
export { HATAGOES_APP_PIN_LIMIT, HATAGOES_PIN_LIMIT, HATAGOES_HATASK_PIN_LIMIT, HATAGOES_HATASK_DESKTOP_PIN_LIMIT };

/** 先頭から外せない Hatask のナビの画面（今日） */
export const HATASK_NAV_FIXED = ['hatask.today'] as const;

const page = 'apps/hatask';
const shell = i18n.ts._hata._hatask._shell;
const copy = i18n.ts._hata._settingsHub._apps._pins;

const item = (screen: HatagoesCatalogEntry): OrderItem => ({ id: screen.id, label: screen.label, icon: screen.icon });

/** ＋メニューの候補 */
export const hatagoesPlusItems = (): OrderItem[] => getHatagoesAppPinCandidates(hatagoesScreensFor($i)).map(item);
/** HataGoes のナビの候補（開ける画面のうち、窓を開く操作でない物） */
export const hatagoesNavItems = (): OrderItem[] => hatagoesScreensFor($i).filter(screen => !screen.action).map(item);
/** Hatask のナビの候補 */
export const hataskNavItems = (): OrderItem[] => hatagoesScreensFor($i).filter(isHatagoesHataskPinCandidate).map(item);

export const hatagoesPlusDef: SettingDef = setting<string[]>({
	key: 'hgPlus.items', page, label: copy.plusItems, kind: 'order', origin: 'hataskey',
	store: hatagoesAppPinsStore,
});

export const hatagoesNavDef: SettingDef = setting<string[]>({
	key: 'hgNav.hatagoes', page, label: shell.appsShownNavigation, kind: 'order', origin: 'hataskey',
	store: hatagoesPinsStore,
});

export const hatagoesHataskPinsDef: SettingDef = setting<string[]>({
	key: 'hgNav.hatask', page, label: shell.appsShownHataskNavigation, kind: 'order', origin: 'hataskey',
	store: hatagoesHataskPinsStore,
});

export const hatagoesHataskDesktopPinsDef: SettingDef = setting<string[]>({
	key: 'hgNav.hataskDesktop', page, label: shell.appsShownHataskNavigation, kind: 'order', origin: 'hataskey',
	store: hatagoesHataskDesktopPinsStore,
});
