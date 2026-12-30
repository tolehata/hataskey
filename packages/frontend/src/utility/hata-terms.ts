/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';

/** 管理者が文章を編集できる規約（backend の HataTermsRevision と同じ） */
export const hataTermsKinds = ['noteCharm', 'towerMaterial'] as const;
export type HataTermsKind = typeof hataTermsKinds[number];

export const HATA_TERMS_MAX_LENGTH = 5000;

/** 管理者が編集していない間に表示する、初期の文章 */
export function defaultTerms(kind: HataTermsKind): string[] {
	if (kind === 'noteCharm') {
		const t = i18n.ts._noteCharm;
		return [t.consentImageRights, t.consentProhibitedImages, t.consentDisplay, t.consentRecord];
	}
	const t = i18n.ts._hataTerms;
	return [t.materialRights, t.materialProhibited, t.materialDisplay, t.materialModeration, t.materialRecord];
}

/** 編集欄に入れる、初期の文章 */
export const defaultTermsText = (kind: HataTermsKind): string => defaultTerms(kind).map(term => `• ${term}`).join('\n');
