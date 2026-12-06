/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の申請・自分の申請・審査で使う、大きさと時刻の書き方（キャンバス HataFeedEmoji*）。

import type { HataFeedEmojiFile } from '@/utility/hatafeed-emoji-draft.js';
import { i18n } from '@/i18n.js';
const fmtCopyX = i18n.tsx._hata._hatafeed._emojiFormat;

/** 「24 KB」「1.5 MB」 */
export function formatEmojiFile(file: HataFeedEmojiFile): string {
	const size = file.size == null ? null : file.size >= 1024 * 1024 ? `${Math.round(file.size / 1024 / 1024 * 10) / 10} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`;
	return [file.width != null && file.height != null ? `${file.width} × ${file.height}` : null, size].filter(Boolean).join(' ・ ');
}

/** 「11/24 18:02」 */
export function formatEmojiTime(value: string | number): string {
	const date = new Date(value);
	const two = (part: number) => String(part).padStart(2, '0');
	return `${date.getMonth() + 1}/${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** 「11/24」 */
export function formatEmojiDay(value: string | number): string {
	const date = new Date(value);
	return `${date.getMonth() + 1}/${String(date.getDate()).padStart(2, '0')}`;
}

/** 「今日 11/24」「昨日 11/23」「11/18」 */
export function formatEmojiDayHeading(value: string | number, now = new Date()): string {
	const date = new Date(value);
	const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86400000);
	const day = formatEmojiDay(date.getTime());
	return days === 0 ? fmtCopyX.today({ day }) : days === 1 ? fmtCopyX.yesterday({ day }) : day;
}

/** 「13:42」 */
export function formatEmojiClock(value: string | number): string {
	const date = new Date(value);
	return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
