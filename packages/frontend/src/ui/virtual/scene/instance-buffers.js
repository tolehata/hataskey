/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 一つの uniform block に収まる変換行列は、Three r180 が値の変化を見ずに描くたび全部送り直す
// （Buffer.update がいつも true を返す）。動かない葉や砂利だけで毎コマ約 720KB になっていたため、
// 並びの変わらない物は容量を 1001 にして頂点属性に切り替える。以降は needsUpdate のときだけ送る。
// 上限が小さい WebGL2 では、収まらない物も同じ方法で切り替える。描画数と見た目は維持する。
const LIMIT = 1000;
/** これより少ない行列は、送り直しても 2KB ほど。頂点属性に替えて 64KB を確保するほうが重い */
const MIN_STATIC = 32;

// 頂点バッファと属性の枠（WebGPU の既定は 8 と 16）。行列は一つのバッファから 4 つの属性を読む。
function hasRoom(mesh) {
	const own = Object.keys(mesh.geometry.attributes).length + (mesh.instanceColor ? 1 : 0);
	return own + 1 <= 8 && own + 4 <= 16;
}

export function fitInstanceBuffers(root, renderer) {
	const backend = renderer?.backend;
	if (!backend) return;
	const gl = backend.gl;
	const capacity = gl ? gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) / (16 * Float32Array.BYTES_PER_ELEMENT) : LIMIT;
	// エレベーターの格子と影は同じ行列を参照する。交換後も一度の書き込みで両方を動かす。
	const buffers = new Map();
	root.traverse(obj => {
		if (!obj.isInstancedMesh) return;
		const matrices = obj.instanceMatrix;
		if (matrices.count > LIMIT) return;
		let replacement = buffers.get(matrices);
		if (!replacement) {
			// 毎コマ動かす物（DynamicDrawUsage）は、属性にしても毎回送る。広げた分だけ増えるので替えない。
			const settled = matrices.usage !== THREE.DynamicDrawUsage && matrices.count >= MIN_STATIC && hasRoom(obj);
			if (matrices.count <= capacity && !settled) return;
			const data = new Float32Array((LIMIT + 1) * 16);
			data.set(matrices.array);
			replacement = new THREE.InstancedBufferAttribute(data, 16).setUsage(matrices.usage);
			buffers.set(matrices, replacement);
		}
		obj.instanceMatrix = replacement;
	});
}
