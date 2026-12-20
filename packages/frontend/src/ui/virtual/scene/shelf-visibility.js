/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 本棚を区画で判定する。机の本は先頭に固定、画面に入る棚だけをその後に詰めて一度で描く。
// 置き方・色・装丁は同じ順に移し、画角が区画の境を越えたときだけ GPU へ再送する。
export function shelfVisibility(books, attributes, sections) {
	const cameraSpace = new THREE.Matrix4();
	const pv = new THREE.Matrix4();
	const lastPV = new THREE.Matrix4();
	const frustum = new THREE.Frustum();
	const deskCount = sections[0].start;
	// r180 の DynamicDrawUsage は値の変更がなくても転送する。境界を越えたときの
	// needsUpdate だけで更新し、静止中は帯域を使わないようにする。
	const buffers = [books.instanceMatrix, ...attributes].map(buffer => ({ buffer, original: buffer.array.slice() }));
	// 切り替え時も全区画が含まれる範囲を維持する。
	books.computeBoundingSphere();
	const visible = sections.map(() => true);
	return camera => {
		if (!camera?.isCamera) return;
		camera.updateMatrixWorld();
		pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		if (lastPV.equals(pv)) return;
		lastPV.copy(pv);
		books.updateWorldMatrix(true, false);
		cameraSpace.multiplyMatrices(pv, books.matrixWorld);
		frustum.setFromProjectionMatrix(cameraSpace, camera.coordinateSystem);
		let changed = false;
		for (let i = 0; i < sections.length; i++) {
			const show = frustum.intersectsBox(sections[i].bounds);
			if (visible[i] !== show) changed = true;
			visible[i] = show;
		}
		if (!changed) return;
		let dest = deskCount;
		for (let i = 0; i < sections.length; i++) {
			if (!visible[i]) continue;
			const { start, end } = sections[i];
			for (const { buffer, original } of buffers) {
				const n = buffer.itemSize;
				buffer.array.set(original.subarray(start * n, end * n), dest * n);
			}
			dest += end - start;
		}
		books.count = dest;
		if (dest > deskCount) {
			for (const { buffer } of buffers) {
				buffer.clearUpdateRanges();
				buffer.addUpdateRange(deskCount * buffer.itemSize, (dest - deskCount) * buffer.itemSize);
				buffer.needsUpdate = true;
			}
		}
	};
}
