/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref, shallowRef, watch } from 'vue';
import { isSame } from './same.js';
import type * as Misskey from 'cherrypick-js';
import type { AccountPatch, SettingStore } from './types.js';
import { updateCurrentAccount } from '@/accounts.js';
import { $i } from '@/i.js';
import { store } from '@/store.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Me = Misskey.entities.MeDetailed;
type AccountKey = keyof AccountPatch & keyof Me;
type BooleanAccountKey = { [K in AccountKey]-?: Me[K] extends boolean ? K : never }[AccountKey];

/** 最後の変更から、まとめて送るまで */
const ACCOUNT_DELAY_MS = 800;

const running = ref(0);
/** これまでに失敗した保存の数 */
let failed = 0;

/** サーバーへの保存を待っているか、通信中 */
export const serverSaving = computed(() => running.value > 0);

/** サーバーへの保存を数える（serverSaving・finishSaving）。数えたい書き込みを包む */
export async function counted(write: () => Promise<void>): Promise<void> {
	running.value++;
	try {
		await write();
	} catch (err) {
		failed++;
		throw err;
	} finally {
		running.value--;
	}
}

/**
 * 保存できるまでの間も、新しい値を先に見せる保存先。その間に read の値が変わっても（meUpdated など）、見せる値は変わらない。
 * 失敗しても見せる値は残す（戻すのは呼び出し側。change.ts。戻せなければ showSaved を呼ぶ）。write は、read が新しい値を返すようにしてから終わる
 */
function overlaid<T>({ read, write, initial }: { read: () => T; write: (value: T) => Promise<void>; initial?: () => T }): SettingStore<T> {
	const overlay = shallowRef<{ value: T } | null>(null);
	let writing = 0;
	const self: SettingStore<T> = {
		get: () => overlay.value == null ? read() : overlay.value.value,
		set: async value => {
			// 失敗のあとに元の値へ戻すときは、ここで終わる
			if (writing === 0 && isSame(read(), value)) {
				overlay.value = null;
				return;
			}
			overlay.value = { value };
			writing++;
			try {
				await write(value);
				// あとから変えた値を待っている間は、そちらを見せておく
				if (writing === 1) overlay.value = null;
			} finally {
				writing--;
			}
		},
		reset: () => self.set(self.initial()),
		// サーバーの初期値は分からないので、何も変えない
		initial: initial ?? (() => self.get()),
		snapshot: () => {
			const before = self.get();
			return () => self.set(before);
		},
		// あとから変えた値を送っている間は、そちらを見せておく
		showSaved: () => { if (writing === 0) overlay.value = null; },
		prefKeys: [],
	};
	return self;
}

/** 変えるたびに write を呼ぶ。続けて変えたときは、サーバーに古い値が残らないように、前の結果を待ってから呼ぶ */
export function serverStore<T>({ read, write }: { read: () => T; write: (value: T) => Promise<void> }): SettingStore<T> {
	let last: Promise<void> | null = null;
	return overlaid({
		read,
		write: value => counted(() => {
			const current = last == null ? write(value) : last.then(() => write(value));
			const settled = current.catch(() => {}).then(() => {
				if (last === settled) last = null;
			});
			last = settled;
			return current;
		}),
	});
}

/** 画像の id を変えると、一緒に変わる値 */
const IMAGE_KEYS: Partial<Record<string, readonly (keyof Me)[]>> = {
	avatarId: ['avatarUrl', 'avatarBlurhash'],
	bannerId: ['bannerUrl', 'bannerBlurhash'],
};

async function sendUpdate(patch: AccountPatch): Promise<void> {
	const me = await misskeyApi('i/update', patch) as Partial<Record<string, unknown>>;
	// 空や既定の値は返事に載らないことがある（makeNotesHiddenBefore など）ので、そのときは送った値を使う
	const next: Record<string, unknown> = { ...patch };
	for (const key of Object.keys(patch).flatMap(sent => [sent, ...IMAGE_KEYS[sent] ?? []])) {
		if (key in me) next[key] = me[key];
	}
	updateCurrentAccount(next as Partial<Me>);
}

let lastUpdate: Promise<void> | null = null;

/**
 * i/update を 1 回送り、送った値だけを手元のアカウントに入れる。ほかの値は、別の保存が先に変えていることがあるので触らない。
 * サーバーは、送らなかった名前や自己紹介も読んで絵文字とタグを作り直すので、重ねると古い物で上書きされうる。前の結果を待ってから送る
 */
export function updateAccount(patch: AccountPatch): Promise<void> {
	const current = lastUpdate == null ? sendUpdate(patch) : lastUpdate.then(() => sendUpdate(patch));
	const settled = current.catch(() => {}).then(() => {
		if (lastUpdate === settled) lastUpdate = null;
	});
	lastUpdate = settled;
	return current;
}

