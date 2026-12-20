/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画面の明るさを測る間合い（小さなUI 仕様 5.5）。three も DOM も使わない。
// everyMs ごとに測る。読み取りは一度に 1 つだけ。後処理を組み直したら、それより前に始めた読み取りの結果は捨てる。

export function createProbeSchedule({ everyMs = 400 } = {}) {
	let waited = 0;
	let busy = false;
	let seq = 0;
	let staleUpTo = 0;
	return {
		/** 時間を進める。測る時になったら true（読み取りの途中は false） */
		update(dtMs, canRead = true) {
			waited = Math.min(everyMs, waited + dtMs);
			// 扉が開くまで読み取りを保留し、戻ったコマで測れるよう待ち時間は残す。
			if (!canRead || busy || waited < everyMs) return false;
			waited = 0;
			return true;
		},
		/** 読み取りを始める。終わったら、返した番号を finish に渡す */
		begin() {
			busy = true;
			return ++seq;
		},
		/** 読み取りが終わった。組み直す前に始めた古い読み取りなら false（結果は使わない） */
		finish(token) {
			if (token <= staleUpTo) return false;
			busy = false;
			return true;
		},
		/** 後処理を組み直した。今の読み取りは待たずに、次を測れるようにする */
		invalidate() {
			staleUpTo = seq;
			busy = false;
		},
		get busy() { return busy; },
	};
}
