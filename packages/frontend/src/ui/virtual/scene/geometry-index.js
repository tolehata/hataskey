/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// まとめる前の形に index をそろえる（2026-12-10）。
// 植物の葉・茎は、元の形（格子の葉・管）が頂点を共有する index 付きの形なのに、まとめる前に toNonIndexed で外していた。
// 外すと三角形ごとに頂点が 3 つずつ増え、頂点シェーダー（揺れの計算つき）が本描きと日の影でおよそ 3〜4 倍走る。
// mergeGeometries は「全部に index がある」か「全部ない」かを求めるので、index のない形には順番どおりの index を付けてそろえる。
// 三角形・頂点の属性はそのままなので、描かれる絵は同じ。

import * as THREE from 'three/webgpu';

/**
 * index のある形はそのまま返し、ない形には 0, 1, 2, … の index を付けて返す（どちらも同じ物を書き換えて返す）
 * @template {THREE.BufferGeometry} G
 * @param {G} g
 * @returns {G}
 */
export function withIndex(g) {
	if (g.index) return g;
	const n = g.attributes.position.count;
	const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
	for (let i = 0; i < n; i++) idx[i] = i;
	g.setIndex(new THREE.BufferAttribute(idx, 1));
	return g;
}
