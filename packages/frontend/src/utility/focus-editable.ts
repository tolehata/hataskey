/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey fork(2026-11-29 利用者の報告): 入力欄へ自動でフォーカスするとき用。
// iPhone の Safari は focus({ preventScroll: true }) だと、入力欄をキーボードの上へ出す動きまで止めてしまい、
// 開いたキーボードが入力欄と UI に覆いかぶさる（キーボードを閉じて指で選び直すと直る＝指で選ぶと preventScroll が無いため）。
// ソフトウェアキーボードの端末（iPhone・iPad・Android。2026-11-29 利用者の指示で Android も）では preventScroll を付けず、
// PC ではこれまでどおり付けて、画面が勝手に動かないようにする。

import { usesSoftKeyboard } from './soft-keyboard-device.js';
import type { SoftKeyboardDevice } from './soft-keyboard-device.js';

/** 入力欄へ自動でフォーカスするときの FocusOptions（部品の focus(options) に渡す用） */
export function editableFocusOptions(device: SoftKeyboardDevice = navigator): FocusOptions {
	return { preventScroll: !usesSoftKeyboard(device) };
}

export function focusEditable(el: HTMLElement | null | undefined, device: SoftKeyboardDevice = navigator): void {
	el?.focus(editableFocusOptions(device));
}

/** 入力欄なら focusEditable、ボタンなどはこれまでどおり preventScroll 付きでフォーカスする */
export function focusEditableOrQuiet(el: HTMLElement | null | undefined, device: SoftKeyboardDevice = navigator): void {
	if (el == null) return;
	if (el.matches('input, textarea, [contenteditable]:not([contenteditable="false"])')) focusEditable(el, device);
	else el.focus({ preventScroll: true });
}
