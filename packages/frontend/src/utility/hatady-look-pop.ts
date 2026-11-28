/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 段階8c): Hatady の PC のナビの下に開くメニュー。開くのは1つだけ。
// 外を押す・Esc で閉じる。メニューの中（data-hdl-pop）と、開くボタン（data-hdl-pop-trigger）を押したときは閉じない。

import { onBeforeUnmount, onMounted, ref } from 'vue';

export function useHatadyLookPop<T extends string>() {
	const open = ref<T | null>(null);

	function toggle(name: T): void { open.value = open.value === name ? null : name; }

	function close(): void { open.value = null; }

	function onPointer(event: PointerEvent): void {
		if (open.value == null) return;
		const target = event.target instanceof Element ? event.target : null;
		if (target?.closest('[data-hdl-pop], [data-hdl-pop-trigger]')) return;
		close();
	}

	function onKey(event: KeyboardEvent): void {
		if (event.key === 'Escape' && open.value != null) close();
	}

	onMounted(() => {
		window.document.addEventListener('pointerdown', onPointer, true);
		window.document.addEventListener('keydown', onKey);
	});
	onBeforeUnmount(() => {
		window.document.removeEventListener('pointerdown', onPointer, true);
		window.document.removeEventListener('keydown', onKey);
	});
	return { open, toggle, close };
}
