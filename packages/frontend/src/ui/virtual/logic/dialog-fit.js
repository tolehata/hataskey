/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせのダイアログを、画面で何 px の幅に見せるか（three も DOM も使わない）。
// 幅の 9 割（最大 560px）を基本にし、背の高い板や横長の低い画面では、ボタンまで画面の高さの 86% に収まるよう縮める。

/** @param {{ vw: number, vh: number, boxW: number, boxH: number }} p 画面の幅と高さ、板を組んだ大きさ（px） */
export function fitDialogWidth({ vw, vh, boxW, boxH }) {
	const byHeight = boxH > 0 ? (vh * 0.86 * boxW) / boxH : Infinity;
	return Math.min(560, vw * 0.9, byHeight);
}
