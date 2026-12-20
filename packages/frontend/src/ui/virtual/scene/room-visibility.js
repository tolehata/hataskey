/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 家具や植栽は素材ごとに一つにまとめてある。頂点・素材・描画回数は増やさず、
// 元の順序で連続した小区間だけを選ぶ。動く物やほかと形を共有する物は登録しない。
export function createRoomVisibility({ pond = false } = {}) {
	const cache = () => ({ batches: [], previous: new THREE.Matrix4(), changed: true, system: null, still: 0 });
	const main = cache();
	const mirror = pond ? cache() : null;
	let active = main;
	const rows = [];
	const projection = new THREE.Matrix4();
	const local = new THREE.Matrix4();
	const frustum = new THREE.Frustum();
	const point = new THREE.Vector3();
	const eye = new THREE.Vector3();
	const inverse = new THREE.Matrix4();
	const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), face = a.clone();

	function add(mesh, margin = 0) {
		const g = mesh.geometry;
		const source = g.index?.array;
		if (!source || source.length < 384 * 3 || g.drawRange.count !== Infinity) return false;
		// 影を更新するときは画面外の物も影を落とす。元の索引と視界用の索引を同じ
		// バッファに並べ、影の度に GPU への再転送やバッファの交換をしない。
		const total = source.length;
		const offset = total + total % 2;
		const data = new source.constructor(offset * (pond ? 3 : 2));
		data.set(source);
		const index = new THREE.BufferAttribute(data, 1);
		const blocks = [];
		const pos = g.attributes.position;
		// 細い灯具や葉の塊をまたがない単位で切り、大きな部屋では判定数を抑える。
		const chunk = (total > 36000 ? 24 : 12) * 3;
		for (let i = 0; i < source.length; i += chunk) {
			const end = Math.min(i + chunk, source.length);
			const box = new THREE.Box3();
			for (let j = i; j < end; j++) box.expandByPoint(point.fromBufferAttribute(pos, source[j]));
			box.expandByScalar(margin + 0.001);
			blocks.push({ box, start: i, end, inside: 0 });
		}
		g.setIndex(index);
		g.setDrawRange(0, total);
		// 変形する葉、揺れる灯具、両面の板は箱で判定する。静止した片面の家具は、
		// 視点が止まってから一度だけ、画面に向いた三角形に絞れる。
		const mat = mesh.material;
		const solid = !margin && mat.side === THREE.FrontSide && !mat.positionNode && !mat.displacementMap &&
			!mesh.isSkinnedMesh && !mesh.isInstancedMesh && !g.morphAttributes.position;
		const batch = { mesh, blocks, index, offset, total, count: 0, solid, refined: false, bit: 1 };
		main.batches.push(batch);
		// 反射は同じ頂点と区画を参照する。索引だけ別の範囲へ詰めれば交互の描画で再転送しない。
		const reflection = mirror && { ...batch, bit: 2, offset: 2 * offset };
		if (reflection) {
			mirror.batches.push(reflection);
			mirror.changed = true;
		}
		// 影のカメラだけ全体を使う。影のコマでも正面は通常と同じ量で済む。
		mesh.onBeforeShadow = () => g.setDrawRange(0, total);
		mesh.onAfterShadow = () => drawVisible(active === mirror ? reflection : batch);
		main.changed = true;
		return true;
	}

	function drawVisible({ mesh, count, total, offset }) {
		mesh.geometry.setDrawRange(count === total ? 0 : offset, count);
	}

	function upload({ index, offset, count }) {
		// 反射が隠れて未転送のときは、その更新を通常画面の変更で消さない。
		const length = count + count % 2;
		const pending = index.updateRanges.find(range => range.start === offset);
		if (pending) pending.count = length;
		else index.addUpdateRange(offset, length);
		index.needsUpdate = true;
	}

	function select(batch) {
		let dirty = batch.refined;
		batch.refined = false;
		for (const block of batch.blocks) {
			const inside = frustum.intersectsBox(block.box) ? batch.bit : 0;
			if (inside !== (block.inside & batch.bit)) {
				dirty = true;
				block.inside ^= batch.bit;
			}
		}
		if (!dirty) return;
		// WebGPU では初回に Uint32 に変わることがあるので、現在の配列を参照する。
		const { blocks, index, offset } = batch;
		let n = 0;
		for (const block of blocks) {
			if (!(block.inside & batch.bit)) continue;
			index.array.copyWithin(offset + n, block.start, block.end);
			n += block.end - block.start;
		}
		batch.count = n;
		if (n && n < batch.total) upload(batch);
	}

	// 元の索引は前半に残す。陰影用の全景や次の視点で、手前を向いた面を復元できる。
	function refine(batch, camera) {
		if (!batch.solid || !batch.count || batch.refined) return;
		const { mesh, index, total, offset } = batch;
		const vertices = mesh.geometry.attributes.position;
		const ids = index.array;
		eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
		const start = batch.count === total ? 0 : offset;
		const end = start + batch.count;
		let count = 0;
		for (let i = start; i < end; i += 3) {
			a.fromBufferAttribute(vertices, ids[i]);
			b.fromBufferAttribute(vertices, ids[i + 1]).sub(a);
			c.fromBufferAttribute(vertices, ids[i + 2]).sub(a);
			face.crossVectors(b, c);
			// ちょうど縁を向く面は浮動小数点の丸めを考慮して残す。
			if (face.dot(eye) - face.dot(a) < -0.00001 * face.manhattanLength()) continue;
			ids[offset + count++] = ids[i];
			ids[offset + count++] = ids[i + 1];
			ids[offset + count++] = ids[i + 2];
		}
		if (count === batch.count) return;
		batch.refined = true;
		batch.count = count;
		if (count) upload(batch);
	}

	// 書斎の椅子は中央から両端の順で並ぶ。最後に見える席より後ろは
	// 行列を書き換えず count だけで省ける。椅子を引ける幅も含めておく。
	function addRow(mesh, travel) {
		const g = mesh.geometry;
		if (!g.boundingBox) g.computeBoundingBox();
		const matrix = new THREE.Matrix4();
		const boxes = [];
		for (let i = 0; i < mesh.count; i++) {
			mesh.getMatrixAt(i, matrix);
			const box = g.boundingBox.clone().applyMatrix4(matrix);
			box.max.z += travel;
			boxes.push(box);
		}
		const row = { mesh, boxes, count: boxes.length };
		rows.push(row);
		mesh.onBeforeShadow = () => { mesh.count = boxes.length; };
		mesh.onAfterShadow = () => { mesh.count = row.count; };
		main.changed = true;
	}

	function update(camera, reflected = false) {
		active = reflected && mirror ? mirror : main;
		const { batches, previous } = active;
		projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		if (active.changed || !projection.equals(previous) || active.system !== camera.coordinateSystem) {
			for (const batch of batches) {
				batch.mesh.updateWorldMatrix(true, false);
				local.multiplyMatrices(projection, batch.mesh.matrixWorld);
				frustum.setFromProjectionMatrix(local, camera.coordinateSystem);
				select(batch);
			}
			if (active === main) for (const row of rows) {
				row.mesh.updateWorldMatrix(true, false);
				local.multiplyMatrices(projection, row.mesh.matrixWorld);
				frustum.setFromProjectionMatrix(local, camera.coordinateSystem);
				let n = row.boxes.length;
				while (n && !frustum.intersectsBox(row.boxes[n - 1])) n--;
				row.count = n;
			}
			previous.copy(projection);
			active.system = camera.coordinateSystem;
			active.changed = false;
			active.still = 0;
		} else if (active.still < 3 && ++active.still === 3 && camera.isPerspectiveCamera) {
			for (const batch of batches) refine(batch, camera);
		}
		// 描画が中断されて onAfterShadow が呼ばれなくても次のコマに持ち越さない。
		for (const batch of batches) drawVisible(batch);
		if (active === main) for (const row of rows) row.mesh.count = row.count;
	}
	function restore() {
		active = main;
		for (const { mesh, total } of main.batches) mesh.geometry.setDrawRange(0, total);
		for (const { mesh, boxes } of rows) mesh.count = boxes.length;
	}
	return { add, addRow, update, restore };
}
