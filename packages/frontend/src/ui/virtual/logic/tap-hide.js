/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色の空いた所を軽く押したか（設計 4.7）。押すと画面のまわりの要素を隠す・戻す。
// ページをなぞる・景色を見回すのと分けるため、0.25 秒以内に離し、8px 以上動かさなかったときだけ。three も DOM も使わない。

export const LIGHT_TAP_MS = 250;
export const LIGHT_TAP_PX = 8;

/**
 * @param {{ downAt: number, upAt: number, dx: number, dy: number }} t 押した・離した時刻（ms）と、その間に動いた距離（px）
 * @returns {boolean}
 */
export function isLightTap({ downAt, upAt, dx, dy }) {
	return upAt - downAt <= LIGHT_TAP_MS && Math.hypot(dx, dy) < LIGHT_TAP_PX;
}

/**
 * 押した瞬間に、その押しが「閉じる・起こすだけ」になるか。まわりを隠している・薄れて眠っている・何か開いている（板・カード・選び板）・
 * 入力欄で書いている（開いている・フォーカスがある）なら、軽い押しでもまわりを隠さない（台帳の Ruling 40。入力欄は最後の読み手の I5）
 * @param {{ hidden?: boolean, idle?: boolean, popup?: boolean, composing?: boolean }} s
 */
export function pressOnlyCloses({ hidden = false, idle = false, popup = false, composing = false }) {
	return hidden || idle || popup || composing;
}
