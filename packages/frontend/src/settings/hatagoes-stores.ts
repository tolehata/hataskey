/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// HataGoes の registry（['client','hatagoes']）の保存先。HataGoes（utility/hatagoes-preferences.ts）と同じ鍵に、同じく整えた値を書く

import { registryObject } from './object-store.js';
import type { SettingStore } from './types.js';
import { defaultHataskHomeLayout, HATASK_HOME_WIDGET_LIMIT, normalizeHataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HataskHomeCardId, HataskHomeLayout, HataskHomeWidgetId } from '@/utility/hatask-home-layout.js';

// #region ホーム（homeV4）
const home = registryObject<Partial<HataskHomeLayout>>(['client', 'hatagoes'], 'homeV4', {
	initial: {},
	beforeSave: next => normalizeHataskHomeLayout(next),
});

export const loadHatagoesHome = (): Promise<void> => home.load();

/** 整えたホームの配置。読む前・壊れた値は既定 */
const layout = (): HataskHomeLayout => normalizeHataskHomeLayout(home.whole.get());

/** 配置の 1 つの鍵を、見せ方を変えて読み書きする。書くときは、ほかの鍵と並び（placement）はそのまま */
function homePart<V, K extends keyof HataskHomeLayout>(key: K, read: (now: HataskHomeLayout) => V, write: (value: V, now: HataskHomeLayout) => HataskHomeLayout[K], initial: V): SettingStore<V> {
	const inner = home.field(key, undefined);
	const self: SettingStore<V> = {
		...inner as unknown as SettingStore<V>,
		get: () => read(layout()),
		set: value => inner.set(write(value, layout())),
		initial: () => initial,
		reset: () => self.set(initial),
	};
	return self;
}

/** カードを出すか。値は hidden に入れる */
export function hatagoesHomeCardStore(id: HataskHomeCardId): SettingStore<boolean> {
	return homePart('hidden', now => !now.hidden.includes(id), (shown, now) => {
		const rest = now.hidden.filter(item => item !== id);
		return shown ? rest : [...rest, id];
	}, true);
}

/** ウィジェット。選んであった物の並びは変えず、足した物を後ろに付ける。上限を超えた分は捨てる */
export const hatagoesHomeWidgetsStore = homePart<HataskHomeWidgetId[], 'widgets'>('widgets', now => now.widgets, (value, now) => {
	const kept = now.widgets.filter(id => value.includes(id));
	return [...kept, ...value.filter(id => !kept.includes(id))].slice(0, HATASK_HOME_WIDGET_LIMIT);
}, defaultHataskHomeLayout().widgets);

export const hatagoesHomeDarkSyncStore = homePart<boolean, 'darkSync'>('darkSync', now => now.darkSync, value => value, true);

/** いま選んでいるウィジェットの数 */
export const hatagoesHomeWidgetCount = (): number => layout().widgets.length;
// #endregion
