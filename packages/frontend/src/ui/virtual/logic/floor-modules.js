/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 先読みと実際の組み立ては同じモジュールを使う。ES Modules のキャッシュに任せ、
// 失敗した Promise や組み立てたシーンをここには保持しない。
export const loadStudy = () => import('../scene/study.js');
export const loadGarden = () => import('../scene/hataria/index.js');

export async function preloadFloor(floor) {
	try {
		if (floor === 2) await loadStudy();
		if (floor === 3) await loadGarden();
	} catch {
		// 実際に入るときにもう一度読み、そこで失敗した場合だけ画面に知らせる。
	}
}
