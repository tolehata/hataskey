/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインの、画面の幅で決まる並べ方。
// デッキ UI の窓（キャンバス HataFeedDeck。はじめは 760px の正方形）は2列のホームと、一覧⇔詳細の入れ替え。
// 窓は広げられるので、窓かどうかではなく画面の幅で決める（広げれば PC の並びになる）。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';

/** ホームの並べ方。wide＝PC（3列）／compact＝デッキの窓（2列）／single＝さらに狭い窓（1列） */
export type HataFeedHomeArrangement = 'wide' | 'compact' | 'single';

/** これより狭いと、PC の3列では「やれること」のタイルの名前が入りきらない */
export const HATAFEED_HOME_WIDE = 1200;
/** これより狭いと、286px の左の列と右の列を並べられない */
export const HATAFEED_HOME_COMPACT = 600;
/** これより狭いと、イシューの一覧と 468px の詳細を並べられない */
export const HATAFEED_ISSUES_WIDE = 960;
/** これより狭いと、イシューの管理の3列（350px ｜ 本文 ｜ 390px）の本文が細くなりすぎる */
export const HATAFEED_ADMIN_WIDE = 1180;

/** これより狭いと、絵文字の3列（自分の申請 300px ｜ 一覧 ｜ 440px、審査 310px ｜ 見え方 ｜ 380px）を並べられない */
export const HATAFEED_EMOJI_WIDE = 1120;

/** 幅が分からないあいだ（0）は PC の並び。 */
export function hataFeedHomeArrangement(width: number): HataFeedHomeArrangement {
	if (width <= 0 || width >= HATAFEED_HOME_WIDE) return 'wide';
	return width >= HATAFEED_HOME_COMPACT ? 'compact' : 'single';
}

export function hataFeedIssuesCompact(width: number): boolean {
	return width > 0 && width < HATAFEED_ISSUES_WIDE;
}

export function hataFeedAdminCompact(width: number): boolean {
	return width > 0 && width < HATAFEED_ADMIN_WIDE;
}

export function hataFeedEmojiCompact(width: number): boolean {
	return width > 0 && width < HATAFEED_EMOJI_WIDE;
}

/** 要素の幅。隠れているあいだ（幅 0）は、最後に見えていたときの幅のまま。 */
export function useHataFeedWidth(element: Readonly<Ref<HTMLElement | null>>): Readonly<Ref<number>> {
	const width = ref(0);
	let observer: ResizeObserver | undefined;

	function measure(): void {
		const next = element.value?.clientWidth ?? 0;
		if (next > 0) width.value = next;
	}

	onMounted(() => {
		measure();
		if (typeof ResizeObserver !== 'function') return;
		observer = new ResizeObserver(measure);
		if (element.value) observer.observe(element.value);
	});

	watch(element, (next, previous) => {
		if (previous) observer?.unobserve(previous);
		if (next) { observer?.observe(next); measure(); }
	}, { flush: 'post' });

	onBeforeUnmount(() => observer?.disconnect());
	return width;
}
