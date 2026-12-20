/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createRoomVisibility } from '../room-visibility.js';

// 左右の翼棟と奥の回廊は同じ素材でつながっている。全体の外接球はカメラを
// 含むため、狭い縦画面では建物・植栽の区画ごとに一度だけ外接箱を作っておく。
function instanceCells(mesh) {
	const g = mesh.geometry;
	if (!g.boundingBox) g.computeBoundingBox();
	const foliage = g.hasAttribute('aStem');
	const box = new THREE.Box3();
	const center = g.boundingBox.getCenter(new THREE.Vector3());
	const half = g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
	const matrix = new THREE.Matrix4();
	const cells = new Map();
	for (let i = 0; i < mesh.count; i++) {
		mesh.getMatrixAt(i, matrix);
		const e = matrix.elements;
		const key = Math.floor(e[12] * 1.6) + 128 * (Math.floor(e[14] * 1.6) + 128 * Math.floor(e[13]));
		let cell = cells.get(key);
		if (!cell) {
			cell = new THREE.Box3();
			cells.set(key, cell);
		}
		// 同じ形を数万枚並べるので、箱の八隅ではなく中心と半径を変換する。
		// 線形部分の絶対値で半径を写すと、回転や負の倍率を含めて八隅と同じ外接箱になる。
		const x = e[0] * center.x + e[4] * center.y + e[8] * center.z + e[12];
		const y = e[1] * center.x + e[5] * center.y + e[9] * center.z + e[13];
		const z = e[2] * center.x + e[6] * center.y + e[10] * center.z + e[14];
		const rx = Math.abs(e[0]) * half.x + Math.abs(e[4]) * half.y + Math.abs(e[8]) * half.z;
		const ry = Math.abs(e[1]) * half.x + Math.abs(e[5]) * half.y + Math.abs(e[9]) * half.z;
		const rz = Math.abs(e[2]) * half.x + Math.abs(e[6]) * half.y + Math.abs(e[10]) * half.z;
		box.min.set(x - rx, y - ry, z - rz);
		box.max.set(x + rx, y + ry, z + rz);
		if (foliage) {
			// 付け根を中心に横 1.23×2.34 倍、縦・奥行き 1.23 倍まで伸び、風で横に 0.112 倍揺れる。
			const dx = Math.max(e[12] - box.min.x, box.max.x - e[12]);
			const dy = Math.max(e[13] - box.min.y, box.max.y - e[13]);
			const dz = Math.max(e[14] - box.min.z, box.max.z - e[14]);
			const sway = 0.113 * Math.sqrt(dx * dx + dy * dy + dz * dz);
			box.min.set(e[12] - dx * 2.88 - sway, e[13] - dy * 1.23, e[14] - dz * 1.23 - sway * 0.37);
			box.max.set(e[12] + dx * 2.88 + sway, e[13] + dy * 1.23, e[14] + dz * 1.23 + sway * 0.37);
		}
		cell.union(box);
	}
	const bounds = Array.from(cells.values());
	if (foliage && bounds.length) {
		// 最初の描画が小葉を減らした鏡像でも、Three の球判定は風を含む全数で行う。
		box.makeEmpty();
		for (const cell of bounds) box.union(cell);
		mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
	}
	return bounds;
}

export function createTerraceVisibility(root) {
	const batches = [];
	const surfaces = createRoomVisibility({ pond: true });
	root.traverse(mesh => {
		if (!mesh.isMesh || mesh.isSkinnedMesh || (mesh.material.positionNode && !mesh.geometry.hasAttribute('aStem'))) return;
		if (!mesh.isInstancedMesh) {
			surfaces.add(mesh);
			return;
		}
		const cells = instanceCells(mesh);
		if (cells.length) batches.push({ mesh, cells, main: {}, reflection: {} });
	});
	const view = new THREE.Matrix4();
	const local = new THREE.Matrix4();
	const frustum = new THREE.Frustum();
	const hidden = [];
	function hide(camera, { mirror = false, omitFineDetail = false } = {}) {
		root.updateWorldMatrix(true, true);
		surfaces.update(camera, mirror);
		view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		for (const batch of batches) {
			const { mesh, cells } = batch;
			if (!mesh.visible) continue;
			const cached = mirror ? batch.reflection : batch.main;
			const omit = omitFineDetail && mesh.material.userData.pondDetail;
			if (!omit) {
				// 静止して読んでいる間は再判定しない。画面回転による花壇の伸縮も検出する。
				local.multiplyMatrices(view, mesh.matrixWorld);
				if (cached.system !== camera.coordinateSystem || !cached.matrix?.equals(local)) {
					(cached.matrix ??= new THREE.Matrix4()).copy(local);
					cached.system = camera.coordinateSystem;
					frustum.setFromProjectionMatrix(local, camera.coordinateSystem);
					cached.visible = cells.some(box => frustum.intersectsBox(box));
				}
			}
			if (omit || !cached.visible) {
				hidden.push(mesh);
				mesh.visible = false;
			}
		}
	}
	function restore() {
		surfaces.restore();
		for (const mesh of hidden) mesh.visible = true;
		hidden.length = 0;
	}
	return { hide, restore };
}
