/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';
import { alertApiError } from './alert-api-error.js';
import type { PrefKey, SettingStore } from './types.js';
import { prefer } from '@/preferences.js';

/**
 * prefer の値の、デバイス間の同期を入り切りする。
 * オンにするときは confirm で済ませる。保存先の set まで進むと、やめただけでも「保存できませんでした」と出る
 */
export function prefSync(key: PrefKey): { store: SettingStore<boolean>; confirm: (on: boolean) => Promise<boolean> } {
	/** 同期の入り切りは prefer の値ではなく、Vue に追跡されないので、変えたことをこれで伝える */
	const synced = ref(0);
	let enabling: Promise<boolean> | null = null;

	/** ほかの端末と違う値なら、どちらを残すかを聞く。やめたときと、できなかったときは false（できなかったことは prefer が知らせる） */
	async function enable(): Promise<boolean> {
		try {
			await prefer.enableSync(key);
		} catch (err) {
			console.error(err);
			alertApiError(err);
		}
		synced.value++;
		return prefer.isSyncEnabled(key);
	}

	const store: SettingStore<boolean> = {
		get: () => {
			void synced.value;
			return prefer.isSyncEnabled(key);
		},
		set: async on => {
			if (on) {
				if (!await (enabling ??= enable().finally(() => { enabling = null; }))) throw new Error('Failed to enable sync');
			} else {
				prefer.disableSync(key);
				synced.value++;
			}
		},
		reset: () => store.set(false),
		initial: () => false,
		snapshot: () => {
			const before = store.get();
			return () => store.set(before);
		},
		prefKeys: [],
	};

	return {
		store,
		confirm: async on => !on || await store.set(true).then(() => true, () => false),
	};
}
