/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { createTerraceVisibility } from './terrace-visibility.js';

test('翼棟の隙間、鏡像だけの細部、元から隠れていた部品を区別する', () => {
	const room = new THREE.Group();
	const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
	wall.setMatrixAt(0, new THREE.Matrix4().makeTranslation(9, 0, -8));
	wall.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-9, 0, -8));
	const stems = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 1);
	stems.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -5));
	stems.material.userData.pondDetail = true;
	const hidden = new THREE.Mesh(new THREE.PlaneGeometry());
	hidden.visible = false;
	room.add(wall, stems, hidden);
	const view = createTerraceVisibility(room);
	const camera = new THREE.PerspectiveCamera(48, 0.45);
	view.hide(camera, { mirror: true, omitFineDetail: true });
	expect([wall.visible, stems.visible, hidden.visible]).toEqual([false, false, false]);
	view.restore();
	expect([wall.visible, stems.visible, hidden.visible]).toEqual([true, true, false]);
	view.hide(camera);
	expect(stems.visible).toBe(true);
	view.restore();
	room.scale.x = 0.15;
	view.hide(camera);
	expect(wall.visible).toBe(true);
	view.restore();
});

test('葉が横に広がって視界に入る範囲は残す', () => {
	const room = new THREE.Group();
	const g = new THREE.PlaneGeometry(1, 0.2);
	g.setAttribute('aStem', new THREE.InstancedBufferAttribute(new Float32Array([2, 0, -5]), 3));
	const leaf = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), 1);
	leaf.setMatrixAt(0, new THREE.Matrix4().makeTranslation(2, 0, -5));
	room.add(leaf);
	const view = createTerraceVisibility(room);
	const camera = new THREE.PerspectiveCamera(45, 0.5);
	view.hide(camera);
	expect(leaf.visible).toBe(true);
	const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
	expect(frustum.intersectsObject(leaf)).toBe(true);
	view.restore();
	camera.position.x = -4;
	camera.updateMatrixWorld();
	view.hide(camera);
	expect(leaf.visible).toBe(false);
	view.restore();
});

test('回転や負の倍率のある偏った形も、箱の八隅を変換したときと同じ範囲で見える', () => {
	const room = new THREE.Group();
	const g = new THREE.BoxGeometry(0.64, 0.98, 2.2).translate(0.85, -0.27, 0.63);
	g.computeBoundingBox();
	const panels = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), 4);
	const transform = new THREE.Matrix4();
	const boxes = Array.from({ length: panels.count }, (_, i) => {
		transform.compose(
			new THREE.Vector3(-9 + 6 * i, i - 2, -5 - i),
			new THREE.Quaternion().setFromEuler(new THREE.Euler(0.29 * i, 0.67 * i, -0.17 * i)),
			new THREE.Vector3(i % 2 ? 0.73 : -0.61, 1.24, i % 2 ? -1.8 : 1.25),
		);
		panels.setMatrixAt(i, transform);
		panels.getMatrixAt(i, transform);
		return g.boundingBox!.clone().applyMatrix4(transform);
	});
	room.add(panels);
	const view = createTerraceVisibility(room);
	const camera = new THREE.PerspectiveCamera(38, 0.28);
	const frustum = new THREE.Frustum();
	const expected = new Set<boolean>();
	for (let i = -60; i <= 60; i++) {
		camera.position.x = i / 4;
		camera.updateMatrixWorld();
		frustum.setFromProjectionMatrix(transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
		const visible = boxes.some(box => frustum.intersectsBox(box));
		expected.add(visible);
		view.hide(camera, { mirror: i % 2 === 0 });
		expect(panels.visible).toBe(visible);
		view.restore();
		expect(panels.visible).toBe(true);
	}
	expect(expected.size).toBe(2);
});
