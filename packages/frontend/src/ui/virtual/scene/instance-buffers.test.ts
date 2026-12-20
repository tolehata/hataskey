/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test } from 'vitest';
import { fitInstanceBuffers } from './instance-buffers.js';

test('WebGL2の16KiBの境界で行列の渡し方だけを変え、縦長の格子と影を同じ行列で動かす', () => {
	const group = new THREE.Group();
	const geometry = new THREE.BoxGeometry();
	const material = new THREE.MeshBasicNodeMaterial();
	const bars = new THREE.InstancedMesh(geometry, material, 282);
	const shadow = new THREE.InstancedMesh(geometry, material, 282);
	const exact = new THREE.InstancedMesh(geometry, material, 256);
	const untouched = exact.instanceMatrix;
	const original = bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	shadow.instanceMatrix = original;
	bars.count = shadow.count = 277;
	const pose = new THREE.Matrix4().makeTranslation(11, 4, 2);
	bars.setMatrixAt(276, pose);
	group.add(bars, shadow, exact);
	const gl = (maxBytes: number) => ({ backend: { gl: { MAX_UNIFORM_BLOCK_SIZE: 35376, getParameter: () => maxBytes } } });
	fitInstanceBuffers(group, { backend: {} });
	fitInstanceBuffers(group, gl(65536));
	assert.equal(bars.instanceMatrix, original);
	fitInstanceBuffers(group, gl(16384));
	assert.equal(exact.instanceMatrix, untouched);
	assert.ok(bars.instanceMatrix.count > 1000);
	assert.equal(bars.count, 277);
	assert.equal(shadow.count, bars.count);
	assert.equal(bars.instanceMatrix.usage, THREE.DynamicDrawUsage);
	assert.equal(bars.instanceMatrix, shadow.instanceMatrix);
	const read = new THREE.Matrix4();
	shadow.getMatrixAt(276, read);
	assert.ok(read.equals(pose));
	bars.setMatrixAt(276, pose.makeRotationZ(0.5));
	shadow.getMatrixAt(276, read);
	assert.ok(Math.abs(pose.elements[0] - read.elements[0]) < 1e-6);
	for (const mesh of [bars, shadow, exact]) mesh.dispose();
	geometry.dispose();
	material.dispose();
});
