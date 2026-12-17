/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

/** 訳のある誤り。os.apiWithDialog にもあるものは、同じ文にする */
function translated(code: string): { title: string; text: string } | undefined {
	switch (code) {
		case 'INTERNAL_ERROR': return { title: i18n.ts.internalServerError, text: i18n.ts.internalServerErrorDescription };
		case 'RATE_LIMIT_EXCEEDED': return { title: i18n.ts.cannotPerformTemporary, text: i18n.ts.cannotPerformTemporaryDescription };
		case 'INVALID_PARAM': return { title: i18n.ts.invalidParamError, text: i18n.ts.invalidParamErrorDescription };
		case 'ROLE_PERMISSION_DENIED': return { title: i18n.ts.permissionDeniedError, text: i18n.ts.permissionDeniedErrorDescription };
		case 'INCORRECT_PASSWORD': return { title: i18n.ts.somethingHappened, text: i18n.ts.incorrectPassword };
		case 'INCORRECT_TOTP': return { title: i18n.ts.somethingHappened, text: i18n.ts.incorrectTotp };
	}
	return undefined;
}

/** API の失敗を知らせる。サーバーが返した理由だけを見せる（通信の誤りや、ブラウザーの例外の文は見せない） */
export function alertApiError(err: unknown): void {
	const { code, message, id } = (err ?? {}) as { code?: string; message?: string; id?: string };
	const known = code == null ? undefined : translated(code);
	const lines = known != null ? [known.text] : code != null ? [message, id] : [];
	void os.alert({
		type: 'error',
		title: known?.title ?? i18n.ts.somethingHappened,
		text: lines.filter(Boolean).join('\n') || undefined,
	});
}
