/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onScopeDispose, ref, watch } from 'vue';
import type { Ref } from 'vue';

const REST_AFTER_MS = 15_000;
const WAKE_EVENTS = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const;
const WAKE_OPTIONS = { capture: true, passive: true } as const;

/**
 * 景色の動きは毎フレームの描き直しになるので、操作が無いまましばらくたったら休ませる（true）。操作があれば false に戻す。
 * @param moving 動きを出しているか（見えていて、動きを許しているとき）。false の間は、時間も操作も見ない
 */
export function useMotionRest(moving: Readonly<Ref<boolean>>): Readonly<Ref<boolean>> {
	const resting = ref(false);
	let restTimer: number | undefined;
	let lastInputAt = 0;

	function checkRest() {
		const left = lastInputAt + REST_AFTER_MS - performance.now();
		resting.value = left <= 0;
		restTimer = left > 0 ? window.setTimeout(checkRest, left) : undefined;
	}

	function wake() {
		lastInputAt = performance.now();
		if (restTimer === undefined) checkRest();
	}

	function stop() {
		window.clearTimeout(restTimer);
		restTimer = undefined;
		for (const type of WAKE_EVENTS) window.removeEventListener(type, wake, WAKE_OPTIONS);
	}

	watch(moving, value => {
		stop();
		if (!value) return;
		wake();
		for (const type of WAKE_EVENTS) window.addEventListener(type, wake, WAKE_OPTIONS);
	}, { immediate: true });
	onScopeDispose(stop);

	return resting;
}
