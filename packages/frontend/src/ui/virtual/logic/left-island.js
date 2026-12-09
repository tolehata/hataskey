/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上のカプセルの島：右上の島（notify-island.js）を左右に映した形で、胴に左のメニューか人の一覧か階を移る操作盤（フロアの設計 5.1）を出す。
// 胴が右上のカプセルの下へ回り込むとき（縦向きのスマホ）は、頭を下へ伸ばして、胴を右上のカプセルの下の縁＋8px から始める。
// （お知らせの帯は 2026-12-05 に下の入力バーへ移した。）

const GAP = 8;
const MIN_INNER = 80;

/**
 * @param {{ left: number, top: number, capH: number, viewH?: number, rightLeft: number, rightBottom: number, rightBody: { left: number } | null,
 *   menu?: Want | null, roster?: Want | null, panel?: Want | null }} p
 *   left・top・capH: 左のカプセルの左と上の縁と頭の高さ、viewH: 画面の高さ、rightLeft・rightBottom: 右上のカプセルの左と下の縁、
 *   rightBody: 右の島の胴が出ていれば、その左の縁（今は使わない）。menu・roster・panel: 胴に出す中身（出さないときは null）。
 *   Want は { w, h, bottom? }：中身の幅と高さ、画面の下に空けておく高さ（viewH があれば、胴はそこまでで切って中をスクロールさせる）
 * @typedef {{ w: number, h: number, bottom?: number }} Want
 * @returns {{ kind: 'menu' | 'roster' | 'panel' | null, bodyW: number, bodyH: number, neck: number, innerH: number }} bodyH は首を含む。innerH は中身に渡す高さ
 */
export function leftBody({ left, top, capH, viewH = null, rightLeft, rightBottom, rightBody, menu = null, roster = null, panel = null }) {
	// 左のメニュー＞人の一覧＞階を移る操作盤（どれも押して開くもの。同時には開かない）
	let kind = null;
	let size = null;
	if (menu) { kind = 'menu'; size = menu; }
	else if (roster) { kind = 'roster'; size = roster; }
	else if (panel) { kind = 'panel'; size = panel; }
	if (!kind) return { kind: null, bodyW: 0, bodyH: 0, neck: 0, innerH: 0 };
	const reaches = left + size.w > rightLeft - GAP;
	const neck = reaches ? Math.max(0, Math.ceil(rightBottom + GAP - (top + capH))) : 0;
	const room = viewH == null ? Infinity : viewH - (size.bottom ?? 0) - (top + capH + neck);
	const innerH = Math.round(Math.min(size.h, Math.max(MIN_INNER, room)));
	return { kind, bodyW: size.w, bodyH: neck + innerH, neck, innerH };
}
