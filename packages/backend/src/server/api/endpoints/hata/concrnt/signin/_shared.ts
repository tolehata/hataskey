/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレントでのログインの連携（設定）の API で共通に使う、エラー・本人の確かめ・例外の扱い。
 */

import type { UserAuthService } from '@/core/UserAuthService.js';
import type { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { HataConcrntSigninError } from '@/core/HataConcrntSigninService.js';
import { describeErrorSafely } from '@/core/hata-concrnt-signin/safe-error.js';
import { verifyTotp } from '@/core/hata-concrnt-signin/second-factor.js';
import { verifyUserPassword } from '@/misc/verify-user-password.js';
import type { MiLocalUser } from '@/models/User.js';
import type { UserProfilesRepository } from '@/models/_.js';
import { ApiError } from '@/server/api/error.js';

export const concrntSigninErrors = {
	unavailable: { message: 'Concrnt sign-in is unavailable.', code: 'CONCRNT_SIGNIN_UNAVAILABLE', id: 'b15a57c7-50dd-474d-a475-1e964d32878b', httpStatusCode: 403 },
	requestExpired: { message: 'Concrnt request is invalid or expired.', code: 'CONCRNT_REQUEST_EXPIRED', id: '844e17d8-d336-4e51-b4c8-261573aec72c', httpStatusCode: 400 },
	proofExpired: { message: 'Concrnt proof is invalid or expired.', code: 'CONCRNT_PROOF_EXPIRED', id: 'eb3ea5f0-0356-4771-824d-01361da2e05b', httpStatusCode: 400 },
	alreadyHasLink: { message: 'Your account already has a linked Concrnt account.', code: 'CONCRNT_ACCOUNT_ALREADY_HAS_LINK', id: 'da307ac4-854f-4cbc-b9ff-e15eaca83851', httpStatusCode: 400 },
	moveForbidden: { message: 'This Concrnt account cannot be moved.', code: 'CONCRNT_MOVE_FORBIDDEN', id: '1b6efe8c-77a5-4360-a45d-50cf667e695e', httpStatusCode: 403 },
	// ここから下の id は、今のログインと同じもの
	incorrectPassword: { message: 'Incorrect password.', code: 'INCORRECT_PASSWORD', id: '932c904e-9460-45b7-9ce6-7ed33be7eb2c', httpStatusCode: 403 },
	incorrectTotp: { message: 'Incorrect TOTP.', code: 'INCORRECT_TOTP', id: 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f', httpStatusCode: 403 },
} as const;

/** ApiCallService が secure の API を断るときと同じもの */
const accessDenied = { message: 'Access denied.', code: 'ACCESS_DENIED', id: '56f35758-7dd5-468b-8439-5d6fb8ec9b8e' };

/** 書く API の回数の制限 */
export const concrntSigninWriteLimit = { duration: 3600000, max: 30 } as const;

/**
 * 想定外の例外を、値を含まない例外に置き換える。ApiCallService は例外の文と stack を、ログ・telemetry・応答に出す。
 * 元の例外の文・parameters・cause には、ID・表示名・引換券が入りうる。種類・符号・呼び出しの場所だけを残す
 */
function toSafeError(error: unknown): Error {
	const info = describeErrorSafely(error);
	const safe = new Error(['Concrnt sign-in settings failed', info['error.code'], info['error.reason']].filter(v => v != null).join(': '));
	safe.name = info['error.type'];
	safe.stack = `${safe.name}: ${safe.message}\n${info['error.stack'] ?? ''}`;
	return safe;
}

function toApiError(error: unknown): Error {
	if (error instanceof ApiError) return error;
	if (error instanceof HataConcrntSigninError && Object.hasOwn(concrntSigninErrors, error.reason)) {
		return new ApiError(concrntSigninErrors[error.reason as keyof typeof concrntSigninErrors]);
	}
	return toSafeError(error);
}

/** 7 つの API の中身は、どれもこの中で動かす。外へ出る例外は、ApiError か、値を含まない例外だけ */
export async function runConcrntSigninApi<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (error) {
		throw toApiError(error);
	}
}

/**
 * 新しい連携を作る・変える API の入口で、何よりも先に見る。解除と表示は、許可が切でも動かすので呼ばない。
 * ApiCallService は凍結中の人を断るが、削除を受け付けた人は実際に消えるまで通すので、ここで断る
 */
export function assertCanLink(service: HataConcrntSigninService, me: MiLocalUser): void {
	if (me.isDeleted) throw new ApiError(accessDenied);
	if (!service.isEnabled()) throw new ApiError(concrntSigninErrors.unavailable);
}

/**
 * パスワードと、二要素認証があれば確認コード（バックアップコードも可）で、本人かを確かめる。
 * 連携の状態を見るより先に呼ぶ。パスワードが違えば、確認コードは見ない（使わせない）
 */
export async function assertOwner(
	userProfilesRepository: UserProfilesRepository,
	userAuthService: UserAuthService,
	userId: MiLocalUser['id'],
	input: { password: string; token?: string | null },
): Promise<void> {
	const profile = await userProfilesRepository.findOneByOrFail({ userId });
	const { ok, rehash } = await verifyUserPassword(profile, input.password);
	if (!ok) throw new ApiError(concrntSigninErrors.incorrectPassword);
	// 確かめている間に変えられたパスワードを、古いパスワードで上書きしない
	if (rehash != null) await userProfilesRepository.update({ userId, password: profile.password! }, { password: rehash });

	if (!profile.twoFactorEnabled) return;
	// 照合の途中の Redis・DB の失敗は、コード違いにせず、想定外の例外として外へ出す
	if (input.token == null || !await verifyTotp(userAuthService, profile, input.token)) throw new ApiError(concrntSigninErrors.incorrectTotp);
}
