/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 部屋の側（ガラス戸の向こうの部屋）の明るさ。昼の度合い day（0 = 夜、1 = 昼）と曇り overcast（0〜1）から決める。

const clamp01 = v => Math.min(1, Math.max(0, v));

/**
 * @param {{ day: number, overcast: number }} p
 * @returns {{ interior: number, reflect: number, spill: number }}
 *   interior: 部屋の中の明るさ（夜は灯りで明るく、昼は外より暗く沈む）
 *   reflect: ガラスの映り込みの強さ（昼ほど強く、曇りは弱い）
 *   spill: ガラス戸の前の床にこぼれる灯り（昼は 0）
 */
export function roomLight({ day, overcast }) {
	const d = clamp01(day);
	const o = clamp01(overcast);
	return {
		interior: 1 - 0.7 * d,
		reflect: 0.25 + 0.55 * d * (1 - 0.4 * o),
		spill: (1 - d) ** 1.5,
	};
}
