/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';

const DAY = 24 * 60 * 60 * 1000;
const EXPIRES_AFTER = 90 * DAY;

/**
 * 投稿フォームの書きかけのうち、最後の入力から 90 日を過ぎた分を消す（「下書き」に保存した物は別の所にあり、対象外）。
 * 日付が無い・読めない・先の日付の分は、いつの物か分からないので消さず、見つけた時を日付として書いて、そこから数える。
 */
export function purgeExpiredPostFormDrafts(now = Date.now()): void {
	try {
		const drafts: unknown = JSON.parse(miLocalStorage.getItem('drafts') ?? '{}');
		if (typeof drafts !== 'object' || drafts == null || Array.isArray(drafts)) return;

		let changed = false;
		for (const [key, draft] of Object.entries(drafts as Record<string, { updatedAt?: unknown } | null>)) {
			if (typeof draft !== 'object' || draft == null) continue;
			const updatedAt = typeof draft.updatedAt === 'string' ? Date.parse(draft.updatedAt) : NaN;
			if (Number.isNaN(updatedAt) || updatedAt > now + DAY) {
				draft.updatedAt = new Date(now).toISOString();
				changed = true;
			} else if (now - updatedAt > EXPIRES_AFTER) {
				delete (drafts as Record<string, unknown>)[key];
				changed = true;
			}
		}
		if (changed) miLocalStorage.setItem('drafts', JSON.stringify(drafts));
	} catch (err) {
		// 片付けられなくても、フォームは開けるようにする
		console.warn('Failed to purge expired post form drafts', err);
	}
}
