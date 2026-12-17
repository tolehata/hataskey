/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 二要素認証の照合。「コードが違う・パスキーを確かめられない」だけを false にする。
// Redis・DB の失敗など、ほかの例外はそのまま投げる。呼び出し側は、合ったとも違ったとも扱わず、内部の失敗として記録して答える。

import type { UserAuthService } from '@/core/UserAuthService.js';
import type { WebAuthnService } from '@/core/WebAuthnService.js';
import { IdentifiableError } from '@/misc/identifiable-error.js';
import type { MiUser } from '@/models/User.js';
import type { MiUserProfile } from '@/models/UserProfile.js';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';

/** UserAuthService が、違うコードと使用済みのコードで投げる文（ほかに見分ける印が無い） */
const WRONG_CODE_MESSAGE = 'authentication failed';

/** WebAuthnService.verifyAuthentication が、確かめられないときに投げる id */
const PASSKEY_FAILURE_IDS = [
	'2d16e51c-007b-4edd-afd2-f7dd02c947f6', // チャレンジが無い（期限切れ・使用済み）
	'36b96a7d-b547-412d-aeed-2d611cdc8cdc', // 知らない鍵
	'b18c89a7-5b5e-4cec-bb5b-0419f332d430', // 検証の失敗
];

/** 確認コードかバックアップコードが合うか */
export async function verifyTotp(userAuthService: UserAuthService, profile: MiUserProfile, token: string): Promise<boolean> {
	try {
		await userAuthService.twoFactorAuthenticate(profile, token);
		return true;
	} catch (e) {
		if (e instanceof Error && e.message === WRONG_CODE_MESSAGE) return false;
		throw e;
	}
}

/** パスキーで本人を確かめられるか */
export async function verifyPasskey(webAuthnService: WebAuthnService, userId: MiUser['id'], credential: AuthenticationResponseJSON): Promise<boolean> {
	try {
		return await webAuthnService.verifyAuthentication(userId, credential);
	} catch (e) {
		if (e instanceof IdentifiableError && PASSKEY_FAILURE_IDS.includes(e.id)) return false;
		throw e;
	}
}
