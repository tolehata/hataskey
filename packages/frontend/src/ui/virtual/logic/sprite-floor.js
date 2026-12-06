/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 遠くの光の板（車の光・街灯・橋の灯り）が画素より小さくならないようにする決まり。
// 芯が 1 画素を割ると、画素の中心に乗るか外れるかで明るさが飛び、動く光はちらつき、並んだ灯りは歯抜けになる。
// そこで描く大きさに下限を設け、大きくした分だけ明るさを下げて、光の量（大きさ² × 明るさ）を保つ。
// シェーダー（city-traffic.js）は同じ式を TSL で組む

/** 光の板の幅の下限（画素）。芯は板の半分なので、芯が 1.5 画素ほどになる */
export const SPRITE_MIN_PX = 3;

/**
 * @param {number} size 本当の大きさ（m）
 * @param {number} dist 目からの距離（m）
 * @param {number} tanHalfFov 縦の画角の半分の tan
 * @param {number} heightPx 描く先の高さ（画素）
 * @returns {{ drawn: number, gain: number }} 描く大きさ（m）と、明るさの掛け率
 */
export function spriteFloor(size, dist, tanHalfFov, heightPx) {
	const floor = (SPRITE_MIN_PX * dist * 2 * tanHalfFov) / heightPx;
	const drawn = Math.max(size, floor);
	return { drawn, gain: (size / drawn) ** 2 };
}
