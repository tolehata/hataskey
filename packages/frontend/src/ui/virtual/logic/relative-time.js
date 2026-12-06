/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿の時刻の「〜前」。本物の MkTime（relative）と同じ区切りと丸めで、文言は ja-JP の _ago。
// 1 日より前は本物では週・月・年まで続くが、モックの投稿はそこまで古くならないので日で止める。
// three も DOM も使わない。

/**
 * @param {number} agoSec いまから何秒前か（先の時刻は負）
 * @returns {string}
 */
export function relativeTime(agoSec) {
	if (agoSec >= 86400) return `${Math.round(agoSec / 86400)}日前`;
	if (agoSec >= 3600) return `${Math.round(agoSec / 3600)}時間前`;
	if (agoSec >= 60) return `${Math.floor(agoSec / 60)}分前`;
	if (agoSec >= 10) return `${Math.floor(agoSec % 60)}秒前`;
	if (agoSec >= -3) return 'たった今';
	return '未来';
}
