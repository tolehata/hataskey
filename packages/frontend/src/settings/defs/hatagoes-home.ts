/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 「Hataskeyアプリ › Hatask › ホーム」の板（HatagoesHomePanel.vue）の項目。板の中だけで使い、検索は hgHome で当てる

import { hatagoesHomeCardStore, hatagoesHomeDarkSyncStore, hatagoesHomeWidgetCount, hatagoesHomeWidgetsStore, loadHatagoesHome } from '../hatagoes-stores.js';
import { setting } from './define.js';
import { widthOfWindow } from './ui-each.js';
import type { SettingDef } from '../types.js';
import { i18n } from '@/i18n.js';
import { HATASK_HOME_CARDS, HATASK_HOME_WIDGET_LIMIT, HATASK_HOME_WIDGETS } from '@/utility/hatask-home-layout.js';
import { requestHatagoesHomeEdit } from '@/utility/hatagoes-home-edit.js';

export { loadHatagoesHome };

const page = 'apps/hatask';
const goes = i18n.ts._hata._hatask._goesSettings;
const copy = i18n.ts._hata._settingsHub._apps._home;

export const hatagoesHomeCardDefs: SettingDef[] = HATASK_HOME_CARDS.map(card => setting<boolean>({
	key: `hgHome.${card.id}`, page, label: card.label, kind: 'switch', origin: 'hataskey',
	store: hatagoesHomeCardStore(card.id),
}));

export const hatagoesHomeWidgetsDef: SettingDef = setting<any>({
	key: 'hgHome.widgets', page, label: goes.widgets, kind: 'chips', origin: 'hataskey',
	store: hatagoesHomeWidgetsStore,
	options: HATASK_HOME_WIDGETS.map(widget => ({ value: widget.id, label: widget.label })),
	// 上限まで選んでいる間は、選んでいない物を足せない（どれかを外してから選ぶ。HataGoes の設定と同じ）
	locked: value => hatagoesHomeWidgetCount() >= HATASK_HOME_WIDGET_LIMIT && !(hatagoesHomeWidgetsStore.get() as unknown[]).includes(value)
		? i18n.tsx._hata._settingsHub._apps._home.widgetLimit({ n: HATASK_HOME_WIDGET_LIMIT })
		: null,
});

export const hatagoesHomeDarkSyncDef: SettingDef = setting<boolean>({
	key: 'hgHome.darkSync', page, label: goes.darkSyncTitle, kind: 'switch', origin: 'hataskey',
	store: hatagoesHomeDarkSyncStore,
});

/** HataGoes がホームを並べ替えられる幅（pages/hatagoes.vue の narrowShell と同じ 850） */
export const canRearrangeHatagoesHome = (): boolean => widthOfWindow() > 850;

/** HataGoes のホームを、並べ替えの状態で開く。狭い画面では何もしない */
export async function openHatagoesHomeEditor(router?: { pushByPath(path: string): void } | null): Promise<void> {
	if (!canRearrangeHatagoesHome()) return;
	requestHatagoesHomeEdit();
	(router ?? (await import('@/router.js')).mainRouter).pushByPath('/hatagoes');
}

export const hatagoesHomeCopy = copy;
