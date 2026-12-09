/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 後処理のない低の段で、景色の状態から後ろの明るさ（0〜1）を推し量る（小さなUI 仕様 5.5 の作り方 B）。three も DOM も使わない。

const clamp01 = v => Math.min(1, Math.max(0, v));

/** day は昼の度合い（0〜1）、overcast は曇り（0〜1）、exposure は露出（1.05 が標準） */
export function estimateBackdrop({ day, overcast, snow, exposure }) {
	return clamp01((0.06 + 0.7 * day * (1 - 0.3 * overcast) + (snow ? 0.15 * day : 0)) * exposure / 1.05);
}
