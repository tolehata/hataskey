/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef } from 'vue';
import { globalEvents } from '@/events.js';
import { deepEqual } from '@/utility/deep-equal.js';
import { suggestReload } from '@/utility/reload-suggest.js';
import type { InjectionKey, Ref } from 'vue';
import type { SettingDef, SettingStore } from './types.js';

export type SettingNotice = {
	id: number;
	kind: 'saved' | 'failed';
	/** 変えた項目の key */
	key?: string;
	label: string;
	undo?: () => Promise<void>;
	retry?: () => Promise<void>;
};

export type SettingChanger = {
	/** 出す通知。保存の通知があればそれを、無ければ残っている失敗のうち一番新しいものを出す */
	notice: Readonly<Ref<SettingNotice | null>>;
	/** 変更か取り消しが保存されるたびに増える。見本を描き直す合図 */
	revision: Readonly<Ref<number>>;
	/** 保存中の項目の key。失敗して前の値を書き戻している間も含む */
	saving: Readonly<Ref<ReadonlySet<string>>>;
	change(def: SettingDef, value: unknown): Promise<void>;
	reset(def: SettingDef): Promise<void>;
	/** 今出ている通知だけを閉じる */
	dismiss(): void;
};

export const settingChangerKey = Symbol() as InjectionKey<SettingChanger>;

const SAVED_NOTICE_MS = 3200;

type Write = () => Promise<void>;

type ItemState = {
	/** この項目の、最後の操作の番号。これより古い操作の結果は、値にも通知にも触らない */
	latest: number;
	/** 結果を待っている操作の数 */
	running: number;
	/** 保存されていると分かっている、一番新しい状態。操作が終わっていれば端末の値がそれなので、null にする */
	saved: {
		op: number;
		restore: Write;
		/** restore で戻したときに見える値 */
		value: unknown;
		/** 保存はできたが、次の操作が始まっていたので「変更のあとにすること」をまだしていない */
		unapplied: boolean;
	} | null;
};

function isSame(a: unknown, b: unknown): boolean {
	return deepEqual(a as Parameters<typeof deepEqual>[0], b as Parameters<typeof deepEqual>[1]);
}

/** その場で投げた誤りも reject にする。write は呼んだ時点で動く */
async function attempt(write: Write): Promise<void> {
	await write();
}

export function createSettingChanger(): SettingChanger {
	const notice = shallowRef<SettingNotice | null>(null);
	const revision = ref(0);
	const saving = shallowRef<ReadonlySet<string>>(new Set());
	const items = new Map<string, ItemState>();
	// 操作の通し番号。通知の id にも使う
	let lastOp = 0;
	let saved: { key: string; notice: SettingNotice } | null = null;
	let savedTimer: number | undefined;
	// 項目ごとの失敗。閉じるか、再試行するか、その項目をもう一度変えるまで残す
	const failures = new Map<string, SettingNotice>();

	function updateNotice(): void {
		notice.value = saved?.notice ?? [...failures.values()].sort((a, b) => b.id - a.id).at(0) ?? null;
	}

	function clearSaved(): void {
		window.clearTimeout(savedTimer);
		saved = null;
		updateNotice();
	}

	function showSaved(key: string, next: SettingNotice): void {
		// 先に始めた操作の遅れた結果で、あとの操作の通知を消さない
		if (saved != null && saved.notice.id > next.id) return;
		window.clearTimeout(savedTimer);
		saved = { key, notice: next };
		savedTimer = window.setTimeout(clearSaved, SAVED_NOTICE_MS);
		updateNotice();
	}

	function showFailed(key: string, next: SettingNotice): void {
		failures.set(key, next);
		updateNotice();
	}

	/** この項目の前の通知を消す。「元に戻す」「再試行」は、もう効かない */
	function clearItem(key: string): void {
		failures.delete(key);
		if (saved?.key === key) clearSaved(); else updateNotice();
	}

	function dismiss(): void {
		if (saved != null) {
			clearSaved();
			return;
		}
		for (const [key, failure] of failures) {
			if (failure === notice.value) failures.delete(key);
		}
		updateNotice();
	}

	function applied(def: SettingDef): void {
		revision.value++;
		for (const after of def.after ?? []) {
			switch (after) {
				case 'reload': suggestReload(); break;
				case 'timeline': globalEvents.emit('reloadTimeline'); break;
				case 'notification': globalEvents.emit('reloadNotification'); break;
			}
		}
	}

	function updateSaving(key: string, on: boolean): void {
		const next = new Set(saving.value);
		if (on) next.add(key); else next.delete(key);
		saving.value = next;
	}

	/** 変更も「元に戻す」も同じ 1 つの操作として扱う。端末の値は、呼んだ時点で write が value に変える */
	async function run(def: SettingDef, store: SettingStore<unknown>, write: Write, value: unknown, kind: 'change' | 'undo'): Promise<void> {
		const op = ++lastOp;
		const item: ItemState = items.get(def.key) ?? { latest: 0, running: 0, saved: null };
		items.set(def.key, item);
		item.latest = op;
		item.running++;
		updateSaving(def.key, true);
		clearItem(def.key);

		/** あとからこの項目を変えていなければ続ける。通知のボタンはこれで、新しい値を上書きしない */
		const next = (nextWrite: Write, nextValue: unknown, nextKind: typeof kind) => async () => {
			if (op === item.latest) await run(def, store, nextWrite, nextValue, nextKind);
		};

		try {
			item.saved ??= { op: 0, restore: store.snapshot(), value: store.get(), unapplied: false };
			const writing = attempt(write);
			const written = store.snapshot();
			let ok = true;
			try {
				await writing;
			} catch (err) {
				ok = false;
				console.error(err);
			}

			const before = item.saved;
			if (ok) {
				if (op > before.op) item.saved = { op, restore: written, value, unapplied: op !== item.latest };
				if (op === item.latest) {
					if (kind === 'change') showSaved(def.key, { id: op, kind: 'saved', key: def.key, label: def.label, undo: next(before.restore, before.value, 'undo') });
					applied(def);
				}
			} else if (op === item.latest) {
				// 別の画面やタブで変えたあと（プロファイルの取り込みを含む）なら、その値を残す。再試行も、その値を上書きするので出さない
				if (!isSame(store.get(), value)) {
					item.saved = { op, restore: store.snapshot(), value: store.get(), unapplied: false };
					showFailed(def.key, { id: op, kind: 'failed', key: def.key, label: def.label });
					return;
				}
				item.saved = { ...before, op, unapplied: false };
				// 戻す書き込みも失敗することがある。端末の値はもう戻っていて、失敗も知らせるので、通知は足さない
				const restoring = attempt(before.restore).catch(err => console.error(err));
				showFailed(def.key, { id: op, kind: 'failed', key: def.key, label: def.label, retry: next(write, value, kind) });
				if (before.unapplied) applied(def);
				await restoring;
			}
		} finally {
			// applied の受け手が投げても、保存中のまま残さない
			item.running--;
			if (item.running === 0) {
				item.saved = null;
				updateSaving(def.key, false);
			}
		}
	}

	async function change(def: SettingDef, value: unknown): Promise<void> {
		const store: SettingStore<any> | null = def.store;
		if (store == null || isSame(store.get(), value)) return;
		await run(def, store, () => store.set(value), value, 'change');
	}

	async function reset(def: SettingDef): Promise<void> {
		if (def.store != null) await change(def, def.store.initial());
	}

	return { notice, revision, saving, change, reset, dismiss };
}
