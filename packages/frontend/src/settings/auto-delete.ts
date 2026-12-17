/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref, shallowRef } from 'vue';
import { serverStore } from './server-stores.js';
import type * as Misskey from 'cherrypick-js';
import type { SettingStore } from './types.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// ノートの自動削除。i/update ではなく専用の API なので、ページを開いたときに読み込む。
// 2 つの値は別々に送る。サーバーは送らなかった値を変えないので、片方の変更で、もう片方を古い値に戻すことが無い

type AutoDelete = Misskey.Endpoints['i/auto-delete-settings']['res'];

export const MAX_AUTO_DELETE_DAYS = 3650;

const saved = shallowRef<AutoDelete | null>(null);
const failed = ref(false);
let loading: Promise<void> | null = null;
/** 送り始めたときと、終えたときに増える */
let writes = 0;

/** 今の値が分かるまでは、変えられない */
export const autoDeleteReady = computed(() => saved.value != null && !failed.value);
export const autoDeleteFailed = computed(() => failed.value);

async function load(): Promise<void> {
	const before = writes;
	try {
		const next = await misskeyApi('i/auto-delete-settings');
		// 待っている間に変えていたら、返事のほうが古いことがある
		if (writes === before) saved.value = next;
		failed.value = false;
	} catch (err) {
		console.error(err);
		failed.value = true;
	}
}

export function loadAutoDelete(): Promise<void> {
	return loading ??= load().finally(() => { loading = null; });
}

export function forgetAutoDelete(): void {
	saved.value = null;
	failed.value = false;
}

function autoDelete<K extends keyof AutoDelete>(key: K, fallback: AutoDelete[K]): SettingStore<AutoDelete[K]> {
	return serverStore<AutoDelete[K]>({
		read: () => saved.value?.[key] ?? fallback,
		write: async value => {
			writes++;
			try {
				await misskeyApi('i/update-auto-delete-settings', { [key]: value });
				if (saved.value != null) saved.value = { ...saved.value, [key]: value };
			} finally {
				writes++;
			}
		},
	});
}

export const autoDeleteDays = autoDelete('autoDeleteNotesAfterDays', null);
export const autoDeleteKeepFavorites = autoDelete('autoDeleteKeepFavorites', true);

/** 欄の字を日数にする。空は null（無効）、保存できない字は undefined */
export function parseAutoDeleteDays(text: string): number | null | undefined {
	const digits = text.normalize('NFKC').trim();
	if (digits === '') return null;
	const days = /^\d+$/.test(digits) ? Number(digits) : 0;
	return days >= 1 && days <= MAX_AUTO_DELETE_DAYS ? days : undefined;
}
