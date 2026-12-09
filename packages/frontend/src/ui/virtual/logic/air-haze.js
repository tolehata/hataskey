/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 遠景の空気遠近法の決まり（遠景の設計 5.2・5.4）。街（scene/city.js）・車の光（city-traffic.js）・山（mountains.js）が同じ式を TSL で組む。

/** 晴れの日のかすみの濃さ（1 m あたり） */
export const HAZE_K = 0.00028;

/** 雲の量 overcast（0〜1）でのかすみの濃さ。雨や雪の日は濃く */
export function hazeK(overcast) {
	return HAZE_K * (1 + 1.4 * overcast);
}

/** 街のかすみ（0〜0.85）。dist は目からの距離（m）、y は海面からの高さ（m）。900 m より先から掛かり、低いほど濃い */
export function cityHaze(dist, y, k) {
	const lowness = Math.exp(-y / 250);
	return Math.min(1 - Math.exp(-Math.max(dist - 900, 0) * k * 1.3 * (0.6 + 0.4 * lowness)), 0.85);
}

/**
 * 稜線 i（0 が手前の丘）の、陸の面から稜線までの高さの割合 t でのかすみ（0〜0.95）。低いほど濃い。
 * 雨や雪の日は街と同じ割合で濃くする（かすみ h = 1 − e^(−k·距離) なので、k を f 倍すると 1 − (1 − h)^f）
 */
export function ridgeHaze(i, t, overcast) {
	const base = [0.42, 0.62, 0.8][i];
	const clear = Math.min(Math.max(base + (1 - base) * 0.6 * (1 - t), 0), 0.95);
	const f = hazeK(overcast) / HAZE_K;
	return Math.min(1 - (1 - clear) ** f, 0.95);
}