// #region アカウントの値をまとめて送る
const queued = new Map<AccountKey, unknown>();
let waiters: { key: AccountKey; waiter: PromiseWithResolvers<void> }[] = [];
let timer: number | undefined;
/** 待つ時間が過ぎていて、前の通信が終わればすぐ送る */
let due = false;
let sending = false;

function queueAccount(key: AccountKey, value: unknown): Promise<void> {
	const waiter = Promise.withResolvers<void>();
	waiters.push({ key, waiter });
	queued.set(key, value);
	due = false;
	window.clearTimeout(timer);
	timer = window.setTimeout(flushAccount, ACCOUNT_DELAY_MS);
	return waiter.promise;
}

/** 値のせいで断られた。同じ値を送り直しても、また断られる */
export function isRejectedValue(err: unknown): boolean {
	return ['TOO_MANY_MUTED_WORDS', 'INVALID_REGEXP'].includes((err as { code?: string } | null)?.code ?? '');
}

/** まとめて送る。1 つの値のせいで全部を断られたら、1 つずつ送り直す。返すのは、保存できなかった引数と理由 */
async function sendTogether(patch: AccountPatch): Promise<Map<string, unknown>> {
	const errors = new Map<string, unknown>();
	const entries = Object.entries(patch);
	if (entries.length === 0) return errors;
	try {
		await updateAccount(patch);
	} catch (err) {
		if (entries.length === 1 || !isRejectedValue(err)) return new Map(entries.map(([key]) => [key, err]));
		for (const [key, value] of entries) {
			for (const [failedKey, reason] of await sendTogether({ [key]: value })) errors.set(failedKey, reason);
		}
	}
	return errors;
}

async function sendQueued(): Promise<void> {
	sending = true;
	while (due) {
		due = false;
		const sent = waiters;
		waiters = [];
		// 待つ間に元の値へ戻した物は送らない
		const patch = Object.fromEntries([...queued].filter(([key, value]) => !isSame($i?.[key], value)));
		queued.clear();
		const errors = await sendTogether(patch);
		for (const { key, waiter } of sent) {
			if (errors.has(key)) waiter.reject(errors.get(key)); else waiter.resolve();
		}
	}
	sending = false;
}

/** 待っている変更を、すぐに送る。通信中なら、終わってから送る */
export function flushAccount(): void {
	window.clearTimeout(timer);
	if (queued.size === 0) return;
	due = true;
	if (!sending) sendQueued();
}

/** 待っている変更をすぐに送り、保存が全部終わるのを待つ。その間に 1 つでも失敗したら false */
export async function finishSaving(): Promise<boolean> {
	const before = failed;
	flushAccount();
	if (serverSaving.value) {
		await new Promise<void>(resolve => {
			watch(serverSaving, () => resolve(), { once: true });
		});
	}
	return failed === before;
}
// #endregion

/** 自分のアカウントの値（i/update）。続けて変えた物は、ほかの項目もまとめて 1 回で送る。fallback は、値が無いときの値 */
export function account<K extends AccountKey>(key: K, fallback?: Me[K]): SettingStore<Me[K]> {
	return overlaid<Me[K]>({
		read: () => {
			const value = ($i as Me | null)?.[key];
			return (value === undefined ? fallback : value) as Me[K];
		},
		write: value => counted(() => queueAccount(key, value)),
	});
}

/** 反転して見せる */
export function accountNot(key: BooleanAccountKey): SettingStore<boolean> {
	const inner = account(key) as SettingStore<boolean>;
	const self: SettingStore<boolean> = {
		get: () => !inner.get(),
		set: value => inner.set(!value),
		reset: () => self.set(self.initial()),
		initial: () => !inner.initial(),
		snapshot: () => inner.snapshot(),
		showSaved: () => inner.showSaved?.(),
		prefKeys: [],
	};
	return self;
}

/** 以前からの保存先（store.ts）の値 */
export function pizzax<K extends keyof typeof store.def>(key: K): SettingStore<(typeof store.s)[K]> {
	type T = (typeof store.s)[K];
	const set = async (value: T): Promise<void> => {
		await store.set(key, value as Parameters<typeof store.set<K>>[1]);
	};
	return {
		get: () => store.r[key].value as T,
		set,
		reset: () => set(store.def[key].default as T),
		initial: () => store.def[key].default as T,
		snapshot: () => {
			const before = store.s[key];
			return () => set(before);
		},
		prefKeys: [],
	};
}

/** この端末だけに残す値（localStorage など） */
export function local<T>({ read, write, initial }: { read: () => T; write: (value: T) => void; initial: T }): SettingStore<T> {
	// read は Vue に追跡されないので、書いたことをこれで伝える
	const written = ref(0);
	return overlaid({
		read: () => {
			void written.value;
			return read();
		},
		write: async value => {
			write(value);
			written.value++;
		},
		initial: () => initial,
	});
}
