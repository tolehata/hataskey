/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 階の読み込みの取り置き（フロアの設計 5.4）。three も DOM も使わない。
// 階を組み立てる build は 1 つの階につき 1 回。組み立てている間にもう一度呼ばれたら、同じ約束（promise）を返す。
// 失敗したら取り置かず、次の load でやり直す。forget で手放すと、次の load でまた組み立てる
// （組み立ての途中で手放したら、その結果は捨てる）。

/**
 * @param {{ build: (floor: 1|2|3) => Promise<void> }} opts
 * @returns {{ load(floor: 1|2|3): Promise<void>, ready(floor: 1|2|3): boolean, forget(floor: 1|2|3): void }}
 */
export function createFloorLoader({ build }) {
	/** 階ごとの { promise, done }。組み立て中は done が false */
	const kept = new Map();

	function load(floor) {
		const have = kept.get(floor);
		if (have) return have.promise;
		const entry = { promise: null, done: false };
		// build はすぐ呼ぶ（その場で投げた例外も、失敗として返す）
		entry.promise = new Promise(resolve => resolve(build(floor)))
			.then(
				() => {
					if (kept.get(floor) === entry) entry.done = true;
				},
				err => {
					if (kept.get(floor) === entry) kept.delete(floor);
					throw err;
				},
			);
		kept.set(floor, entry);
		return entry.promise;
	}

	return {
		load,
		ready(floor) {
			return kept.get(floor)?.done === true;
		},
		forget(floor) {
			kept.delete(floor);
		},
	};
}
