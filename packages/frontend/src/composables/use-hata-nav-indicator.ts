/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ナビバーで選んだボタンの下に敷く印（ピル・丸）を 1 つにし、ボタンを替えたら前のボタンから滑らせる。
// 印は、ボタンの並ぶ入れ物（position の付いた親）の中に置き、ボタンには data-<attribute>="<鍵>" を付ける。

import { onUnmounted, watch } from 'vue';
import type { Ref, WatchSource } from 'vue';
import { createHataTopTabIndicator } from '@/utility/hata-top-tab-motion.js';

export function useHataNavIndicator(options: {
	indicator: Ref<HTMLElement | null>;
	/** 選ばれて見えるボタンの鍵。null ならどれも選ばれていない */
	active: () => string | null;
	/** ボタンに付ける data- の名前（camelCase。'topTab' なら data-top-tab） */
	attribute: string;
	motion: () => boolean;
	/** ボタンの並びが変わるもの（設定で並べ替える一覧など） */
	sources?: WatchSource[];
}) {
	const controller = createHataTopTabIndicator({ indicator: () => options.indicator.value, motion: options.motion });
	let resize: ResizeObserver | null = null;
	let observed: HTMLElement | null = null;

	function find(key: string | null): HTMLElement | null {
		if (key == null) return null;
		const buttons = options.indicator.value?.parentElement?.querySelectorAll<HTMLElement>('*') ?? [];
		return Array.from(buttons).find(element => element.dataset[options.attribute] === key) ?? null;
	}

	function sync() {
		const target = find(options.active());
		if (observed !== target) {
			if (observed) resize?.unobserve(observed);
			if (target) resize?.observe(target);
			observed = target;
		}
		controller.moveTo(target);
	}

	watch(options.indicator, (element, _old, onCleanup) => {
		const container = element?.parentElement;
		if (!container) return;
		observed = null;
		// 字の読み込み・幅の変化・ナビバーが出てきたときに合わせ直す
		resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => controller.sync()) : null;
		resize?.observe(container);
		sync();
		onCleanup(() => {
			resize?.disconnect();
			resize = null;
			observed = null;
			controller.dispose();
		});
	}, { flush: 'post' });
	watch([options.active, ...(options.sources ?? [])], sync, { flush: 'post' });
	onUnmounted(() => { resize?.disconnect(); controller.dispose(); clearPull(); });

	let pulled: HTMLElement | null = null;

	function clearPull() {
		pulled?.removeAttribute('data-nav-pull');
		pulled?.style.removeProperty('--hata-nav-pull');
		pulled = null;
	}

	return {
		sync,
		/**
		 * スワイプの間、印を key のボタンへ progress（0〜1）のぶんだけ寄せる。
		 * 寄せる先のボタンには data-nav-pull と --hata-nav-pull（0〜1）を付ける（色を選んだ色へ近づけるのに使う）
		 */
		drag: (key: string | null, progress: number) => {
			const toward = options.motion() ? find(key) : null;
			if (pulled !== toward) clearPull();
			if (toward && toward !== observed) {
				pulled = toward;
				toward.dataset.navPull = 'true';
				toward.style.setProperty('--hata-nav-pull', String(Math.min(1, Math.max(0, progress))));
			}
			controller.drag(toward, progress);
		},
		/** 指を離した */
		release: () => { clearPull(); controller.release(); },
	};
}
