/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の陸の塗りの決まり（遠景の設計 5.2）。シェーダー（scene/city.js）は同じ式を TSL で組む。
// ・道の筋：x は 80 m おき、z は 60 m おきに幅 8 m（筋の中心は半周期ずれ）
// ・遊歩道と海沿いの道の帯：岸からの奥行き（SHORE）で塗る

import { SHORE, SHORE_X } from './city-plan.js';

/** 陸の道の筋の間隔（m）と半幅（m） */
export const ROAD_GRID = Object.freeze({ x: 80, z: 60, half: 4 });

/** 帯を塗り終える x（岬の丸みが始まる 2800 m）。SHORE_X の端から 20 m で消す */
export const SHORE_PAINT_END = SHORE_X[1] + 20;

/** 0 から s までに道の筋が占める長さ（m）。筋の中心は period/2 + period·k */
function covered(s, period, half) {
	const k = Math.floor(s / period);
	const r = s - k * period;
	return k * 2 * half + Math.min(Math.max(r - (period / 2 - half), 0), 2 * half);
}

/**
 * 周期 period・半幅 half の道の筋が、幅 w（m）の画素の足もとを覆う割合（0〜1）。u は筋に直交する向きの位置（m）。
 * 足もとの幅で平均する（箱で均す）ので、近くでは筋の縁がくっきり、遠くでは筋の割合 2·half/period に寄る
 */
export function roadCoverage(u, w, period, half) {
	const ww = Math.max(w, 0.01);
	return (covered(u + ww / 2, period, half) - covered(u - ww / 2, period, half)) / ww;
}

/** 岸からの奥行き back（m）での、遊歩道・海沿いの道の帯（0〜1）。岬の手前（SHORE_X の端）で終える */
export function shoreBand(x, back) {
	const end = Math.min(Math.max((SHORE_PAINT_END - Math.abs(x)) / 20, 0), 1);
	const promenade = back <= SHORE.promenade ? end : 0;
	const road = back >= SHORE.road[0] && back <= SHORE.road[1] ? end : 0;
	return { promenade, road };
}
