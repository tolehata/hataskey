/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef, watch } from 'vue';
import { finishSetting } from './finish.js';
import { isSame } from './same.js';
import { isRejectedValue } from './server-stores.js';
import { savingFailure, stagedFailure } from './staged-failure.js';
import { staged } from './staged.js';
import type { InjectionKey, Ref } from 'vue';
import type { SettingDef, SettingStore } from './types.js';
import { i18n } from '@/i18n.js';

export type SettingNotice = {
	id: number;
	kind: 'saved' | 'failed';
	/** 変えた項目の key */
	key?: string;
	label: string;
	/** 「保存しました」「保存できませんでした」の代わりに出す文 */
	message?: string;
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
	/** 画面に出す値。反映を待っている値があればそれ、無ければ保存先の値 */
	valueOf(def: SettingDef): any;
	/** その場で保存する。ほかのサーバーに送信される項目は、ためるだけ */
	change(def: SettingDef, value: unknown): Promise<void>;
	/** ためた変更を反映して、結果を知らせる。送れたら true */
	applyStaged(): Promise<boolean>;
	reset(def: SettingDef): Promise<void>;
	/** まとめて初期値に戻す。知らせと「元に戻す」は 1 つ。失敗した物だけを、前の値に戻す */
	resetAll(defs: readonly SettingDef[]): Promise<void>;
	/** まとめて変える。知らせと「元に戻す」は 1 つ。失敗した物だけを、前の値に戻す。savedNotice は、保存できたときの知らせの名前と文（無ければ件数） */
	changeAll(entries: readonly (readonly [SettingDef, unknown])[], savedNotice?: { label: string; message: string }): Promise<void>;
	/** 今出ている通知だけを閉じる */
	dismiss(): void;
};

export const settingChangerKey = Symbol() as InjectionKey<SettingChanger>;

const SAVED_NOTICE_MS = 3200;
/** 「反映」の結果の通知の key。項目の key とは重ならない */
const STAGED = '(staged)';
/** まとめて変えた結果の通知の key */
const TOGETHER = '(together)';

type Write = () => Promise<void>;

/** 1 つの項目の操作の結果の届け先。渡さなければ、その項目の通知として出す */
type Report = {
	saved(notice: SettingNotice, undo: Step): void;
	failed(notice: SettingNotice, retry?: Step): void;
};

type Step = (report?: Report) => Promise<void>;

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

/** その場で投げた誤りも reject にする。write は呼んだ時点で動く */
async function attempt(write: Write): Promise<void> {
	await write();
}

/** onFailed は、失敗を知らせるたびに呼ぶ。画面を離れたあとは notice が見えないので、使う側が別に知らせる */
/**
 * onUsed は、項目を使ったとき（保存できた変更と、ほかのサーバーに送る項目をためたとき。「元に戻す」は含めない）に呼ぶ。
 * 最近使用した設定の記録。項目の一覧（catalog）をここから読まないように、画面から渡す
 */
