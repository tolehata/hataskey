/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** I18n のうち、ここで使う訳だけ */
type SigninCopy = { ts: { _hata: { _concrnt: { _signin: { movedNoticeTitle: string; movedNoticeBody: string } } } } };

/** backend の HataConcrntSigninNotificationService が付けるリンク */
const LINK = '/settings/external-account?tab=login';

/**
 * 「コンカレントでのログインの連携が解除されました」の通知なら、読む人の表示の言語の見出しと本文。ほかの通知は null。
 * サーバーは、プロフィールの言語で書いた字を app の通知として送る。表示の言語とは違うことがあるので、画面とプッシュ通知で出し直す
 */
export function concrntMovedNotificationCopy(notification: { type: string; link?: string | null; icon?: string | null }, i18n: SigninCopy): { header: string; body: string } | null {
	if (notification.type !== 'app' || notification.link !== LINK || notification.icon != null) return null;
	const { movedNoticeTitle: header, movedNoticeBody: body } = i18n.ts._hata._concrnt._signin;
	return { header, body };
}
