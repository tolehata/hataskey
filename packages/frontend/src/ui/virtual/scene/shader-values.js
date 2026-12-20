/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { property } from 'three/tsl';

// 窓の割り付けを多くの式から参照する。型を明示した中間値で区切り、Three.js が
// 外壁ごとに同じ枝をたどって成分数を推論し直すのを防ぐ。計算は画素ごとに行う。
export function scalar(value) {
	const result = property('float');
	result.assign(value);
	return result;
}
