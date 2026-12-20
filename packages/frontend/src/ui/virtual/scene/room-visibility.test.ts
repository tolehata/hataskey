/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { createRoomVisibility } from './room-visibility.js';

function simulateShadow(mesh: THREE.Mesh, start: boolean) {
	// この部品の影用コールバックは描画先などの引数を使わない。
	const callback = start ? mesh.onBeforeShadow : mesh.onAfterShadow;
	(callback as () => void)();
}

function furniture(pond = false) {
	const g = new THREE.BufferGeometry();
	// 2F のように部屋を原点から離して組む。各方向に 192 枚、末尾は奇数。
	g.setAttribute('position', new THREE.Float32BufferAttribute([
		-1, 0, -5, 1, 0, -5, 0, 1, -5,
		-1, 0, 5, 1, 0, 5, 0, 1, 5,
	], 3));
	g.setIndex([...Array(192).fill([0, 1, 2]).flat(), ...Array(193).fill([3, 4, 5]).flat()]);
	const mesh = new THREE.Mesh(g);
	mesh.castShadow = true;
	const root = new THREE.Group();
	root.position.set(10, 4, 0);
	const camera = new THREE.PerspectiveCamera(60, 0.5);
	camera.position.copy(root.position);
	const view = createRoomVisibility({ pond });
	view.add(mesh);
	root.add(mesh);
	return { g, mesh, camera, view };
}

for (const system of [THREE.WebGLCoordinateSystem, THREE.WebGPUCoordinateSystem] as const) {
	test(`向きの変更と影の描き直しで、元の索引を失わずに視界を切り替える (${system})`, () => {
		const { g, mesh, view, camera } = furniture();
		camera.coordinateSystem = system;
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
		const index = g.index!;
		view.update(camera);
		const { version } = index;
		const offset = g.drawRange.start;
		expect(offset % 2).toBe(0);
		expect(g.drawRange.count).toBe(192 * 3);
		expect(index.getX(offset)).toBe(0);
		simulateShadow(mesh, true);
		expect(g.drawRange).toEqual({ start: 0, count: 385 * 3 });
		expect(index.getX(192 * 3)).toBe(3);
		simulateShadow(mesh, false);
		expect(index.version).toBe(version);
		expect(g.drawRange.count).toBe(192 * 3);
		// WebGPU は最初にバッファを 32 bit に拡張する。
		index.array = new Uint32Array(index.array);
		camera.rotation.y = Math.PI;
		camera.updateMatrixWorld();
		view.update(camera);
		expect(g.drawRange.count).toBe(193 * 3);
		expect(index.getX(offset)).toBe(3);
		expect(index.updateRanges).toEqual([{ start: offset, count: 580 }]);
		camera.rotation.y = Math.PI / 2;
		camera.updateMatrixWorld();
		view.update(camera);
		expect(g.drawRange.count).toBe(0);
		simulateShadow(mesh, true);
		expect(index.getX(0)).toBe(0);
		expect(g.drawRange.count).toBe(385 * 3);
		// 影の描画で例外が起き、onAfterShadow が呼ばれなかった場合。
		view.update(camera);
		expect(g.drawRange.count).toBe(0);
	});
}

test('書斎の椅子は席順を保ち、影の更新時には両端も描く', () => {
	const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.9, 0.6), new THREE.MeshBasicMaterial(), 4);
	mesh.castShadow = true;
	for (const [i, x] of [0.7, -0.7, 2.1, -2.1].entries()) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -3));
	const camera = new THREE.PerspectiveCamera(60, 0.5);
	const view = createRoomVisibility();
	view.addRow(mesh, 0.15);
	view.update(camera);
	expect(mesh.count).toBe(2);
	simulateShadow(mesh, true);
	expect(mesh.count).toBe(4);
	simulateShadow(mesh, false);
	expect(mesh.count).toBe(2);
	camera.rotation.y = Math.PI;
	camera.updateMatrixWorld();
	view.update(camera);
	expect(mesh.count).toBe(0);
	expect(mesh.instanceMatrix.version).toBe(0);
});

test('遅れて組む鉢植えも含め、風で視界に入る位置は残す', () => {
	const { view, camera } = furniture();
	camera.updateMatrixWorld();
	view.update(camera);
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1, 24, 10));
	mesh.position.set(11.55, 4, -5);
	view.add(mesh, 0.3);
	view.update(camera);
	expect(mesh.geometry.drawRange.count).toBe(24 * 10 * 6);
	mesh.position.x = 25;
	camera.position.x = 12;
	camera.updateMatrixWorld();
	view.update(camera);
	expect(mesh.geometry.drawRange.count).toBe(0);
});

test('静止後の片面の家具だけ裏面を除き、同じ箱を裏から見るときも元の面を使う', () => {
	const vertices = [-1, -1, 0, 1, -1, 0, 0, 1, 0];
	for (const side of [THREE.FrontSide, THREE.DoubleSide]) {
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		g.setIndex(Array(200).fill([0, 1, 2, 0, 2, 1]).flat());
		const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side }));
		mesh.position.x = 3;
		const camera = new THREE.PerspectiveCamera(54, 1);
		const view = createRoomVisibility();
		view.add(mesh);
		for (const z of [5, -5, 5]) {
			camera.position.set(3, 0, z);
			camera.lookAt(mesh.position);
			camera.updateMatrixWorld();
			view.update(camera);
			expect(g.drawRange.count).toBe(1200);
			for (let i = 0; i < 4; i++) view.update(camera);
			const expected = side === THREE.FrontSide ? 600 : 1200;
			expect(g.drawRange.count).toBe(expected);
			expect(g.index!.getX(g.drawRange.start + 1)).toBe(side === THREE.FrontSide && z < 0 ? 2 : 1);
			simulateShadow(mesh, true);
			expect(g.drawRange.count).toBe(1200);
			simulateShadow(mesh, false);
			expect(g.drawRange.count).toBe(expected);
			view.restore();
			expect(g.drawRange.count).toBe(1200);
		}
	}
});

test('池と正面は未転送の範囲を互いに消さず、同じ視点を交互に描いても書き換えない', () => {
	const { g, camera, view, mesh } = furniture(true);
	camera.updateMatrixWorld();
	const mirror = camera.clone();
	mirror.rotation.y = Math.PI;
	mirror.updateMatrixWorld();
	const index = g.index!;
	view.update(camera);
	const front = g.drawRange.start;
	expect(index.getX(front)).toBe(0);
	view.restore();
	view.update(mirror, true);
	const back = g.drawRange.start;
	expect(back).toBeGreaterThan(front);
	expect(index.getX(back)).toBe(3);
	expect(index.updateRanges.map(r => r.start)).toEqual([front, back]);
	simulateShadow(mesh, true);
	expect(g.drawRange.start).toBe(0);
	simulateShadow(mesh, false);
	expect(g.drawRange.start).toBe(back);
	index.clearUpdateRanges();
	const version = index.version;
	for (let frame = 0; frame < 3; frame++) {
		view.restore();
		view.update(camera);
		expect(g.drawRange.start).toBe(front);
		view.restore();
		view.update(mirror, true);
	}
	// 3回目は裏向きの面だけが除かれる。この時も通常画面には影響しない。
	expect(g.drawRange.count).toBe(0);
	view.update(camera);
	expect(g.drawRange.start).toBe(front);
	expect(g.drawRange.count).toBe(576);
	expect(index.version).toBe(version);
});
