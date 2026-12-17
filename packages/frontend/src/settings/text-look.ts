/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';

// 文字の大きさ・太字・システムフォントは、起動のときに backend の boot.js が端末の値を読み、html の class にする。
// 以前は再読み込みするまで変わらなかったので、同じ class をその場で付け替える

/** 起動のときに読まれるのは prefer の値ではなく、この写し */
export function saveFontSize(size: number): void {
	miLocalStorage.setItem('fontSize', String(size));
}

/** 端末の値を html に付ける。付ける条件は boot.js と同じで、空でない字があればオン */
export function applyTextLook(): void {
	const { classList } = window.document.documentElement;
	classList.remove(...[...classList].filter(name => /^f-/.test(name)));
	const fontSize = miLocalStorage.getItem('fontSize');
	if (fontSize) classList.add(`f-${fontSize}`);
	for (const key of ['useBoldFont', 'useSystemFont'] as const) classList.toggle(key, !!miLocalStorage.getItem(key));
}
