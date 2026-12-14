/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getCurrentInstance, onBeforeUnmount, readonly, ref, watch } from 'vue';
import type { Ref } from 'vue';
import { hataNavbarDockPath } from '@/utility/hata-navbar-dock-shape.js';

/**
 * ナビの部屋の大きさを見張り、えぐった形のパスを返す。
 * enabled が false の間と、形を作れない大きさの間は '' を返す。
 */
export function useHataNavbarDockShape(target: Readonly<Ref<HTMLElement | null>>, enabled: Readonly<Ref<boolean>>): Readonly<Ref<string>> {
	const path = ref('');
	let observer: ResizeObserver | null = null;

	const stop = () => {
		observer?.disconnect();
		observer = null;
	};

	watch([target, enabled], ([element, on]) => {
		stop();
		if (element == null || !on) {
			path.value = '';
			return;
		}
		const measure = () => { path.value = hataNavbarDockPath(element.offsetWidth, element.offsetHeight); };
		measure();
		if (typeof ResizeObserver === 'undefined') return;
		observer = new ResizeObserver(measure);
		observer.observe(element);
	}, { immediate: true, flush: 'post' });

	if (getCurrentInstance() != null) onBeforeUnmount(stop);

	return readonly(path);
}
