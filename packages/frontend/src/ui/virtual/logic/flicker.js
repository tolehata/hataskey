/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火の明かりの揺れ。目が疲れないように、1 を中心に ±10%・いちばん速い成分でも 1.9Hz にする。

const TAU = Math.PI * 2;

export function flicker(tSec) {
	return 1 + 0.05 * Math.sin(tSec * TAU * 0.7) + 0.03 * Math.sin(tSec * TAU * 1.3 + 1.7) + 0.02 * Math.sin(tSec * TAU * 1.9 + 4.1);
}
