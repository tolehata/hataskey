/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { nextTick, onScopeDispose } from 'vue';
import type { Ref } from 'vue';
import { settingPlaces } from '@/settings/catalog.js';

const MARK_MS = 1700;

/** 項目の中で、フォーカスを受ける操作。選択肢は選ばれている物だけ。ワードの一覧のように、先頭でない物が主な操作なら data-set-main */
function controlOf(item: HTMLElement | null, except: string): HTMLElement | null {
	return item?.querySelector<HTMLElement>('[data-set-main]') ?? item?.querySelector<HTMLElement>(`:is(button, input, textarea):not(${except})`) ?? null;
}

/**
 * 本文の中の項目を示す・フォーカスを戻す。scroller は、スクロールする本文。
 * prepare は、項目を示す前に呼ぶ。「設定する UI」を切り替えないと出ない項目を出す所
 */
export function useHubFocus(scroller: Ref<HTMLElement | null>, prepare?: (key: string) => void) {
	let marked: { item: HTMLElement; timer: number } | null = null;

	function find(key: string | undefined): HTMLElement | null {
		return key == null ? null : scroller.value?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(key)}"]`) ?? null;
	}

	function unmark(): void {
		if (marked == null) return;
		window.clearTimeout(marked.timer);
		delete marked.item.dataset.hubMark;
		marked = null;
	}

	/** 1 回だけ枠で示す（index.vue の data-hub-mark） */
	function mark(item: HTMLElement): void {
		unmark();
		// 同じ項目を続けて示すときに、動きを初めからにする
		void item.offsetWidth;
		item.dataset.hubMark = '';
		marked = { item, timer: window.setTimeout(unmark, MARK_MS) };
	}

	/** 上に残る見出しと下に重なる知らせに隠れない範囲（settings-hub.scss の clear）の中央へ、box を出す */
	function scrollToCenter(main: HTMLElement, box: HTMLElement, control: HTMLElement, onlyIfHidden: boolean): void {
		const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(control);
		const shown = main.getBoundingClientRect();
		const top = shown.top + (Number.parseFloat(scrollMarginTop) || 0);
		const bottom = shown.bottom - (Number.parseFloat(scrollMarginBottom) || 0);
		const rect = box.getBoundingClientRect();
		if (onlyIfHidden && rect.top >= top && rect.bottom <= bottom) return;
		// 範囲より高い物は、頭から見せる
		main.scrollTo({ top: main.scrollTop + Math.min(rect.top - top, (rect.top + rect.bottom - top - bottom) / 2) });
	}

	function focus(control: HTMLElement): boolean {
		control.focus({ preventScroll: true });
		return window.document.activeElement === control;
	}

	/** 項目を中央に出し、フォーカスを移して、枠で示す。今のページに無ければ false */
	async function focusSetting(key: string): Promise<boolean> {
		prepare?.(key);
		await nextTick();
		const main = scroller.value;
		if (main == null) return false;
		let item = find(key);
		// 閉じている中（SetReveal の inert）の項目は触れないので、開くための親の項目を示す
		for (let parent = settingPlaces.get(key)?.parent; parent != null && item?.parentElement?.closest('[inert]') != null; parent = settingPlaces.get(parent)?.parent) item = find(parent);
		const control = controlOf(item, '[tabindex="-1"], :disabled');
		if (item == null) return false;
		if (control == null) {
			// 今は変えられない項目（読み込み中など）も、どこにあるかは示す
			scrollToCenter(main, item, item, false);
			mark(item);
			return false;
		}
		scrollToCenter(main, item, control, false);
		mark(item);
		return focus(control);
	}

	/** 変えた項目へフォーカスだけを戻す。無いか触れなければ false。見えていれば、本文は動かさない */
	async function returnToSetting(key: string): Promise<boolean> {
		// 選択肢は、値が戻ってから、選ばれている物だけがフォーカスを受ける
		await nextTick();
		const main = scroller.value;
		const control = controlOf(find(key), '[tabindex="-1"]');
		if (main == null || control == null || !focus(control)) return false;
		scrollToCenter(main, control, control, true);
		return true;
	}

	onScopeDispose(unmark);

	return { focusSetting, returnToSetting };
}
