/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 未連携の画面で「アカウントを持っている」を選んだときに、確認済みの ID を設定の「ログイン」タブへ運ぶ。
// タブごとの sessionStorage に置き、ログインした本人（bindPendingLink）だけが読める。値はログにも出さない。
import { canUseHandedProof } from './handed-proof.js';
import type { HandedProof } from './handed-proof.js';

type Stored = { proof: HandedProof; userId: string | null };

const KEY = 'hata:concrnt-signin:pending-link';

function read(): Stored | null {
	const value = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null;
	const proof = value?.proof;
	if (typeof proof?.proofToken !== 'string' || typeof proof.ccid !== 'string' || typeof proof.proofExpiresAt !== 'number' || typeof proof.receivedAt !== 'number') return null;
	return { proof, userId: typeof value?.userId === 'string' ? value.userId : null };
}

/** 置けなければ false（設定のタブで、もう一度「連携する」から行う）。 */
export function savePendingLink(proof: HandedProof): boolean {
	try {
		const { proofToken, proofExpiresAt, ccid, name, domain, receivedAt } = proof;
		sessionStorage.setItem(KEY, JSON.stringify({ proof: { proofToken, proofExpiresAt, ccid, name, domain, receivedAt }, userId: null } satisfies Stored));
		return true;
	} catch {
		// 前の ID が残っていると、ログインした人にそちらを結び付けてしまう
		clearPendingLink();
		return false;
	}
}

/** ログインした人を持ち主にする。ほかのアカウントに切り替えたときに、連携の確認を出さないため。 */
export function bindPendingLink(userId: string): void {
	try {
		const stored = read();
		if (stored != null) sessionStorage.setItem(KEY, JSON.stringify({ ...stored, userId } satisfies Stored));
	} catch {
		// 使えないときは何もしない
	}
}

/** 期限は、未連携の画面と同じく受け取ったときから数える。過ぎていれば消して、本人にだけ expired を返す */
export function readPendingLink(userId: string): HandedProof | 'expired' | null {
	try {
		const stored = read();
		if (stored == null || !canUseHandedProof(stored.proof)) {
			clearPendingLink();
			return stored?.userId === userId ? 'expired' : null;
		}
		return stored.userId === userId ? stored.proof : null;
	} catch {
		clearPendingLink();
		return null;
	}
}

export function clearPendingLink(): void {
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		// 使えないときは何もしない
	}
}
