/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの操作（拡大｜×）のカプセルを、上のナビの段に置けるか（利用者の頼み 2026-12-09）。
// 板の外に浮かべた × は、場所を取って板の背を縮めていた。左上のカプセルと右上の島のあいだに入るなら、ナビの段に置き、板の上の場所を空ける。
// 入らなければ（スマホの幅など）置かず、今の場所（板の上の縁の上・狭い窓は下の縁の下）に同じカプセルを出す。

/** カプセルと左右のナビのあいだに、少なくともあける幅（画面の px） */
export const TEMP_CONTROLS_GAP = 12;

/**
 * 置くカプセルの左端（画面の px）。置けなければ null。
 * 画面の横の真ん中に置けるならそこ、真ん中だと左右のナビにかかるなら、左右のあいだの真ん中に置く。
 * @param o.left 左上のカプセルの右端、o.right 右上の島の左端、o.width カプセルの幅
 */
export function placeTempControls(o: { left: number; right: number; viewportWidth: number; width: number }): number | null {
	const { left, right, viewportWidth, width } = o;
	if (![left, right, viewportWidth, width].every(Number.isFinite) || !(width > 0)) return null;
	const fits = (x: number) => x - left >= TEMP_CONTROLS_GAP && right - (x + width) >= TEMP_CONTROLS_GAP;
	const center = viewportWidth / 2 - width / 2;
	if (fits(center)) return center;
	const between = (left + right) / 2 - width / 2;
	return fits(between) ? between : null;
}
