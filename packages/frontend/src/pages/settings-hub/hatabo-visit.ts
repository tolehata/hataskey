/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Line } from '@/hatabo/conversation.js';

// 設定画面から送った HATabo の会話。設定の欄にはこれだけを出し、前からある履歴は HATabo のページで見る。
// 送った直後は端末の鍵、読み直した履歴ではサーバーの id で並ぶので、鍵と id を控えて両方で照らす。
// 行そのものは持たず、新しい物から LIMIT 件だけを残す（ページを開いたまま話し続けても増え続けない）
const LIMIT = 50;
const sent: { key: string; id?: string }[] = [];

export function rememberSent(line: Line | undefined): void {
	if (line == null) return;
	const own = sent.find(entry => entry.key === line.key);
	if (own != null) {
		own.id ??= line.id;
		return;
	}
	sent.push({ key: line.key, id: line.id });
	if (sent.length > LIMIT) sent.splice(0, sent.length - LIMIT);
}

export function sentHere(line: Line): boolean {
	const own = sent.find(entry => entry.key === line.key || (entry.id != null && entry.id === line.id));
	if (own == null) return false;
	// サーバーの id は、送ったあとに行に付く。出すたびに照らすので、付いたら控える
	own.id ??= line.id;
	return true;
}

/** 試しのために、送った会話を忘れる */
export function forgetSent(): void {
	sent.length = 0;
}
