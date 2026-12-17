/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { getInitialPrefValue } from '@/preferences/manager.js';
import { deepEqual } from '@/utility/deep-equal.js';
import type { DefaultValues, ValueOf } from '@/preferences/manager.js';
import type { PrefKey, SettingStore } from './types.js';

// commit は、ほかのタブが別のプロファイルを取り込んでいたときなど、保存できなかった場合に
// 何も返さずに戻る。待ったあとの値が求めた値と違っていたら、保存できなかったものとして reject する。
async function commitPref<K extends PrefKey>(key: K, value: ValueOf<K>): Promise<void> {
	await prefer.commit(key, value);
	if (!deepEqual(prefer.s[key], value)) throw new Error(`Failed to save preference: ${key}`);
}

export function pref<K extends PrefKey>(key: K): SettingStore<ValueOf<K>> {
	const self: SettingStore<ValueOf<K>> = {
		get: () => prefer.r[key].value as ValueOf<K>,
		set: value => commitPref(key, value),
		reset: () => self.set(self.initial()),
		initial: () => getInitialPrefValue(key),
		prefKeys: [key],
	};
	return self;
}

/** 反転して見せる（hideXxx を「表示する」として出すときなど） */
export function prefNot(key: PrefKey): SettingStore<boolean> {
	const inner = pref(key) as SettingStore<boolean>;
	const self: SettingStore<boolean> = {
		get: () => !inner.get(),
		set: value => inner.set(!value),
		reset: () => self.set(self.initial()),
		initial: () => !inner.initial(),
		prefKeys: [key],
	};
	return self;
}

/** 2 つ以上の値でできている項目。read で見せる値を作り、write で書く値を返す */
export function prefPair<T, K extends PrefKey>(
	keys: readonly K[],
	read: (v: Pick<DefaultValues, K>) => T,
	write: (value: T) => Partial<Pick<DefaultValues, K>>,
): SettingStore<T> {
	const self: SettingStore<T> = {
		get: () => {
			const v = {} as Pick<DefaultValues, K>;
			for (const k of keys) v[k] = prefer.r[k].value as DefaultValues[K];
			return read(v);
		},
		set: async value => {
			const changes = write(value) as Record<string, unknown>;
			for (const k of keys) {
				if (Object.hasOwn(changes, k)) await commitPref(k, changes[k] as ValueOf<K>);
			}
		},
		reset: () => self.set(self.initial()),
		initial: () => {
			const v = {} as Pick<DefaultValues, K>;
			for (const k of keys) v[k] = getInitialPrefValue(k) as DefaultValues[K];
			return read(v);
		},
		prefKeys: keys,
	};
	return self;
}

type TlFilterName = 'withRenotes' | 'withReplies' | 'withSensitive' | 'onlyFiles' | 'onlyCats';

// サーバーは withReplies と onlyFiles の組を拒否する（bothWithRepliesAndWithFiles）ので、片方をオンにしたらもう片方をオフにする
const TL_FILTER_EXCLUSIVE: Partial<Record<TlFilterName, TlFilterName>> = {
	withReplies: 'onlyFiles',
	onlyFiles: 'withReplies',
};

/** タイムラインの絞り込み（`store` の `tl.filter`）。ほかの値は消さない */
export function tlFilter(name: TlFilterName): SettingStore<boolean> {
	const self: SettingStore<boolean> = {
		get: () => store.r.tl.value.filter[name],
		set: async value => {
			const current = store.s.tl;
			const filter = { ...current.filter, [name]: value };
			const other = TL_FILTER_EXCLUSIVE[name];
			if (value && other != null) filter[other] = false;
			await store.set('tl', { ...current, filter });
		},
		reset: () => self.set(self.initial()),
		initial: () => store.def.tl.default.filter[name],
		prefKeys: [],
	};
	return self;
}
