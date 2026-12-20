/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef } from 'vue';
import { isSame } from './same.js';
import { account, counted } from './server-stores.js';
import { pref } from './stores.js';
import type { Ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { AccountPatch, PrefKey, SettingStore } from './types.js';
import type { ValueOf } from '@/preferences/manager.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { getInitialPrefValue } from '@/preferences/manager.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 1 つの値（オブジェクトや配列）を、いくつもの項目で分けて変える保存先。
// 通知の受信設定・データの節約・Hatask の registry のように、保存先が全体を 1 回で書き換える物に使う。
// 項目ごとに「今の全体＋自分の値」を送ると、続けて変えたときに前の項目の変更を古い全体で消してしまうので、
// まだ保存できていない変更を順に重ねた全体を持ち、それを送る

type Me = Misskey.entities.MeDetailed;
type AccountKey = keyof AccountPatch & keyof Me;

export type ObjectStore<T extends object> = {
	/** 1 つの鍵の保存先。fallback は、鍵が無いときの値（初期値にも使う） */
	field<K extends keyof T>(key: K, fallback: T[K]): SettingStore<T[K]>;
	whole: SettingStore<T>;
};

type Change<T> = {
	id: number;
	/** 変えた所。null は全体 */
	part: string | null;
	apply: (base: T) => T;
	done: PromiseWithResolvers<void>;
};

let lastChange = 0;

/**
 * 保存を待っている変更と、失敗したがまだ見せている変更を持つ。
 * 失敗した変更は送る値から外し、呼び出し側が戻す（change.ts が snapshot で戻す）か showSaved を呼ぶまでは見せる。
 * そうしないと、失敗したあとにほかの項目を変えたとき、失敗した値まで一緒に送ってしまう
 */
function createChanges<T>(read: () => T) {
	const waiting = shallowRef<readonly Change<T>[]>([]);
	const failed = shallowRef<readonly Change<T>[]>([]);
	const fold = (list: readonly Change<T>[]): T => list.reduce((value, change) => change.apply(value), read());
	const forget = (part: string | null) => {
		failed.value = failed.value.filter(change => part != null && change.part !== part);
	};
	return {
		/** 送る値 */
		pending: () => fold(waiting.value),
		/** 見せる値 */
		shown: () => fold([...waiting.value, ...failed.value].sort((a, b) => a.id - b.id)),
		waiting: () => waiting.value,
		add(part: string | null, apply: (base: T) => T): Change<T> {
			// 同じ所を変え直したら、失敗して見せていた値は要らない
			forget(part);
			const change: Change<T> = { id: ++lastChange, part, apply, done: Promise.withResolvers<void>() };
			waiting.value = [...waiting.value, change];
			return change;
		},
		/** ok でなければ、error で reject する */
		settle(list: readonly Change<T>[], ok: boolean, error?: unknown): void {
			waiting.value = waiting.value.filter(change => !list.includes(change));
			if (!ok) failed.value = [...failed.value, ...list];
			for (const change of list) {
				if (ok) change.done.resolve(); else change.done.reject(error);
			}
		},
		forget,
	};
}

type Changes<T> = ReturnType<typeof createChanges<T>>;

/** 変更を足して送り、その変更の保存が終わるのを待つ */
type Put<T> = (part: string | null, apply: (base: T) => T) => Promise<void>;

function withKey<T extends object>(base: T, key: PropertyKey, had: boolean, value: unknown): T {
	if (had) return { ...base, [key]: value };
	const next = { ...base } as Record<PropertyKey, unknown>;
	delete next[key];
	return next as T;
}

function objectStore<T extends object>(changes: Changes<T>, put: Put<T>, o: { initial: () => T | null; extra?: object }): ObjectStore<T> {
	const whole: SettingStore<T> = {
		get: () => changes.shown(),
		set: value => put(null, () => value),
		reset: () => whole.set(whole.initial()),
		// 初期値が分からなければ、何も変えない
		initial: () => o.initial() ?? whole.get(),
		snapshot: () => {
			const before = whole.get();
			return () => whole.set(before);
		},
		showSaved: () => changes.forget(null),
		prefKeys: [],
		...o.extra,
	};
	return {
		whole,
		field<K extends keyof T>(key: K, fallback: T[K]): SettingStore<T[K]> {
			const part = String(key);
			const self: SettingStore<T[K]> = {
				get: () => {
					const value = changes.shown()[key];
					return value === undefined ? fallback : value;
				},
				set: value => put(part, base => ({ ...base, [key]: value })),
				reset: () => self.set(self.initial()),
				initial: () => {
					const value = o.initial()?.[key];
					return value === undefined ? fallback : value;
				},
				// 鍵が無かったときは、鍵を消して戻す（fallback を書き足すと、元と違う値になる）
				snapshot: () => {
					const shown = changes.shown();
					const had = Object.hasOwn(shown, key);
					const before = shown[key];
					return () => put(part, base => withKey(base, key, had, before));
				},
				showSaved: () => changes.forget(part),
				prefKeys: [],
				...o.extra,
			};
			return self;
		},
	};
}

/** 変えたらすぐに、まだ保存できていない全体を write で送る。write が続けて呼ばれたときにまとめるかは write が決める */
function sendAtOnce<T>(changes: Changes<T>, read: () => T, write: (value: T) => Promise<void>): Put<T> {
	let writing = 0;
	return (part, apply) => {
		const change = changes.add(part, apply);
		const next = changes.pending();
		// 失敗のあとに元の値へ戻すときは、送らない
		if (writing === 0 && isSame(next, read())) {
			changes.settle([change], true);
			return change.done.promise;
		}
		writing++;
		// 数を減らしてから知らせる。知らせを受けて戻すときに、まだ送っていると思って送り直さないように
		write(next).then(() => {
			writing--;
			changes.settle([change], true);
		}, err => {
			writing--;
			changes.settle([change], false, err);
		});
		return change.done.promise;
	};
}

function cached<S>(cache: Map<string, unknown>, id: string, make: () => S): S {
	if (!cache.has(id)) cache.set(id, make());
	return cache.get(id) as S;
}

const accountObjects = new Map<string, unknown>();

/** 自分のアカウントのオブジェクトの値（i/update）。続けて変えた物は、ほかの項目もまとめて 1 回で送る（server-stores.ts の account） */
export function accountObject<K extends AccountKey>(key: K): ObjectStore<NonNullable<Me[K]> & object> {
	type T = NonNullable<Me[K]> & object;
	return cached(accountObjects, key, () => {
		const read = (): T => (($i as Me | null)?.[key] ?? {}) as T;
		const inner = account(key) as SettingStore<T>;
		const changes = createChanges(read);
		return objectStore(changes, sendAtOnce(changes, read, value => inner.set(value)), { initial: () => null });
	});
}

const accountSets = new Map<string, unknown>();

/**
 * 自分のアカウントの、文字列の配列の値（i/update）。has(v) は「v が入っているか」の真偽の保存先。
 * initial は、サーバーの初期値（無ければ、初期値に戻す操作は何も変えない）
 */
export function accountSet<K extends AccountKey>(key: K, initial?: readonly string[]): { has(value: string): SettingStore<boolean> } {
	const { changes, put } = cached(accountSets, key, () => {
		const read = (): string[] => (($i as Me | null)?.[key] ?? []) as string[];
		const inner = account(key) as SettingStore<string[]>;
		const shared = createChanges(read);
		return { changes: shared, put: sendAtOnce(shared, read, value => inner.set(value)) };
	});
	return {
		has(value: string): SettingStore<boolean> {
			// 入っているかどうかが変わらなければ、同じ配列を返す（並びを変えず、戻すときに送らない）
			const toggle = (on: boolean) => (base: string[]) => base.includes(value) === on ? base : on ? [...base, value] : base.filter(v => v !== value);
			const self: SettingStore<boolean> = {
				get: () => changes.shown().includes(value),
				set: on => put(value, toggle(on)),
				reset: () => self.set(self.initial()),
				initial: () => initial == null ? self.get() : initial.includes(value),
				snapshot: () => {
					const before = self.get();
					return () => self.set(before);
				},
				showSaved: () => changes.forget(value),
				prefKeys: [],
			};
			return self;
		},
	};
}

const prefObjects = new Map<string, unknown>();

/** 端末の設定（prefer）のオブジェクトの値。prefKeys は whole だけが持つ（項目が持つかは使う側が決める） */
export function prefObject<K extends PrefKey>(key: K): ObjectStore<ValueOf<K> & object> {
	type T = ValueOf<K> & object;
	return cached(prefObjects, key, () => {
		const read = (): T => prefer.r[key].value as T;
		const inner = pref(key) as SettingStore<T>;
		const changes = createChanges(read);
		const store = objectStore(changes, sendAtOnce(changes, read, value => inner.set(value)), { initial: () => getInitialPrefValue(key) as T });
		return { ...store, whole: { ...store.whole, prefKeys: [key] } };
	});
}

export type RegistryObject<T extends object> = ObjectStore<T> & {
	/** i/registry/get で読む。無ければ initial */
	load(): Promise<void>;
	/** 読み込むまでは false。その間、行は押せない */
	loaded: Ref<boolean>;
};

const registryObjects = new Map<string, unknown>();

/**
 * registry のオブジェクトの値（i/registry/set）。書くときは、直前に読んだか書いた全体に変えた所を重ね、beforeSave を通して送る。
 * 続けて変えた物は 1 本の列で順に送る。前の書き込みが失敗したら、その変更は次の書き込みに入れない。
 * 保存先は scope と key ごとに 1 つで、opts は初めに呼んだときの物を使う
 */
export function registryObject<T extends object>(scope: string[], key: string, opts: { initial: T; beforeSave?: (next: T, prev: T) => T }): RegistryObject<T> {
	return cached(registryObjects, JSON.stringify([scope, key]), () => {
		const saved = shallowRef<T>(opts.initial);
		const loaded = ref(false);
		const read = () => saved.value;
		const changes = createChanges(read);
		let loading: Promise<void> | null = null;
		let running = false;

		async function fetchSaved(): Promise<void> {
			try {
				const value = await misskeyApi('i/registry/get', { scope, key });
				saved.value = value != null && typeof value === 'object' && !Array.isArray(value) ? value as T : opts.initial;
			} catch (err) {
				if ((err as { code?: string } | null)?.code !== 'NO_SUCH_KEY') throw err;
				saved.value = opts.initial;
			}
			loaded.value = true;
		}

		function load(): Promise<void> {
			loading ??= fetchSaved().finally(() => { loading = null; });
			return loading;
		}

		async function pump(): Promise<void> {
			running = true;
			try {
				while (changes.waiting().length > 0) {
					let included: readonly Change<T>[] = [];
					try {
						await counted(async () => {
							if (!loaded.value) await load();
							included = changes.waiting();
							const prev = saved.value;
							const next = changes.pending();
							// 失敗を戻したときなど、保存されている値と同じなら送らない
							if (isSame(next, prev)) return;
							const value = opts.beforeSave?.(next, prev) ?? next;
							await misskeyApi('i/registry/set', { scope, key, value });
							saved.value = value;
						});
						changes.settle(included, true);
					} catch (err) {
						// 読み込めなかったときは、待っている物を全部断る
						changes.settle(included.length > 0 ? included : changes.waiting(), false, err);
					}
				}
			} finally {
				running = false;
			}
		}

		const put: Put<T> = (part, apply) => {
			const change = changes.add(part, apply);
			if (!running && loaded.value && isSame(changes.pending(), read())) {
				changes.settle([change], true);
			} else if (!running) {
				void pump();
			}
			return change.done.promise;
		};

		return { ...objectStore(changes, put, { initial: () => opts.initial, extra: { loaded } }), load, loaded };
	});
}
