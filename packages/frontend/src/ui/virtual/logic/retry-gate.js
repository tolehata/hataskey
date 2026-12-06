/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読めなかったものを読み直す間合い。three も DOM も使わない。
// 写しのページは、近くにある間は毎コマ「組むか」を聞かれる。読めなかったときにそのまま読み直すと、
// オフラインや 404 で毎コマ読みに行ってしまうので、失敗のたびに待ちを延ばす（3 → 6 → 12 → 24 → 30 秒、以後 30 秒）。

const WAITS = [3000, 6000, 12000, 24000, 30000];

export function createRetryGate() {
	let failures = 0;
	let until = -Infinity;
	return {
		/** 今、読みに行ってよいか（now はミリ秒） */
		ready(now) {
			return now >= until;
		},
		/** 読めなかった。次は少し待つ */
		fail(now) {
			until = now + WAITS[Math.min(failures, WAITS.length - 1)];
			failures++;
		},
		/** 読めた。待ちも失敗の印も消す */
		ok() {
			failures = 0;
			until = -Infinity;
		},
		/** 最後に読みに行ったとき、読めなかったか */
		get failed() {
			return failures > 0;
		},
	};
}
