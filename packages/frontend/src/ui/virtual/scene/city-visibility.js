/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 静止した街だけを対象にする。壁一枚の判定を毎フレーム繰り返さず、
// 同じ街区の同じ方向を向いた面をまとめる。斜面と曲面は両側に残す。
function partition(mesh, scale, passes) {
	const { geometry } = mesh;
	const { index, attributes: { position } } = geometry;
	const ids = index.array;
	const cells = new Map();
	const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
	const normal = new THREE.Vector3();
	for (let i = 0; i < ids.length; i += 3) {
		a.fromBufferAttribute(position, ids[i]);
		b.fromBufferAttribute(position, ids[i + 1]);
		c.fromBufferAttribute(position, ids[i + 2]);
		const x = (a.x + b.x + c.x) / 3;
		const y = (a.y + b.y + c.y) / 3;
		const z = (a.z + b.z + c.z) / 3;
		const span = scale * (Math.max(Math.abs(x), Math.abs(z)) > 340 ? 4 : 1);
		// 1辺1024区画。衝突しても外接箱が広がるだけで面は欠けない。
		const key = Math.floor(x / span) + 1024 * (Math.floor(z / span) +
			1024 * (Math.floor(y / (span * 2)) + (span === scale ? 0 : 1024)));
		let cell = cells.get(key);
		if (!cell) {
			cell = { box: new THREE.Box3(), parts: [], used: 0, mask: -1, offset: 0 };
			cells.set(key, cell);
		}
		cell.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
		let side = 0;
		if (mesh.material.side === THREE.FrontSide) {
			normal.crossVectors(b.sub(a), c.sub(a));
			if (!normal.y && !normal.z) side = normal.x > 0 ? 1 : 2;
			else if (!normal.x && !normal.z) side = normal.y > 0 ? 3 : 4;
			else if (!normal.x && !normal.y) side = normal.z > 0 ? 5 : 6;
			// 面取りした外壁も、X と Z の両方で裏に回ったときだけ省ける。
			// 壁の傾きを動かす必要はなく、街区ごとに同じ象限をまとめる。
			else if (!normal.y) side = 7 + (normal.x < 0 ? 1 : 0) + (normal.z < 0 ? 2 : 0);
		}
		cell.used |= 1 << side;
		(cell.parts[side] ??= []).push(ids[i], ids[i + 1], ids[i + 2]);
	}
	const blocks = Array.from(cells.values());
	// 通りを進む方向の先を配列の先頭へ。視野から外れていく手前の店を末尾だけで更新できる。
	if (mesh.userData.visibilityCell) blocks.sort((a, b) => b.box.min.x - a.box.min.x);
	const ordered = new ids.constructor(ids.length);
	let start = 0;
	for (const block of blocks) {
		block.box.expandByScalar(0.35);
		block.parts = block.parts.map(part => {
			ordered.set(part, start);
			start += part.length;
			return ordered.subarray(start - part.length, start);
		});
	}

	// 水面と通常画面で同じ頂点を使う。両方で見える街区を中央に並べると、
	// 反射のたびに配列を作り直さず、描画範囲の変更だけで済む。
	const span = passes && { geometry, front: 0, start: 0, total: 0 };
	if (span) passes.push(span);
	function append(block, n) {
		const { parts, mask } = block;
		for (let j = 0; j < parts.length; j++) {
			if (parts[j] && (mask & (1 << j))) {
				// WebGPU は初回描画で Uint16 の配列を Uint32 に差し替える。
				index.array.set(parts[j], n);
				n += parts[j].length;
			}
		}
		return n;
	}
	let divided = false;
	return (view, reflection, eye) => {
		const split = !!(span && reflection);
		let first = divided !== split ? 0 : blocks.length;
		divided = split;
		for (let i = 0; i < blocks.length; i++) {
			const block = blocks[i];
			const { box: { min, max }, box } = block;
			let mask = 0;
			const front = view.intersectsBox(box);
			const mirrored = reflection && (split || !front) && max.y > 0 && reflection.intersectsBox(box);
			if (front || mirrored) {
				mask = 1;
				if (eye.x >= min.x) mask |= 2;
				if (eye.x <= max.x) mask |= 4;
				if (eye.y >= min.y) mask |= 8;
				if ((reflection ? -eye.y : eye.y) <= max.y) mask |= 16;
				if (eye.z >= min.z) mask |= 32;
				if (eye.z <= max.z) mask |= 64;
				if (block.used >= 128) {
					if (mask & (2 | 32)) mask |= 1 << 7;
					if (mask & (4 | 32)) mask |= 1 << 8;
					if (mask & (2 | 64)) mask |= 1 << 9;
					if (mask & (4 | 64)) mask |= 1 << 10;
				}
			}
			mask &= block.used;
			const pass = split && mirrored ? (front ? 1 : 2) : 0;
			if (mask !== block.mask || (mask && pass !== block.pass)) {
				first = Math.min(first, i);
				block.mask = mask;
				block.pass = pass;
			}
		}
		if (first === blocks.length) return;
		const start = split ? 0 : blocks[first].offset;
		let n = start;
		if (split) {
			for (const block of blocks) if (block.mask && block.pass === 0) n = append(block, n);
			span.start = n;
			for (const block of blocks) if (block.mask && block.pass === 1) n = append(block, n);
			span.front = n;
			for (const block of blocks) if (block.mask && block.pass === 2) n = append(block, n);
			span.total = n;
		} else {
			for (let i = first; i < blocks.length; i++) {
				const block = blocks[i];
				block.offset = n;
				if (block.mask) n = append(block, n);
			}
			if (span) {
				span.start = 0;
				span.front = span.total = n;
			}
		}
		geometry.setDrawRange(0, split ? span.front : n);
		if (n === start) return;
		// 直前に画面外で描かれず、未転送の範囲が残っている時はそれも含める。
		const pending = index.updateRanges[0]?.start ?? start;
		const begin = Math.min(pending, start) & ~1;
		index.clearUpdateRanges();
		index.addUpdateRange(begin, Math.min(n + n % 2, index.count) - begin);
		index.needsUpdate = true;
	};
}

