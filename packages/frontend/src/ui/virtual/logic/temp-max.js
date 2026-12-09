/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの板を一時的に大きくしたときの板の大きさ（利用者の頼み 2026-12-09）。
// 板を置いてよい上下（上のナビの下〜ページの点の上。virtual.vue の measurePageRoom）いっぱい、横は窓の左右から 16px ずつあけた幅。
// 中の本物の画面は、板の大きさに合わせて組み直す（VDarkGlass の fill）ので、広げた分だけ多く見える。

/** 大きくした板の、窓の左右のあき（画面の px。上のナビの左右の端と同じ 16px） */
export const TEMP_MAX_SIDE = 16;

/**
 * @param {{ top: number, bottom: number, viewportWidth: number, k: number }} o
 *   top・bottom: 板を置いてよい上と下の端（画面の px）、viewportWidth: 窓の幅、k: 板の 1px が画面で何 px に見えるか
 * @returns {[number, number] | null} 板の幅と高さ（板の px）。測れない・あきがなければ null
 */
export function maxedBox({ top, bottom, viewportWidth, k }) {
	const w = viewportWidth - 2 * TEMP_MAX_SIDE;
	const h = bottom - top;
	if (!(k > 0) || !(w > 0) || !(h > 0)) return null;
	return [Math.floor(w / k), Math.floor(h / k)];
}
