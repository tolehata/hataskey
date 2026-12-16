/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 要求の有効期間は 300 秒。端末の時計がずれていても画面が止まらないよう、
// 受け取ったときに残りが 0 以下か 300 秒より長ければ、受け取った時刻から 300 秒とみなす。
export const REQUEST_LIFETIME_MS = 300_000;

/** 期限（ms）。exp は UNIX 秒、nowMs は受け取った時刻。 */
export function effectiveDeadlineMs(exp: number, nowMs: number): number {
	const left = exp * 1000 - nowMs;
	return Number.isFinite(left) && left > 0 && left <= REQUEST_LIFETIME_MS ? exp * 1000 : nowMs + REQUEST_LIFETIME_MS;
}
