/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

/** API の失敗を知らせる。サーバーが返した理由だけを見せる（通信の誤りや、ブラウザーの例外の文は見せない） */
export function alertApiError(err: unknown): void {
	const { code, message, id } = (err ?? {}) as { code?: string; message?: string; id?: string };
	void os.alert({
		type: 'error',
		title: i18n.ts.somethingHappened,
		text: code == null ? undefined : [message, id].filter(Boolean).join('\n'),
	});
}
