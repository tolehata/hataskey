/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { getInitialPrefValue } from '@/preferences/manager.js';
import { deepEqual } from '@/utility/deep-equal.js';
import type { WaitingStore } from './async-store.js';
import type { DefaultValues, ValueOf } from '@/preferences/manager.js';
import type { PrefKey, SettingStore } from './types.js';

// commit は、ほかのタブが別のプロファイルを取り込んでいたときなど、保存できなかった場合に
// 何も返さずに戻る。これは commit を呼んだ中で同期的に決まるので、呼んだ直後に値を比べ、違えば reject する。
// （await のあとで比べると、待っている間に同じ項目をもう一度変えたときに、保存できた呼び出しまで失敗にしてしまう）
// async にするのは、端末への保存がその場で投げたとき（容量の超過など）も reject にするため
async function commitPref<K extends PrefKey>(key: K, value: ValueOf<K>): Promise<void> {
	const saving = prefer.commit(key, value);
	if (!deepEqual(prefer.s[key], value)) throw new Error(`Failed to save preference: ${key}`);
	await saving;
}

/** 2 つ以上の値を書く。values に無い鍵は触らない */
async function commitPrefs<K extends PrefKey>(keys: readonly K[], values: Partial<Pick<DefaultValues, K>>): Promise<void> {
	// 端末の値は必ずそろって変わるように、await を挟まずに全部の commit を呼ぶ。
	// 同期の失敗があれば、全部の結果を待ってから最初の誤りで reject する（前の値に戻すのは呼び出し側）
	const results = await Promise.allSettled(
		keys.filter(k => Object.hasOwn(values, k)).map(k => commitPref(k, values[k] as ValueOf<K>)),
	);
	const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
	if (failed) throw failed.reason;
}

export function pref<K extends PrefKey>(key: K): SettingStore<ValueOf<K>> {
	const self: SettingStore<ValueOf<K>> = {
		get: () => prefer.r[key].value as ValueOf<K>,
		set: value => commitPref(key, value),
		reset: () => self.set(self.initial()),
		initial: () => getInitialPrefValue(key),
		snapshot: () => {
			const before = prefer.s[key] as ValueOf<K>;
			return () => commitPref(key, before);
		},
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
		snapshot: () => inner.snapshot(),
		prefKeys: [key],
	};
	return self;
}

/** 1 つの色（#rrggbb）を、色の組の行（as: 'colors'）で読み書きする */
export function singleColor(inner: SettingStore<string>): SettingStore<string[]> {
	const self: SettingStore<string[]> = {
		get: () => [inner.get()],
		set: value => inner.set(value[0]),
		reset: () => inner.reset(),
		initial: () => [inner.initial()],
		snapshot: () => inner.snapshot(),
		prefKeys: inner.prefKeys,
	};
	if (inner.showSaved != null) self.showSaved = () => inner.showSaved!();
	// 読み込みを待つ保存先なら、読むまで押せないのも引き継ぐ
	const { loaded, busy } = inner as WaitingStore;
	if (loaded != null || busy != null) Object.assign(self, { loaded, busy });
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
		set: value => commitPrefs(keys, write(value)),
		reset: () => self.set(self.initial()),
		initial: () => {
			const v = {} as Pick<DefaultValues, K>;
			for (const k of keys) v[k] = getInitialPrefValue(k) as DefaultValues[K];
			return read(v);
		},
		snapshot: () => {
			const before = {} as Pick<DefaultValues, K>;
			for (const k of keys) before[k] = prefer.s[k] as DefaultValues[K];
			return () => commitPrefs(keys, before);
		},
		prefKeys: keys,
	};
	return self;
}

/** 呼ぶたびに、使う保存先を選ぶ。今の UI で保存先が違う項目に使う */
export function chosenStore<T>(choose: () => SettingStore<T>): SettingStore<T> {
	return {
		get: () => choose().get(),
		set: value => choose().set(value),
		reset: () => choose().reset(),
		initial: () => choose().initial(),
		snapshot: () => choose().snapshot(),
		get prefKeys() { return choose().prefKeys; },
	};
}

type TlFilterName = 'withRenotes' | 'withReplies' | 'withSensitive' | 'onlyFiles' | 'onlyCats';

// サーバーは withReplies と onlyFiles の組を拒否する（bothWithRepliesAndWithFiles）ので、片方をオンにしたらもう片方をオフにする
const TL_FILTER_EXCLUSIVE: Partial<Record<TlFilterName, TlFilterName>> = {
	withReplies: 'onlyFiles',
	onlyFiles: 'withReplies',
};

/** タイムラインの絞り込み（`store` の `tl.filter`）。ほかの値は消さない */
export function tlFilter(name: TlFilterName): SettingStore<boolean> {
	const other = TL_FILTER_EXCLUSIVE[name];
	// 自分が変えた相手の値。今の値と違えば、そのあと相手の項目かタイムラインのメニューで変えている。
	// メニューは押した 1 つだけを書くので、両方ともオンのこともある
	let otherWritten: boolean | undefined;
	const write = async (filter: typeof store.s.tl.filter): Promise<void> => {
		if (other != null) {
			const current = store.s.tl.filter[other];
			if (filter[other] !== current) otherWritten = filter[other];
			else if (current !== otherWritten) otherWritten = undefined; // ほかで変えた値を、自分が変えたことにしない
		}
		await store.set('tl', { ...store.s.tl, filter });
	};
	const self: SettingStore<boolean> = {
		get: () => store.r.tl.value.filter[name],
		set: value => {
			const filter = { ...store.s.tl.filter, [name]: value };
			if (value && other != null) filter[other] = false;
			return write(filter);
		},
		reset: () => self.set(self.initial()),
		initial: () => store.def.tl.default.filter[name],
		snapshot: () => {
			const before = store.s.tl.filter[name];
			const otherBefore = other != null && store.s.tl.filter[other];
			return async () => {
				const filter = { ...store.s.tl.filter, [name]: before };
				if (other != null) {
					if (filter[other] === otherWritten) filter[other] = otherBefore;
					// 相手があとからオンになっていて、戻すと新しく両方ともオンになるなら、相手を優先して何もしない
					else if (before && !otherBefore && filter[other]) return;
				}
				await write(filter);
			};
		},
		prefKeys: [],
	};
	return self;
}
