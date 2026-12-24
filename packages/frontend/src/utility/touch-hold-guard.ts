/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

let release: (() => void) | null = null;

/**
 * 長押しを受け持つ部品に指を置いている間だけ、近くの本文を選択できないようにする。
 * iOS と Android は、選択できない部品を長押しすると、いちばん近い選択できる文章や画像を選んでしまう。
 * 押している部品だけを user-select: none にしても防げないため、選ばれる側（._selectable）を一時的に外す。
 */
export function holdTouchSelection(): () => void {
	release?.();
	const root = window.document.documentElement;
	const prevent = (ev: Event) => ev.preventDefault();
	root.dataset.touchHold = '';
	window.document.addEventListener('selectstart', prevent, true);
	const stop = () => {
		if (release !== stop) return;
		release = null;
		delete root.dataset.touchHold;
		window.document.removeEventListener('selectstart', prevent, true);
	};
	release = stop;
	return stop;
}
