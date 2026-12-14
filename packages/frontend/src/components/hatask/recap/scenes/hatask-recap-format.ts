/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 場面に出す月・日付・時の書き方。どれも表示の言語の訳から作る（月は名前、時は数だけを渡して単位は訳の側）。

import { i18n } from '@/i18n.js';

/** 月の名前（1〜12）。ja・zh は「8月」、en は「August」。 */
export function hataskRecapMonthName(month: number): string {
	const names: Record<string, string | undefined> = i18n.ts._hata._hatask._recap._monthNames;
	return names[`m${month}`] ?? String(month);
}

/** 月と日。ja・zh は「8月24日」、en は「August 24」。 */
export function hataskRecapMonthDay(month: number, day: number): string {
	return i18n.tsx._hata._hatask._recap.monthDay({ month: hataskRecapMonthName(month), day });
}

/** 時（0〜23）。ja は「21 時台」、en は「21:00」。 */
export function hataskRecapHourLabel(hour: number): string {
	return i18n.tsx._hata._hatask._recap.hourLabel({ hour });
}

/** 大きく数える時の数の前後に置く単位（ja は後ろに「時台」、en は後ろに「:00」）。訳の {hour} の前後を分ける。 */
export function hataskRecapHourUnit(): { before: string; after: string } {
	const mark = '\u0001';
	const [before = '', after = ''] = i18n.tsx._hata._hatask._recap.hourLabel({ hour: mark }).split(mark);
	return { before: before.trim(), after: after.trim() };
}
