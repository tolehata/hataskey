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
	label: string;
	undo?: () => Promise<void>;
	retry?: () => Promise<void>;
};

export type SettingChanger = {
	/** 一番新しい結果。1 つだけ出す */
	notice: Readonly<Ref<SettingNotice | null>>;
	/** 変更か取り消しが保存されるたびに増える。見本を描き直す合図 */
	revision: Readonly<Ref<number>>;
	/** 保存中の項目の key。失敗して前の値を書き戻している間も含む */
	saving: Readonly<Ref<ReadonlySet<string>>>;
	change(def: SettingDef, value: unknown): Promise<void>;
	reset(def: SettingDef): Promise<void>;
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
		/** 保存はできたが、次の操作が始まっていたので「変更のあとにすること」をまだしていない */
		unapplied: boolean;
	} | null;
};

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
	let noticeKey: string | null = null;
	let noticeTimer: number | undefined;

	function dismiss(): void {
		window.clearTimeout(noticeTimer);
		notice.value = null;
		noticeKey = null;
	}

	function show(key: string, next: SettingNotice): void {
		// 先に始めた操作の遅れた結果で、あとの操作の通知を消さない
		if (notice.value != null && notice.value.id > next.id) return;
		dismiss();
		notice.value = next;
		noticeKey = key;
		if (next.kind === 'saved') noticeTimer = window.setTimeout(dismiss, SAVED_NOTICE_MS);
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

	/** 変更も「元に戻す」も同じ 1 つの操作として扱う。端末の値は、呼んだ時点で write が変える */
	async function run(def: SettingDef, store: SettingStore<unknown>, write: Write, kind: 'change' | 'undo'): Promise<void> {
		const op = ++lastOp;
		const item: ItemState = items.get(def.key) ?? { latest: 0, running: 0, saved: null };
		items.set(def.key, item);
		item.latest = op;
		item.running++;
		item.saved ??= { op: 0, restore: store.snapshot(), unapplied: false };
		updateSaving(def.key, true);
		// この項目の前の通知の「元に戻す」「再試行」は、もう効かない
		if (noticeKey === def.key) dismiss();

		/** あとからこの項目を変えていなければ続ける。通知のボタンはこれで、新しい値を上書きしない */
		const next = (nextWrite: Write, nextKind: typeof kind) => async () => {
			if (op === item.latest) await run(def, store, nextWrite, nextKind);
		};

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
			if (op > before.op) item.saved = { op, restore: written, unapplied: op !== item.latest };
			if (op === item.latest) {
				applied(def);
				if (kind === 'change') show(def.key, { id: op, kind: 'saved', label: def.label, undo: next(before.restore, 'undo') });
			}
		} else if (op === item.latest) {
			item.saved = { op, restore: before.restore, unapplied: false };
			const restoring = attempt(before.restore);
			if (before.unapplied) applied(def);
			show(def.key, { id: op, kind: 'failed', label: def.label, retry: next(write, kind) });
			try {
				await restoring;
			} catch (err) {
				// 端末の値はもう戻っていて、失敗も知らせてあるので、通知は足さない
				console.error(err);
			}
		}

		item.running--;
		if (item.running === 0) {
			item.saved = null;
			updateSaving(def.key, false);
		}
	}

	async function change(def: SettingDef, value: unknown): Promise<void> {
		const store: SettingStore<any> | null = def.store;
		if (store == null || deepEqual(store.get(), value as Parameters<typeof deepEqual>[1])) return;
		await run(def, store, () => store.set(value), 'change');
	}

	async function reset(def: SettingDef): Promise<void> {
		if (def.store != null) await change(def, def.store.initial());
	}

	return { notice, revision, saving, change, reset, dismiss };
}
