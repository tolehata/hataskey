/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, readonly, ref, shallowReactive, shallowRef, watch } from 'vue';
import { finishSetting } from './finish.js';
import { isSame } from './same.js';
import { finishSaving, updateAccount } from './server-stores.js';
import type { SettingDef } from './types.js';

// ほかのサーバーに送信される変更を、「反映」を押すまでためる所。
// 画面の読み込みごとに 1 つなので、設定を開いているウィンドウを閉じても残り、どの設定の画面からも同じ物が見える

type Entry = { def: SettingDef; value: unknown };

const entries = shallowReactive(new Map<string, Entry>());

/** 保存されている値と、送る中身が違うか */
function isChanged({ def, value }: Entry): boolean {
	const patch = def.federated!.patch;
	return !isSame(patch(value), patch(def.store!.get()));
}

/** 反映の途中で元の値へ戻した物と、ほかの端末で同じ値になった物は除く */
const changed = computed(() => new Map([...entries].filter(([, entry]) => isChanged(entry))));

const applying = ref(false);
const error = shallowRef<unknown>(null);
let running: Promise<boolean> | null = null;

// 保存されている値と同じになった物は忘れる。残しておくと、ほかの端末で別の値に変えたときに、古い値がよみがえる。
// 反映の途中は、送っている値がこれから保存されるので、終わるまで決められない
watch(() => applying.value ? [] : [...entries.keys()].filter(key => !changed.value.has(key)), keys => {
	for (const key of keys) entries.delete(key);
}, { flush: 'sync' });

async function send(): Promise<boolean> {
	error.value = null;
	if (changed.value.size === 0) return true;
	applying.value = true;
	try {
		// 承認制の解除は、サーバーにある「新しいアカウントだけ承認制」の期間で、待っている申請を承認する。
		// 変えたばかりの値が届く前に送ると、残るはずの申請まで承認される。届かなければ送らない
		if (!await finishSaving()) throw new Error('Failed to save the other settings');
		const asked = [...changed.value.values()];
		for (const { def, value } of asked) {
			if (def.confirm != null && !await def.confirm(value)) return false;
		}
		// 聞いている間に変えた物は、聞いていない値なので送らない
		const sent = asked.filter(entry => entries.get(entry.def.key) === entry);
		if (sent.length === 0) return false;
		try {
			await updateAccount(Object.assign({}, ...sent.map(({ def, value }) => def.federated!.patch(value))));
		} catch (err) {
			// 保存はできていて（meUpdated が先に届く）、返事だけを受け取れなかったことがある
			if (sent.some(isChanged)) throw err;
			console.error(err);
		}
		for (const entry of sent) {
			// 通信中に変えた物は、ためたまま残す
			if (entries.get(entry.def.key) === entry) entries.delete(entry.def.key);
		}
		for (const { def, value } of sent) {
			try {
				finishSetting(def, value);
			} catch (err) {
				// もう送れているので、失敗とは言わない
				console.error(err);
			}
		}
		return true;
	} catch (err) {
		console.error(err);
		error.value = err;
		return false;
	} finally {
		applying.value = false;
	}
}

export const staged = {
	/** ためている項目の数 */
	size: computed(() => changed.value.size),
	applying: readonly(applying),
	/** 最後の反映が失敗した理由。確認でキャンセルしたときは null */
	error: readonly(error),
	has: (key: string): boolean => changed.value.has(key),
	/** ためた物のうち、ロールによっては断られる項目の名前 */
	roleLimited: (): string[] => [...changed.value.values()].filter(({ def, value }) => def.federated!.roleLimited?.(value)).map(({ def }) => def.label),
	/** ためた値か、保存先の値 */
	valueOf(def: SettingDef): unknown {
		const entry = changed.value.get(def.key);
		return entry == null ? def.store?.get() : entry.value;
	},
	/** 保存されている値に戻したら、ためた物から外す。値を持つ項目なら、kind は問わない */
	stage(def: SettingDef, value: unknown): void {
		if (def.store == null || def.federated == null) throw new Error(`Cannot stage the setting: ${def.key}`);
		entries.set(def.key, { def, value });
	},
	discard: (): void => entries.clear(),
	/** まとめて 1 回で送る。送れたら true。失敗か、確認でキャンセルしたら、全部ためたまま false */
	apply: (): Promise<boolean> => running ??= send().finally(() => { running = null; }),
};
