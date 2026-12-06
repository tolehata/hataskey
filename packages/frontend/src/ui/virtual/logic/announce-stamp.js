/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの日付と時刻（左上のカプセルのお知らせ・お知らせの一覧・お知らせの板）。
// 「2026/12/04 10:00」の形。月日も時刻も 2 桁にそろえ、年もいつも付ける（2026-12-04 のユーザーの指定）。three も DOM も使わない。

const two = n => String(n).padStart(2, '0');

/**
 * 日付と時刻を分けて返す（日付を題より大きく描くため）
 * @param {number} at お知らせを出した時刻（ms）
 * @returns {{ date: string, time: string }}
 */
export function announceStampParts(at) {
	const d = new Date(at);
	return { date: `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
}

/** 読み上げや一続きの文字に使う「2026/12/04 10:00」 */
export function announceStamp(at) {
	const { date, time } = announceStampParts(at);
	return `${date} ${time}`;
}
