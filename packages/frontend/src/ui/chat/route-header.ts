/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject, onActivated, onDeactivated, onMounted, ref } from 'vue';
import type { InjectionKey, Ref } from 'vue';

type ElementRef = Readonly<Ref<HTMLElement | null>>;

export const chatHeaderKey: InjectionKey<{ slot: ElementRef; page: ElementRef }> = Symbol('UI C route header');

// メインの RouterView 直下だけを対象にし、別ウィンドウやキャッシュ中のページの操作を混ぜない。
export function useChatHeader(root: ElementRef) {
	const host = inject(chatHeaderKey, null);
	const active = ref(false);
	if (host) {
		const activate = () => {
			const container = root.value?.closest('._pageContainer');
			const surfaces = '._pageScrollable, ._pageScrollableReversed, [data-chat-surface]';
			const page = root.value?.closest(surfaces);
			// 新設定ではページの外側に切り替え用の section が一枚入る。
			active.value = !!container && container.parentElement === host.page.value
				&& !!page && !page.parentElement?.closest(surfaces);
		};
		onMounted(activate);
		onActivated(activate);
		onDeactivated(() => {
			active.value = false;
		});
	}
	return computed(() => active.value ? host?.slot.value ?? null : null);
}
