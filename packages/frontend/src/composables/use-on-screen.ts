/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref } from 'vue';
import type { ComputedRef, Ref } from 'vue';

/**
 * 部品が画面に出ているか。くり返しの処理を、見えていない間だけ止めるのに使う。
 * KeepAlive で外れているとき・display: none や画面の外にあるとき・タブが隠れているときは false。
 */
export function useOnScreen(target: Readonly<Ref<Element | null | undefined>>): ComputedRef<boolean> {
	const mounted = ref(false);
	const active = ref(true);
	const intersecting = ref(true);
	const documentVisible = ref(true);
	let observer: IntersectionObserver | undefined;

	function onVisibilityChange() { documentVisible.value = !window.document.hidden; }

	onMounted(() => {
		mounted.value = true;
		onVisibilityChange();
		window.document.addEventListener('visibilitychange', onVisibilityChange);
		if (typeof IntersectionObserver !== 'undefined' && target.value) {
			observer = new IntersectionObserver(entries => { intersecting.value = entries.at(-1)?.isIntersecting ?? true; });
			observer.observe(target.value);
		}
	});
	onActivated(() => { active.value = true; });
	onDeactivated(() => { active.value = false; });
	onUnmounted(() => {
		mounted.value = false;
		observer?.disconnect();
		window.document.removeEventListener('visibilitychange', onVisibilityChange);
	});

	return computed(() => mounted.value && active.value && intersecting.value && documentVisible.value);
}