/** @typedef {{geometry: THREE.BufferGeometry, start: number, total: number, front: number}} CityPass */

/** @param {CityPass[]} passes */
export function showCityPass(passes, mirror) {
	for (const { geometry, start, total, front } of passes) {
		if (mirror) geometry.setDrawRange(start, total - start);
		else geometry.setDrawRange(0, front);
	}
}

// 建物の頂点はワールド座標で固定。水面が描かれる範囲では y=0 に映る面も含める。
// 頂点・法線・描画回数はそのまま、見える区画が変わった時だけ索引の先頭を更新する。
/** @param {CityPass[] | null} [passes] */
export function cityVisibility(meshes, scale, pond = false, passes = null) {
	const batches = meshes.map(mesh => ({ mesh, draw: partition(mesh, mesh.userData.visibilityCell ?? scale, passes), active: false }));
	const matrix = new THREE.Matrix4(), previous = new THREE.Matrix4().multiplyScalar(0);
	const view = new THREE.Frustum(), reflection = new THREE.Frustum();
	const eye = new THREE.Vector3();
	return camera => {
		camera.updateWorldMatrix(true, false);
		matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		const moved = !previous.equals(matrix);
		if (!moved && batches.every(batch => batch.active === batch.mesh.visible)) return;
		previous.copy(matrix);
		eye.setFromMatrixPosition(camera.matrixWorld);
		view.setFromProjectionMatrix(matrix, camera.coordinateSystem);
		const reflect = pond && eye.y > 0 && eye.lengthSq() < 120 ** 2;
		if (reflect) {
			for (let i = 4; i < 8; i++) matrix.elements[i] *= -1;
			reflection.setFromProjectionMatrix(matrix, camera.coordinateSystem);
		}
		for (const batch of batches) {
			if (batch.mesh.visible && (moved || !batch.active)) batch.draw(view, reflect && reflection, eye);
			batch.active = batch.mesh.visible;
		}
	};
}
