/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホーム（スマホ）の「引っ張って更新」。数値はキャンバス（Mobile）に合わせる：
// 指の移動の半分だけ下がり、最大110px。64px 以上で離すと更新し、更新中は 56px で止めて待つ。

import { onBeforeUnmount, ref, watch } from 'vue';
import type { Ref } from 'vue';
import { getScrollContainer } from '@@/js/scroll.js';

export const HATA_PULL_MAX = 110;
export const HATA_PULL_FIRE = 64;
export const HATA_PULL_HOLD = 56;

/** 指の移動量から、見た目の引き下げ量を出す。 */
export function hataPullDistance(delta: number): number {
	return delta <= 0 ? 0 : Math.min(HATA_PULL_MAX, Math.round(delta * 0.5));
}

export function useHataPullRefresh(target: Ref<HTMLElement | null>, options: { enabled: () => boolean; refresh: () => Promise<unknown> }) {
	const pull = ref(0);
	const dragging = ref(false);
	const refreshing = ref(false);
	let startX = 0;
	let startY: number | null = null;
	let decided = false;

	function atTop(el: HTMLElement): boolean {
		const scroller = getScrollContainer(el.parentElement);
		return (scroller?.scrollTop ?? 0) <= 0;
	}

	function onStart(event: TouchEvent): void {
		const el = target.value;
		if (!el || refreshing.value || !options.enabled() || event.touches.length !== 1 || !atTop(el)) return;
		startX = event.touches[0].clientX;
		startY = event.touches[0].clientY;
		decided = false;
	}

	function onMove(event: TouchEvent): void {
		if (startY == null) return;
		const dx = event.touches[0].clientX - startX;
		const dy = event.touches[0].clientY - startY;
		// 横に動かし始めたもの（カルーセルなど）は引っ張りとして扱わない。
		if (!decided && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { startY = null; return; }
		if (Math.abs(dy) > 8) decided = true;
		pull.value = hataPullDistance(dy);
		dragging.value = pull.value > 0;
	}

	async function onEnd(): Promise<void> {
		if (startY == null) return;
		startY = null;
		dragging.value = false;
		if (pull.value < HATA_PULL_FIRE) { pull.value = 0; return; }
		refreshing.value = true;
		pull.value = HATA_PULL_HOLD;
		try { await options.refresh(); } catch { /* 失敗は各カードが知らせる */ } finally {
			refreshing.value = false;
			pull.value = 0;
		}
	}

	function onCancel(): void { startY = null; dragging.value = false; if (!refreshing.value) pull.value = 0; }

	watch(target, (el, previous) => {
		previous?.removeEventListener('touchstart', onStart);
		previous?.removeEventListener('touchmove', onMove);
		previous?.removeEventListener('touchend', onEnd);
		previous?.removeEventListener('touchcancel', onCancel);
		el?.addEventListener('touchstart', onStart, { passive: true });
		el?.addEventListener('touchmove', onMove, { passive: true });
		el?.addEventListener('touchend', onEnd);
		el?.addEventListener('touchcancel', onCancel);
	}, { immediate: true, flush: 'post' });

	onBeforeUnmount(() => {
		const el = target.value;
		el?.removeEventListener('touchstart', onStart);
		el?.removeEventListener('touchmove', onMove);
		el?.removeEventListener('touchend', onEnd);
		el?.removeEventListener('touchcancel', onCancel);
	});

	return { pull, dragging, refreshing };
}
