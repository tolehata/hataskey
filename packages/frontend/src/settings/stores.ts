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
// 何も返さずに戻る。これは commit を呼んだ中で同期的に決まるので、呼んだ直後に値を比べ、違えば reject する。
// （await のあとで比べると、待っている間に同じ項目をもう一度変えたときに、保存できた呼び出しまで失敗にしてしまう）
function commitPref<K extends PrefKey>(key: K, value: ValueOf<K>): Promise<void> {
	const saving = prefer.commit(key, value);
	if (!deepEqual(prefer.s[key], value)) return Promise.reject(new Error(`Failed to save preference: ${key}`));
	return Promise.resolve(saving);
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
			// 端末の値は必ずそろって変わるように、await を挟まずに全部の commit を呼ぶ。
			// 同期の失敗があれば、全部の結果を待ってから最初の誤りで reject する（前の値に戻すのは呼び出し側）
			const results = await Promise.allSettled(
				keys.filter(k => Object.hasOwn(changes, k)).map(k => commitPref(k, changes[k] as ValueOf<K>)),
			);
			const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
			if (failed) throw failed.reason;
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
