/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 未連携の画面から登録の窓へ渡す、確認済みのコンカレントのアカウント。
// ログインの窓・登録の窓・申請の画面は、写しを作らずに同じ 1 つを持つ。だから、どこか 1 か所で捨てれば全部で使えなくなる。
import type * as Misskey from 'cherrypick-js';
import { PROOF_LIFETIME_MS, effectiveDeadlineMs } from './lifetime.js';
import { CONCRNT_EXPIRY_MARGIN_MS } from '@/utility/registration-application-steps.js';

export type HandedProof = Misskey.entities.ConcrntProof & {
	/** この端末で受け取った時刻（ms）。端末の時計がずれていても、期限を受け取ったときから数えるため */
	receivedAt: number;
};

/** 引換券を捨てる。連携を取り消した・申請に使った・期限が過ぎたときに呼ぶ */
export function discardHandedProof(proof: HandedProof): void {
	proof.proofToken = '';
}

/** 期限（ms）。受け取ったときから数える */
export function handedProofDeadline(proof: HandedProof): number {
	return effectiveDeadlineMs(proof.proofExpiresAt, proof.receivedAt, PROOF_LIFETIME_MS);
}

/** まだ連携に使えるか。捨てたか、期限が過ぎていれば（申請の画面と同じく、数秒のうちに過ぎるときも）使えない */
export function canUseHandedProof(proof: HandedProof): boolean {
	return proof.proofToken !== '' && Date.now() < handedProofDeadline(proof) - CONCRNT_EXPIRY_MARGIN_MS;
}
