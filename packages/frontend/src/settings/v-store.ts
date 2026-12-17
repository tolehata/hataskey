/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import { serverStore } from './server-stores.js';
import type { SettingStore } from './types.js';
import type { ChatLayout } from '@/ui/chat/layout-model.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// UI C の値。ワークスペースの中にあり、サーバーに保存する

/** UI C のコードは大きいので、要るときに読み込む */
const uiCModule = shallowRef<typeof import('@/ui/chat/workspace.js') | null>(null);
/** UI C を開いていないときに、サーバーから読んだ値 */
const saved = shallowRef<ChatLayout | null>(null);

async function importUiC() {
	return uiCModule.value ??= await import('@/ui/chat/workspace.js');
}

/** 値を出すページの onShown で呼ぶ。ワークスペースがまだ無くても、作らない（ensureWorkspace は作る） */
export async function loadUiC(): Promise<void> {
	if ($i?.policies.canUseUiC !== true) return;
	try {
		const { workspace } = await importUiC();
		if (workspace.value == null) saved.value = (await misskeyApi('hata/ui-c/get', {})).layout;
	} catch (err) {
		console.error(err);
	}
}

/** 使えるときだけ変えられる。ワークスペースがまだ無い間は、既定のオン */
export function uiC(field: 'showWidgets' | 'showProgress' | 'showExamples'): SettingStore<boolean> {
	const store = serverStore<boolean>({
		read: () => (uiCModule.value?.workspace.value ?? saved.value)?.[field] ?? true,
		write: async value => {
			const { editWorkspace } = await importUiC();
			await editWorkspace(next => {
				next[field] = value;
			});
		},
	});
	return { ...store, reset: () => store.set(true), initial: () => true };
}