export function createSettingChanger({ onFailed, onUsed }: { onFailed?: (notice: SettingNotice) => void; onUsed?: (key: string) => void } = {}): SettingChanger {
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
	/** まとめて変えた失敗（TOGETHER）の知らせを、今も失敗したままの項目だけで作り直す。1 つも無ければ null */
	let remake: () => SettingNotice | null = () => null;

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
		onFailed?.(next);
	}

	/** この項目の前の通知を消す。「元に戻す」「再試行」は、もう効かない */
	function clearItem(key: string): void {
		failures.delete(key);
		if (failures.has(TOGETHER)) {
			const rest = remake();
			if (rest == null) failures.delete(TOGETHER); else failures.set(TOGETHER, rest);
		}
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

	function applied(def: SettingDef, value: unknown): void {
		revision.value++;
		finishSetting(def, value);
	}

	function updateSaving(key: string, on: boolean): void {
		const next = new Set(saving.value);
		if (on) next.add(key); else next.delete(key);
		saving.value = next;
	}

	function reportOf(key: string): Report {
		return {
			saved: (next, undo) => showSaved(key, { ...next, undo: () => undo() }),
			failed: (next, retry) => showFailed(key, { ...next, retry: retry && (() => retry()) }),
		};
	}

	/** 変更も「元に戻す」も同じ 1 つの操作として扱う。端末の値は、呼んだ時点で write が value に変える */
	async function run(def: SettingDef, store: SettingStore<unknown>, write: Write, value: unknown, kind: 'change' | 'undo', report: Report = reportOf(def.key)): Promise<void> {
		const op = ++lastOp;
		const item: ItemState = items.get(def.key) ?? { latest: 0, running: 0, saved: null };
		items.set(def.key, item);
		item.latest = op;
		item.running++;
		updateSaving(def.key, true);
		clearItem(def.key);

		/** あとからこの項目を変えていなければ続ける。通知のボタンはこれで、新しい値を上書きしない */
		const next = (nextWrite: Write, nextValue: unknown, nextKind: typeof kind): Step => async nextReport => {
			if (op === item.latest) await run(def, store, nextWrite, nextValue, nextKind, nextReport);
		};

		try {
			item.saved ??= { op: 0, restore: store.snapshot(), value: store.get(), unapplied: false };
			const writing = attempt(write);
			const written = store.snapshot();
			let ok = true;
			let reason: unknown;
			try {
				await writing;
			} catch (err) {
				ok = false;
				reason = err;
				console.error(err);
			}

			const before = item.saved;
			if (ok) {
				if (op > before.op) item.saved = { op, restore: written, value, unapplied: op !== item.latest };
				if (op === item.latest) {
					if (kind === 'change') {
						report.saved({ id: op, kind: 'saved', key: def.key, label: def.label }, next(before.restore, before.value, 'undo'));
						onUsed?.(def.key);
					}
					applied(def, value);
				}
			} else if (op === item.latest) {
				// 別の画面やタブで変えたあと（プロファイルの取り込みを含む）なら、その値を残す。再試行も、その値を上書きするので出さない
				if (!isSame(store.get(), value)) {
					item.saved = { op, restore: store.snapshot(), value: store.get(), unapplied: false };
					report.failed({ id: op, kind: 'failed', key: def.key, label: def.label });
					return;
				}
				item.saved = { ...before, op, unapplied: false };
				// 戻す書き込みも失敗することがある。端末の値はもう戻っていて、失敗も知らせるので、通知は足さない
				const restoring = attempt(before.restore).catch(err => {
					console.error(err);
					store.showSaved?.();
				});
				report.failed({ id: op, kind: 'failed', key: def.key, label: def.label, message: savingFailure(reason) }, isRejectedValue(reason) ? undefined : next(write, value, kind));
				if (before.unapplied) applied(def, before.value);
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

	/** いくつもの項目の操作を続けて始めて、結果を 1 つの通知にまとめる */
	async function runTogether(steps: readonly Step[], savedNotice?: { label: string; message: string }): Promise<void> {
		clearItem(TOGETHER);
		const id = ++lastOp;
		const saves = new Map<number, { notice: SettingNotice; undo: Step }>();
		const misses = new Map<number, { notice: SettingNotice; retry?: Step }>();
		const results = await Promise.allSettled(steps.map((step, i) => step({
			saved: (next, undo) => { saves.set(i, { notice: next, undo }); },
			failed: (next, retry) => { misses.set(i, { notice: next, retry }); },
		})));
		// 同じ保存値を持つ項目があっても初めの値に戻るように、変えたときと逆の順に戻す
		const undos = steps.flatMap((_, i) => saves.get(i)?.undo ?? []).reverse();
		const undo = undos.length === 0 ? undefined : () => runTogether(undos);
		const failure = (): SettingNotice | null => {
			// あとからその項目を変えていれば、もう失敗ではない
			const failed = [...misses.values()].filter(({ notice: miss }) => items.get(miss.key!)?.latest === miss.id);
			if (failed.length === 0) return null;
			const retries = failed.flatMap(({ retry }) => retry ?? []);
			return {
				id, kind: 'failed', undo,
				label: failed.map(({ notice: { label } }) => label).join(' / '),
				message: failed.find(({ notice: { message } }) => message != null)?.notice.message,
				retry: retries.length < failed.length ? undefined : () => runTogether(retries),
			};
		};
		const failed = failure();
		if (failed != null) {
			remake = failure;
			showFailed(TOGETHER, failed);
		} else if (saves.size > 0) {
			const label = savedNotice?.label ?? (saves.size === 1 ? [...saves.values()][0].notice.label : i18n.tsx._hata._settingsHub._save.count({ n: String(saves.size) }));
			showSaved(TOGETHER, { id, kind: 'saved', label, message: savedNotice?.message, undo });
		}
		// 保存のあとの処理（applied）が投げた誤り。結果の知らせは、それと関わりなく出す
		for (const result of results) {
			if (result.status === 'rejected') console.error(result.reason);
		}
	}

	async function change(def: SettingDef, value: unknown): Promise<void> {
		const store: SettingStore<any> | null = def.store;
		if (store == null) return;
		if (def.federated != null) {
			staged.stage(def, value);
			onUsed?.(def.key);
			return;
		}
		if (isSame(store.get(), value)) return;
		// 聞いている間に、ほかの所で同じ値になっていることがある
		if (def.confirm != null && (!await def.confirm(value) || isSame(store.get(), value))) return;
		await run(def, store, () => store.set(value), value, 'change');
	}

	function clearStagedFailure(): void {
		if (failures.delete(STAGED)) updateNotice();
	}

	// 取り消すか元の値に戻して、反映する変更が無くなったら、失敗の通知も要らない
	watch(staged.size, size => { if (size === 0) clearStagedFailure(); }, { flush: 'sync' });

	async function applyStaged(): Promise<boolean> {
		const label = i18n.tsx._hata._settingsHub._save.count({ n: String(staged.size.value) });
		clearStagedFailure();
		const ok = await staged.apply();
		const id = ++lastOp;
		if (ok) {
			revision.value++;
			showSaved(STAGED, { id, kind: 'saved', label, message: i18n.ts._hata._settingsHub._save.applied });
		} else if (staged.error.value != null && staged.size.value > 0) {
			// 帯に「反映」が残るので、「再試行」は付けない
			const reason = stagedFailure(staged.error.value);
			const failed = i18n.ts._hata._settingsHub._save.failed;
			showFailed(STAGED, { id, kind: 'failed', label: reason == null ? label : failed, message: reason ?? failed });
		}
		return ok;
	}

	async function reset(def: SettingDef): Promise<void> {
		if (def.store != null) await change(def, def.store.initial());
	}

	async function changeAll(entries: readonly (readonly [SettingDef, unknown])[], savedNotice?: { label: string; message: string }): Promise<void> {
		const steps: Step[] = [];
		for (const [def, value] of entries) {
			const store: SettingStore<any> | null = def.store;
			if (store == null) continue;
			// ほかのサーバーに送信される項目は、change と同じく、ためるだけ
			if (def.federated != null) {
				staged.stage(def, value);
				onUsed?.(def.key);
				continue;
			}
			if (isSame(store.get(), value) || (def.confirm != null && !await def.confirm(value))) continue;
			steps.push(report => run(def, store, () => store.set(value), value, 'change', report));
		}
		if (steps.length > 0) await runTogether(steps, savedNotice);
	}

	async function resetAll(defs: readonly SettingDef[]): Promise<void> {
		// ほかのサーバーに送信される項目は、「反映」を押すまで変えない
		await changeAll(defs.flatMap(def => def.store == null || def.federated != null || def.resettable === false ? [] : [[def, def.store.initial()] as const]));
	}

	return { notice, revision, saving, valueOf: staged.valueOf, change, applyStaged, reset, resetAll, changeAll, dismiss };
}
