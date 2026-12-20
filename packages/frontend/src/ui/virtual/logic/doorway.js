/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 扉の出入口の寸法（フロアの設計 5.3「画面の縦横比と構図」）。three も DOM も使わない。
// 単位は出入口の幅（＝画面の幅。扉 2 枚を合わせた幅）を 1 とした比。上から 壁（wallAbove）→ まぐさ（lintelH）→ 扉（doorH）→ 床と敷居（floorBelow）。
// 横長：下書き（16:10 の舞台いっぱいの扉、まぐさは高さの 21%）と同じく、出入口が画面いっぱい。
// 縦長：出入口は幅いっぱいで、扉はそのぶん縦に長くなる（幅の 2.2 倍まで）。まぐさは太くしない。
//   縦に余る所はまぐさの上のかごの壁（6 割）と足もとの敷居（4 割）。縦長のときは少しの壁と敷居をいつも見せる（左上・右上のカプセルがまぐさに重ならない）。
// 格子の数と日輪の線の数は、寸法から組み立てる（伸ばさない）。

/** 扉の高さは幅の 2.2 倍まで */
const DOOR_MAX = 2.2;
const DRAFT_ASPECT = 16 / 10;
/** 下書きのまぐさ：舞台の高さの 21% */
const LINTEL_FRAC = 0.21;
/** 縦長でいつも見せる、まぐさの上の壁と足もとの敷居（幅 1 に対して）。壁は幅 360px の縦長でも、左上・右上のカプセルの段（上から 59px）より下にまぐさが来る広さ */
const WALL_MIN = 0.185;
const FLOOR_MIN = 0.08;
/** 1 枚の扉の、格子の菱形の列の数（閉じきったとき） */
const LATTICE_COLS = 6;
/** 閉じきったときの菱形の縦横比のめやす（縦 ÷ 横） */
const CELL_ASPECT = 1.4;
/** 日輪の彫りの線の間（外周の弧の長さ。幅 1 に対して） */
const RAY_ARC = 0.06;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (e0, e1, x) => {
	const t = clamp((x - e0) / (e1 - e0), 0, 1);
	return t * t * (3 - 2 * t);
};

/**
 * @param {{ aspect: number }} p 画面の横 ÷ 縦
 * @returns {{ doorW: number, doorH: number, lintelH: number, dialR: number, dialDrop: number, wallAbove: number, floorBelow: number, latticeCols: number, latticeRows: number, rays: number }}
 *   rays は扉 1 枚の日輪の線の数
 */
export function doorwayFit({ aspect }) {
	const a = Number.isFinite(aspect) && aspect > 0 ? clamp(aspect, 0.2, 5) : DRAFT_ASPECT;
	const viewH = 1 / a;
	const lintelH = LINTEL_FRAC * Math.min(viewH, 1 / DRAFT_ASPECT);
	// 縦長の度合い（正方形より横長なら 0、3:5 より縦長なら 1）。画面が縦に伸びる分より速く壁と敷居を足さない（扉が縮まないように）幅で移る
	const portrait = smoothstep(1, 0.6, a);
	const reserve = (WALL_MIN + FLOOR_MIN) * portrait;
	const doorH = clamp(viewH - lintelH - reserve, 0.05, DOOR_MAX);
	const spare = Math.max(0, viewH - lintelH - doorH);
	const wallShare = WALL_MIN / (WALL_MIN + FLOOR_MIN);
	const cellW = 0.5 / LATTICE_COLS;
	const latticeRows = Math.max(2, Math.round(doorH / (cellW * CELL_ASPECT)));
	const fanR = Math.min(doorH * 0.78, 0.9);
	const rays = Math.max(6, Math.round((Math.PI / 2) * fanR / RAY_ARC));
	return {
		doorW: 1,
		doorH,
		lintelH,
		// 縦長では中央の文字盤だけを扉の側へ張り出す。上の札・起動の進みの弧と重ねない。
		dialR: lintelH * 0.6 + 0.09 * portrait,
		dialDrop: lintelH * 0.83 + 0.09 * portrait,
		wallAbove: spare * wallShare,
		floorBelow: spare * (1 - wallShare),
		latticeCols: LATTICE_COLS,
		latticeRows,
		rays,
	};
}
