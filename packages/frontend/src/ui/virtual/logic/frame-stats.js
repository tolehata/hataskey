/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * コマの時間（ms）の並びから、中央値・95% 点・fps を出す（確認用の計測）
 * @param {number[]} intervalsMs
 * @returns {{ n: number, p50: number, p95: number, fps: number }}
 */
export function frameStats(intervalsMs) {
	const n = intervalsMs.length;
	if (n === 0) return { n: 0, p50: 0, p95: 0, fps: 0 };
	const s = [...intervalsMs].sort((a, b) => a - b);
	const p50 = s[n >> 1];
	const p95 = s[Math.min(n - 1, Math.floor(n * 0.95))];
	return { n, p50, p95, fps: p50 > 0 ? 1000 / p50 : 0 };
}
