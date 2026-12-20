/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// HataGoes の registry（['client','hatagoes']）の保存先。HataGoes（utility/hatagoes-preferences.ts）と同じ鍵に、同じく整えた値を書く

import { computed } from 'vue';
import { asyncStore } from './async-store.js';
import { registryObject } from './object-store.js';
import type { Ref } from 'vue';
import type { AsyncStore } from './async-store.js';
import type { SettingStore } from './types.js';
import { defaultHataskHomeLayout, HATASK_HOME_WIDGET_LIMIT, normalizeHataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HataskHomeCardId, HataskHomeLayout, HataskHomeWidgetId } from '@/utility/hatask-home-layout.js';
import { normalizeHatagoesAppPins } from '@/utility/hatagoes-app-pins.js';
import { normalizeHatagoesPins } from '@/utility/hatagoes-catalog.js';
import { normalizeHatagoesHataskPins, normalizeHatagoesHataskPinsDesktop } from '@/utility/hatagoes-hatask-pins.js';
import { misskeyApi } from '@/utility/misskey-api.js';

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
	const store = homePart('hidden', now => !now.hidden.includes(id), (shown, now) => {
		const rest = now.hidden.filter(item => item !== id);
		return shown ? rest : [...rest, id];
	}, true);
	// hidden はカードみなで 1 つなので、控えはこのカードの出し入れだけにする（「元に戻す」がほかのカードの変更を戻さない）
	return {
		...store,
		snapshot: () => {
			const shown = store.get();
			return () => store.set(shown);
		},
	};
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

// #region ピン（＋メニュー・ナビゲーション）。鍵ごとに別の値（配列）で、HataGoes と同じく整えてから書く
const scope = ['client', 'hatagoes'];

async function readKey(key: string): Promise<unknown> {
	try {
		return await misskeyApi('i/registry/get', { scope, key });
	} catch (err) {
		// 無い鍵だけを既定として読む。通信の失敗で既定を書かない
		if ((err as { code?: string } | null)?.code === 'NO_SUCH_KEY') return undefined;
		throw err;
	}
}

async function writeKey(key: string, value: string[]): Promise<void> {
	await misskeyApi('i/registry/set', { scope, key, value });
}

/** 鍵を消す。もう無いときは消えたことにする */
async function removeKey(key: string): Promise<void> {
	try {
		await misskeyApi('i/registry/remove', { scope, key });
	} catch (err) {
		if ((err as { code?: string } | null)?.code !== 'NO_SUCH_KEY') throw err;
	}
}

/** 1 つの鍵の並び。書く前と読んだあとに normalize を通す */
function pinList(key: string, normalize: (value: unknown) => string[]): AsyncStore<string[]> {
	const inner = asyncStore<string[]>({
		load: async () => normalize(await readKey(key)),
		write: value => writeKey(key, value),
		initial: normalize(undefined),
		defaultValue: normalize(undefined),
	});
	return { ...inner, set: value => inner.set(normalize(value)) };
}

/** ＋メニュー（appPins。8 件まで、空も選べる） */
export const hatagoesAppPinsStore = pinList('appPins', normalizeHatagoesAppPins);
/** HataGoes のナビ（pins。5 件まで） */
export const hatagoesPinsStore = pinList('pins', normalizeHatagoesPins);
/** Hatask のナビのスマートフォンの並び（hataskPins。先頭は今日のまま、5 件まで） */
export const hatagoesHataskPinsStore = pinList('hataskPins', normalizeHatagoesHataskPins);

/** Hatask のナビの PC の並び（hataskPinsDesktop。6 件まで）。保存していない間はスマートフォンの並びを見せ、変えたときだけこの鍵に書く */
const desktopSaved = asyncStore<string[] | null>({
	load: async () => {
		const value = await readKey('hataskPinsDesktop');
		return Array.isArray(value) ? normalizeHatagoesHataskPinsDesktop(value) : null;
	},
	// 「元に戻す」で、まだ決めていない形（null）に戻るときは、鍵を消す。HataGoes はまたスマートフォンの並びを使う
	write: value => value == null ? removeKey('hataskPinsDesktop') : writeKey('hataskPinsDesktop', value),
	initial: null,
});
const desktopShown = (): string[] => desktopSaved.get() ?? normalizeHatagoesHataskPinsDesktop(undefined, hatagoesHataskPinsStore.get());
export const hatagoesHataskDesktopPinsStore: AsyncStore<string[]> = {
	...desktopSaved as unknown as AsyncStore<string[]>,
	get: desktopShown,
	set: value => desktopSaved.set(normalizeHatagoesHataskPinsDesktop(value)),
	initial: () => normalizeHatagoesHataskPinsDesktop(undefined, hatagoesHataskPinsStore.get()),
	reset: () => desktopSaved.set(normalizeHatagoesHataskPinsDesktop(undefined, hatagoesHataskPinsStore.get())),
	// スマートフォンの並びも読むまでは押せない
	loaded: computed(() => desktopSaved.loaded.value && hatagoesHataskPinsStore.loaded.value) as unknown as Ref<boolean>,
};

/** ピンの鍵をまとめて読む */
export async function loadHatagoesPins(): Promise<void> {
	await Promise.all([hatagoesAppPinsStore.load(), hatagoesPinsStore.load(), hatagoesHataskPinsStore.load(), desktopSaved.load()]);
}
// #endregion
