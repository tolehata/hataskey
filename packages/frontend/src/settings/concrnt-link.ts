/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// コンカレントでのログインを連携しているか。管理者の切り替えがオフでも、連携済みの人は解除できるようにする

const linked = ref<boolean | null>(null);

/** 返事が来るまでは false */
export function canUseConcrntSignin(): boolean {
	return instance.enableConcrntSignin || linked.value === true;
}

/** ページを開いたときに聞く。切り替えがオンなら、答えに関係なく出すので聞かない */
export async function askConcrntLink(): Promise<void> {
	if ($i == null || instance.enableConcrntSignin) return;
	try {
		linked.value = (await misskeyApi('hata/concrnt/signin/show', {})).linked;
	} catch (err) {
		console.error(err);
	}
}

export function forgetConcrntLink(): void {
	linked.value = null;
}
