/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';

/**
 * プッシュ通知（Service Worker）と共用の、通知の文を作る関数へ渡す訳。
 * i18n をそのまま渡すと、ビルドで訳を埋められず、起動のたびに全部の訳を読み込むことになる。使う訳だけを渡す。
 */
export const notificationCopyI18n = {
	get ts() {
		return {
			_hata: { _concrnt: { _signin: {
				movedNoticeTitle: i18n.ts._hata._concrnt._signin.movedNoticeTitle,
				movedNoticeBody: i18n.ts._hata._concrnt._signin.movedNoticeBody,
			} } },
			_autoRenote: { _reasons: i18n.ts._autoRenote._reasons },
		};
	},
	get tsx() {
		return { _autoRenote: {
			stoppedCount: i18n.tsx._autoRenote.stoppedCount,
			notificationAdminReason: i18n.tsx._autoRenote.notificationAdminReason,
		} };
	},
};
