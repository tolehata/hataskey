/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスの板を、上のナビ（左右のカプセル）の下と、下のページの点の上のあいだに収める。
// 板の上の端がナビにかかるなら下げ、あきより背が高ければ縮めてあきいっぱいに置く。収まっていれば何もしない。

/**
 * @param {{ topPx: number, bottomPx: number, clearTop: number, clearBottom: number, pxPerM: number }} p
 *   topPx・bottomPx: いまの板の上と下の端（画面の px）、clearTop・clearBottom: 板を置いてよい上と下の端、pxPerM: 板の距離で 1m が何 px に見えるか
 * @returns {{ scale: number, lift: number }} scale: 板の大きさに掛ける数（1 以下）、lift: 板の真ん中を下げる長さ（m）
 */
export function pageFit({ topPx, bottomPx, clearTop, clearBottom, pxPerM }) {
	const h = bottomPx - topPx;
	if (!(pxPerM > 0) || !(h > 0)) return { scale: 1, lift: 0 };
	const room = clearBottom - clearTop;
	const scale = room > 0 ? Math.min(1, room / h) : 1;
	const half = (h * scale) / 2;
	const c = (topPx + bottomPx) / 2;
	let next = c;
	if (next - half < clearTop) next = clearTop + half;
	if (next + half > clearBottom && scale === 1) next = Math.max(clearTop + half, clearBottom - half);
	return { scale, lift: (next - c) / pxPerM };
}
