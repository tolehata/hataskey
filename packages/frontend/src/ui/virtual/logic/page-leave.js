/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// いまのページを離れた瞬間を知らせる。開いていたノートのカードやポップアップを、ここで閉じる。
// 離れたと数えるのは、ページをなぞりはじめたとき（指を離す前でも、景色が回りはじめたら）と、
// 行き先のページが替わったとき（← → キー・下の点・通知からのつながり）。どちらも一度だけ数える。

/**
 * @param {number} initialPage
 */
export function createLeaveWatch(initialPage) {
	let target = initialPage;
	let dragging = false;
	return {
		/**
		 * 1 コマごとに呼ぶ。
		 * @param {{ target: number, dragging: boolean }} now 行き先のページと、なぞっている途中か
		 * @returns {boolean} このコマで離れたとき true
		 */
		update(now) {
			const startedDrag = now.dragging && !dragging;
			// なぞっている途中に行き先が替わっても、なぞりはじめで数えたので、もう数えない
			const newTarget = now.target !== target && !dragging && !now.dragging;
			target = now.target;
			dragging = now.dragging;
			return startedDrag || newTarget;
		},
	};
}
