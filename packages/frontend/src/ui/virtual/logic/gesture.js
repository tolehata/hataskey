/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 押した・なぞったの見分け。three も DOM も使わない。

const TAP_MOVE_PX = 10;
const TAP_MS = 450;

/** down と up（{x, y, t}）から、タップかどうかを決める。 */
export function isTap(down, up) {
	return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_MOVE_PX && up.t - down.t <= TAP_MS;
}

/**
 * なぞりの途中に指（ポインター）が押されたときの扱い。
 * 途中でほかの指が触れても、最初の指のなぞりを続ける（入れ替えると、最初の指を離しても終わらず、輪がページの間で止まる）。
 * 同じポインターがまた押されたときは、離したのを取りこぼしたので、始め直す（マウスは id がいつも同じ）。
 * @param {{ id: number } | null} active なぞっている途中のポインター
 * @param {number} pointerId
 * @returns {'start' | 'ignore' | 'restart'}
 */
export function pointerDownAction(active, pointerId) {
	if (!active) return 'start';
	return active.id === pointerId ? 'restart' : 'ignore';
}
