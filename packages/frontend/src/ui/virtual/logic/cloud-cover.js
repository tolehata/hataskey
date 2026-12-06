/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 雲の量（0〜1）を天気から決める（遠景の設計 5.4）。晴れでも少し（0.18）、雨・雪ではほぼ一面。
// 天気の種類は強さ 0 のときだけ入れ替わるので、強さ 0 ではどの種類も晴れの量に揃え、段なく移るようにする。
const CLEAR = 0.18;
const BASE = { clear: CLEAR, wind: 0.38, sakura: 0.28, leaves: 0.32, rainLight: 0.78, rainHeavy: 0.95, snow: 0.85 };

/** 天気（{ kind, intensity }）の雲の量。知らない種類は晴れとみなす */
export function cloudCover(weather) {
	const base = BASE[weather?.kind] ?? CLEAR;
	const i = Math.min(1, Math.max(0, weather?.intensity ?? 0));
	return CLEAR + (base - CLEAR) * i;
}
