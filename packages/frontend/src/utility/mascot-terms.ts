/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._mascotSettings;

export const defaultMascotTerms = [
	copy.termImageRights,
	copy.termProhibitedImages,
	copy.termDisclaimer,
	copy.termModeration,
].join('\n');

// 1行を1項目として扱う。既定文を保存しないことで利用者ごとの翻訳を保つ。
export function mascotTermsLines(value: string | null | undefined): string[] {
	const lines = value?.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean);
	return lines?.length ? lines : defaultMascotTerms.split('\n');
}

export function mascotTermsOverride(value: string): string | null {
	const text = mascotTermsLines(value).join('\n');
	return text === defaultMascotTerms ? null : text;
}
