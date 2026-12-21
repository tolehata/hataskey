/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue';
import type { InjectionKey, Ref, ShallowRef } from 'vue';

type ElementRef = Readonly<Ref<HTMLElement | null>>;

export const chatHeaderKey: InjectionKey<{ slot: ElementRef; page: ElementRef; settingsTools?: ShallowRef<HTMLElement | null> }> = Symbol('UI C route header');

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

// 設定の表示幅で、左右の操作を上の帯とナビゲーションの間で移す。
export function useChatSettingsTools(root: ElementRef) {
	const host = inject(chatHeaderKey, null);
	const target = host?.settingsTools;
	if (!host || !target) return;

	let observer: ResizeObserver | undefined;
	let current: HTMLElement | null = null;

	function detach() {
		observer?.disconnect();
		observer = undefined;
		if (target?.value === current) target.value = null;
		current = null;
	}

	function attach() {
		const bar = root.value?.querySelector<HTMLElement>('[data-hub-bar]');
		const nav = root.value?.querySelector<HTMLElement>('[data-hub-nav-head]');
		if (observer || !bar || !nav || !host?.page.value?.contains(bar) || !target) return;
		const sync = () => {
			current = bar.offsetHeight ? bar : nav;
			target.value = current;
		};
		observer = new ResizeObserver(sync);
		observer.observe(bar);
		sync();
	}

	onMounted(attach);
	onActivated(attach);
	onDeactivated(detach);
	onBeforeUnmount(detach);
}
