/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 階の決まり（設計 5.1・5.2・5.8・5.9）。three も DOM も使わない。
// 1F は焚き火のラウンジ、2F は静かな書斎、3F は屋上庭園 HATARIA。2F に入れるかはロールで決める（モックでは調べる板の「2F に入れるロール」）。
// 始める階は、保存した階（prefs の floor）とロールから決める。ロールがなくなっていたら 1F から。

const floor = (name, label, anchor, bootNote) => Object.freeze({ name, label, anchor, bootNote });

/** 階ごとの名前・左上の札・ページの輪の先頭（固定のページ）・起動画面の下の字 */
export const FLOORS = Object.freeze({
	1: floor('ラウンジ', '1F ラウンジ', 'fire', '火を起こしています…'),
	2: floor('書斎', '2F 書斎', 'study', 'ランプを灯しています…'),
	3: floor('屋上 HATARIA', '3F 屋上 HATARIA', 'fire', '空中庭園へ向かっています…'),
});

/** その階に入れるか。1F と 3F はいつも入れる、2F はロールがあるときだけ、ほかの階はない */
export function canEnter(floorNo, { upperRole }) {
	if (floorNo === 1 || floorNo === 3) return true;
	if (floorNo === 2) return !!upperRole;
	return false;
}

/** 入れる階だけ復元し、不明な階はラウンジへ戻す。 */
export function startFloor(saved, { upperRole }) {
	return canEnter(saved, { upperRole }) ? saved : 1;
}

/** 移動の始まりの読み上げ */
export const announceStart = to => `${FLOORS[to].label}へ移動しています`;
/** 着いたときの読み上げ */
export const announceArrive = floorNo => `${FLOORS[floorNo].label}に着きました`;
/** 行き先を読み込めず、元の階で扉を開けたときの知らせ */
export const failText = (from, to) => (to > from ? `${to}F に上がれませんでした。もう一度お試しください` : `${to}F に下りられませんでした。もう一度お試しください`);
/** 2F にいる最中（または上がる途中）にロールが外れて、1F へ下ろすときの知らせと読み上げ */
export const ROLE_LOST_TEXT = 'ロールが外れたため、1F ラウンジに戻ります';
