/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingNotice } from '@/settings/change.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const waiting: SettingNotice[] = [];
let alerting = false;

/** 画面を離れたあとの失敗を、ダイアログで知らせる。まとめて送った物は一緒に失敗するので、1 枚にまとめる */
export async function alertFailure(notice: SettingNotice): Promise<void> {
	waiting.push(notice);
	if (alerting) return;
	alerting = true;
	const failed = i18n.ts._hata._settingsHub._toast.failed;
	try {
		while (waiting.length > 0) {
			// 同じ通信で失敗した残りの項目が、続けて届く
			await new Promise(resolve => window.setTimeout(resolve, 0));
			const notices = waiting.splice(0);
			await os.alert(notices.length === 1
				? { type: 'error', title: notices[0].message ?? failed, text: notices[0].label }
				: { type: 'error', title: failed, text: notices.map(({ label, message }) => message == null ? label : `${label}: ${message}`).join('\n') });
		}
	} finally {
		alerting = false;
	}
}
