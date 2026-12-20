/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// Three r180 は変換行列が1000個以下なら一つの uniform block に収める。
// 上限が小さい WebGL2 だけ、容量を1001にして頂点属性に切り替える。描画数は維持する。
export function fitInstanceBuffers(root, renderer) {
	const gl = renderer?.backend?.gl;
	if (!gl) return;
	const capacity = gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) / (16 * Float32Array.BYTES_PER_ELEMENT);
	if (capacity >= 1000) return;
	// エレベーターの格子と影は同じ行列を参照する。交換後も一度の書き込みで両方を動かす。
	const buffers = new Map();
	root.traverse(obj => {
		if (!obj.isInstancedMesh) return;
		const matrices = obj.instanceMatrix;
		if (matrices.count <= capacity || matrices.count > 1000) return;
		let replacement = buffers.get(matrices);
		if (!replacement) {
			const data = new Float32Array(1001 * 16);
			data.set(matrices.array);
			replacement = new THREE.InstancedBufferAttribute(data, 16).setUsage(matrices.usage);
			buffers.set(matrices, replacement);
		}
		obj.instanceMatrix = replacement;
	});
}
