/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef } from 'vue';
import { serverStore } from './server-stores.js';
import type { Ref } from 'vue';
import type { SettingDef, SettingStore } from './types.js';

/** 読み込みを待つ保存先が持つ物。loaded が false の間と、busy() が true の間は、行を押せない */
export type WaitingStore = {
	loaded?: Readonly<Ref<boolean>>;
	busy?: () => boolean;
};

export type AsyncStore<T> = SettingStore<T> & {
	load(): Promise<void>;
	loaded: Ref<boolean>;
	busy?: () => boolean;
};

/**
 * 読み込みを待つ保存先（プッシュの購読・地震・コンカレントなど）。load が終わるまでは initial を見せ、行は押せない。
 * 書くのは serverStore と同じで、続けて変えたら前の結果を待ってから write を呼ぶ。
 * read があれば、読み込んだあとの値はそれで見せる（write が別の所の値を変えるとき）。
 * defaultValue があれば、それが初期値（初期値に戻すと、それに変わる）。無ければ、初期値に戻しても何も変わらない
 */
export function asyncStore<T>(o: { load: () => Promise<T>; write: (value: T) => Promise<void>; initial: T; read?: () => T; defaultValue?: T; busy?: () => boolean }): AsyncStore<T> {
	const value = shallowRef<T>(o.initial);
	const loaded = ref(false);
	let loading: Promise<void> | null = null;
	const inner = serverStore<T>({
		read: () => loaded.value ? (o.read?.() ?? value.value) : o.initial,
		write: async next => {
			await o.write(next);
			value.value = next;
		},
	});
	const self: SettingStore<T> = 'defaultValue' in o
		? { ...inner, initial: () => o.defaultValue as T, reset: () => inner.set(o.defaultValue as T) }
		: inner;

	function load(): Promise<void> {
		loading ??= o.load().then(next => {
			value.value = next;
			loaded.value = true;
		}).finally(() => { loading = null; });
		return loading;
	}

	return { ...self, load, loaded, busy: o.busy };
}

/** 押せる保存先か。読み込みを待つ物は、読み込むまでと、busy の間は押せない */
export function isStoreReady(store: SettingStore<unknown> | null): boolean {
	const waiting = store as WaitingStore | null;
	return waiting?.loaded?.value !== false && waiting?.busy?.() !== true;
}

const readyDefs = new WeakMap<SettingDef, SettingDef>();

/** 保存先が押せる間だけ押せる項目にして返す。読み込みを待たない保存先なら、そのまま返す */
export function whenReady(def: SettingDef): SettingDef {
	const waiting = def.store as WaitingStore | null;
	if (waiting?.loaded == null && waiting?.busy == null) return def;
	let ready = readyDefs.get(def);
	if (ready == null) {
		ready = { ...def, enabled: () => isStoreReady(def.store) && def.enabled?.() !== false };
		readyDefs.set(def, ready);
	}
	return ready;
}
