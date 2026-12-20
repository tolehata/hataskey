/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { staged } from './staged.js';
import { i18n } from '@/i18n.js';

/** その場の保存ができなかった理由。分からなければ undefined */
export function savingFailure(err: unknown): string | undefined {
	switch ((err as { code?: string } | null)?.code) {
		case 'TOO_MANY_MUTED_WORDS': return i18n.ts.youCannotCreateAnymore;
		case 'INVALID_REGEXP': return i18n.ts.regexpError;
		case 'UI_C_CONFLICT': return i18n.ts._hata._uiC.conflict;
		case 'RATE_LIMIT_EXCEEDED': return i18n.ts.cannotPerformTemporaryDescription;
	}
	return undefined;
}

/** 反映できなかった理由。分からなければ undefined。まとめて送って全部が断られるので、どの項目のせいかも示す */
export function stagedFailure(err: unknown): string | undefined {
	const { code } = (err ?? {}) as { code?: string };
	const { _items: { avatar, banner }, _errors: errors } = i18n.ts._hata._settingsHub._account;
	const notImage = i18n.ts._hata._hatady._imageAttachments.imageOnlyError;
	switch (code) {
		case 'YOUR_NAME_CONTAINS_PROHIBITED_WORDS': return i18n.ts.yourNameContainsProhibitedWords;
		case 'AVATAR_IS_SENSITIVE': return `${avatar}: ${i18n.ts.cannotSelectSensitiveMedia}`;
		case 'BANNER_IS_SENSITIVE': return `${banner}: ${i18n.ts.cannotSelectSensitiveMedia}`;
		case 'AVATAR_NOT_AN_IMAGE': return `${avatar}: ${notImage}`;
		case 'BANNER_NOT_AN_IMAGE': return `${banner}: ${notImage}`;
		case 'NO_SUCH_AVATAR': return `${avatar}: ${errors.noSuchImage}`;
		case 'NO_SUCH_BANNER': return `${banner}: ${errors.noSuchImage}`;
		case 'RESTRICTED_BY_ROLE': return [staged.roleLimited().join(' / '), i18n.ts.permissionDeniedErrorDescription].filter(text => text !== '').join(': ');
		case 'RATE_LIMIT_EXCEEDED': return i18n.ts.cannotPerformTemporaryDescription;
	}
	return undefined;
}
