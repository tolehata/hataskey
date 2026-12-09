/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 右下の ＋（VChrome の .post-btn）を、PC では今のページのガラスの板のすぐ右に置くための位置の決め方（利用者の頼み。モックにはない）。
// 板の画面の上の四角（景色が置いた .gpage の getBoundingClientRect）と窓の大きさから、＋の左の縁と下の縁（窓の下から）を決める。
// 板の右に ＋ が入りきらないとき（スマホや縦長の窓）は null を返し、今どおり右下の角に置く。

/** ＋ の大きさ（VChrome の .post-btn の 54px） */
export const POST_SIZE = 54;
/** 板の右の縁と ＋ のあいだのすき間 */
export const POST_GAP = 16;
/** ＋ の右と下に残す窓の余白 */
export const POST_MARGIN = 16;

export type PostRect = { right: number; bottom: number };

/**
 * rect は板の画面の上の四角。left は ＋ の左の縁（窓の左から）、bottom は ＋ の下の縁（窓の下から。板の下の端にそろえる）。
 * 板の右の縁＋すき間＋ ＋ の幅＋右の余白が窓の幅を超えるときは null（右下の角）。
 * 板の下の端が窓の下の余白より低い（下にはみ出す）ときは余白まで上げ、窓の上へ出ないよう上も収める
 */
export function postPlace(o: { rect: PostRect; vw: number; vh: number; size?: number; gap?: number; margin?: number }): { left: number; bottom: number } | null {
	const { rect, vw, vh, size = POST_SIZE, gap = POST_GAP, margin = POST_MARGIN } = o;
	const left = rect.right + gap;
	if (left + size + margin > vw) return null;
	const bottom = Math.min(Math.max(vh - rect.bottom, margin), Math.max(margin, vh - size - margin));
	return { left: Math.round(left), bottom: Math.round(bottom) };
}
