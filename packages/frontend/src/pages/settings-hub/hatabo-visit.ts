/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Line } from '@/hatabo/conversation.js';

// 設定画面から送った HATabo の会話。設定の欄にはこれだけを出し、前からある履歴は HATabo のページで見る。
// 送った直後は端末の鍵、読み直した履歴ではサーバーの id で並ぶので、行そのものを持って両方で照らす
const sent: Line[] = [];

export function rememberSent(line: Line | undefined): void {
	if (line != null && !sent.includes(line)) sent.push(line);
}

export function sentHere(line: Line): boolean {
	return sent.some(own => own === line || own.key === line.key || (own.id != null && own.id === line.id));
}

/** 試しのために、送った会話を忘れる */
export function forgetSent(): void {
	sent.length = 0;
}
