/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 新年のあいさつ（components/hata-whats-new/WhatsNewBox.vue の表紙）を出すかどうか

/** あいさつを出すのは 1 月 1 日から、この日まで */
const LAST_DAY = 7;

/**
 * 端末の日付が 1 月 1 日〜7 日で、この端末でその年のあいさつをまだ出していなければ、その年（保存する値）を返す。
 * greeted は前に出した年（localStorage の hataNewYearGreeted）
 */
export function newYearToGreet(now: Date, greeted: string | null): string | null {
	if (now.getMonth() !== 0 || now.getDate() > LAST_DAY) return null;
	const year = String(now.getFullYear());
	return greeted === year ? null : year;
}
