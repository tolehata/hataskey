/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-19 利用者の指示): 投稿に失敗したときの文言。
// 前は本体の投稿フォームが「サーバーの英語の文＋エラーのID（UUID）」、Hatask の投稿欄が「投稿できませんでした」の1行だけで、
// 何が起きて、どうすればいいかが分からなかった。見出し（何が起きたか）＋本文（どうすればいいか）＋小さくエラーコード、にする。
// 文言の正本は hatagoes-redesign/POST-ERROR-COPY.md（簡潔かつ丁寧に。見れば分かることは書かない）。
// 2026-12-02: 文言は言語ファイル（_hata._postError）に移し、どの言語でも見出し＋本文＋エラーコードを出す。

import { i18n } from '@/i18n.js';

export type HataPostErrorDialog = {
	title: string;
	text: string;
	/** 小さく出すエラーコードの1行（MkDialog の caption。Mfm で描かれるので plain で囲む） */
	caption: string | null;
};

type CopyKey = keyof typeof i18n.ts._hata._postError;
type Copy = readonly [title: CopyKey, text: CopyKey];

/** サーバーのエラーコード → [見出しのキー, 本文のキー]（_hata._postError の下） */
export const HATA_POST_ERROR_COPY: Readonly<Record<string, Copy>> = {
	// 投稿そのもののエラー（notes/create）
	CONTAINS_PROHIBITED_WORDS: ['prohibitedWords', 'changeWords'],
	CONTAINS_TOO_MANY_MENTIONS: ['tooManyMentions', 'fewerMentions'],
	NO_SUCH_REPLY_TARGET: ['noReplyTarget', 'deletedOrHidden'],
	CANNOT_REPLY_TO_AN_INVISIBLE_NOTE: ['cannotReplyInvisible', 'noPermissionToView'],
	CANNOT_REPLY_TO_A_PURE_RENOTE: ['cannotReplyRenote', 'replyToOriginal'],
	CANNOT_REPLY_TO_SPECIFIED_VISIBILITY_NOTE_WITH_EXTENDED_VISIBILITY: ['cannotExtendVisibility', 'useSpecified'],
	NO_SUCH_RENOTE_TARGET: ['noRenoteTarget', 'deletedOrHidden'],
	CANNOT_RENOTE_TO_A_PURE_RENOTE: ['cannotQuoteRenote', 'quoteOriginal'],
	CANNOT_RENOTE_DUE_TO_VISIBILITY: ['cannotQuoteVisibility', 'quotePublicOnly'],
	CANNOT_RENOTE_OUTSIDE_OF_CHANNEL: ['cannotQuoteOutsideChannel', 'quoteInChannel'],
	NO_SUCH_CHANNEL: ['noChannel', 'channelGone'],
	INVALID_CHANNEL_VISIBILITY: ['channelPublicOnly', 'usePublic'],
	YOU_HAVE_BEEN_BLOCKED: ['blocked', 'blockedByUser'],
	NO_SUCH_FILE: ['noFile', 'reattach'],
	CANNOT_CREATE_ALREADY_EXPIRED_POLL: ['pollExpired', 'pollLater'],
	CANNOT_CREATE_ALREADY_EXPIRED_EVENT: ['eventExpired', 'dateLater'],
	CANNOT_SCHEDULE_DELETE_EARLIER_THAN_NOW: ['scheduledDeleteExpired', 'dateLater'],
	// どの操作でも起きるエラー
	RATE_LIMIT_EXCEEDED: ['rateLimit', 'waitAndRetry'],
	ROLE_PERMISSION_DENIED: ['roleDenied', 'roleDeniedText'],
	PERMISSION_DENIED: ['permissionDenied', 'relogin'],
	CREDENTIAL_REQUIRED: ['credentialExpired', 'loginAgain'],
	AUTHENTICATION_FAILED: ['credentialExpired', 'loginAgain'],
	YOUR_ACCOUNT_SUSPENDED: ['suspended', 'suspendedText'],
	YOUR_ACCOUNT_MOVED: ['moved', 'movedText'],
	ACCESS_DENIED: ['accessDenied', 'reportOnFeed'],
	INVALID_PARAM: ['invalidParam', 'checkContent'],
	INTERNAL_ERROR: ['internalError', 'waitAndRetry'],
};

const NETWORK_COPY: Copy = ['network', 'checkNetwork'];
const OTHER_COPY: Copy = ['other', 'reportWithCode'];

/** サーバーの返事が来なかった（回線が切れた・タイムアウト）ときのコード。サーバーのコードとは別に、こちらで付ける */
export const HATA_POST_NETWORK_ERROR_CODE = 'NETWORK_ERROR';
/** 返事は来たが読めなかった（ゲートウェイのエラーの HTML など）ときのコード */
export const HATA_POST_BAD_RESPONSE_CODE = 'BAD_RESPONSE';
/** 何も分からないときのコード */
export const HATA_POST_UNKNOWN_CODE = 'UNKNOWN';

// Mfm の plain に入れるので、英大文字・数字・_ だけにする（それ以外が来たら UNKNOWN）
function safeCode(code: unknown): string | null {
	return typeof code === 'string' && /^[A-Z0-9_]{1,80}$/.test(code) ? code : null;
}

function codeCaption(code: string): string {
	return i18n.tsx._hata._postError.errorCode({ code });
}

function readCode(err: unknown): string | null {
	if (err == null || typeof err !== 'object') return null;
	return safeCode((err as { code?: unknown }).code);
}

/** 投稿の失敗（misskeyApi が投げたもの）を、ダイアログの見出し・本文・エラーコードにする */
export function hataPostErrorDialog(err: unknown): HataPostErrorDialog {
	const serverCode = readCode(err);
	// fetch が失敗した（回線が切れた・タイムアウト）＝ TypeError。返事が JSON でなかった＝ SyntaxError
	const name = err != null && typeof err === 'object' ? (err as { name?: unknown }).name : undefined;
	const code = serverCode
		?? (name === 'TypeError' ? HATA_POST_NETWORK_ERROR_CODE : name === 'SyntaxError' ? HATA_POST_BAD_RESPONSE_CODE : HATA_POST_UNKNOWN_CODE);

	const copy = serverCode != null
		? HATA_POST_ERROR_COPY[serverCode] ?? OTHER_COPY
		: code === HATA_POST_NETWORK_ERROR_CODE ? NETWORK_COPY
		: code === HATA_POST_BAD_RESPONSE_CODE ? HATA_POST_ERROR_COPY.INTERNAL_ERROR
		: OTHER_COPY;
	const texts = i18n.ts._hata._postError;
	return { title: texts[copy[0]], text: texts[copy[1]], caption: codeCaption(code) };
}
