/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { cityVisibility, showCityPass } from './city-visibility.js';

// 手前・背後・鏡像だけに映る頭上の壁。単一メッシュのまま三つの街区を切り替える。
function sample() {
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute([
		-1, 1, -10, 1, 1, -10, 0, 3, -10,
		1, 1, 10, -1, 1, 10, 0, 3, 10,
		-1, 6, -10, 1, 6, -10, 0, 8, -10,
	], 3));
	g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
	return new THREE.Mesh(g, new THREE.MeshBasicMaterial());
}

test('WebGPU が初回描画で索引を32ビット化した後も、振り返りと再表示で正しい壁だけが残る', () => {
	const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 100);
	camera.position.y = 2;
	const mesh = sample();
	const draw = cityVisibility([mesh], 2);
	const index = mesh.geometry.index;
	if (!index) throw new Error('missing index');
	const visible = () => Array.from(index.array.slice(0, mesh.geometry.drawRange.count));
	draw(camera);
	expect(visible()).toEqual([0, 1, 2]);
	const version = index.version;
	draw(camera);
	expect(index.version).toBe(version);
	index.array = new Uint32Array(index.array);
	camera.rotation.y = Math.PI;
	draw(camera);
	expect(visible()).toEqual([3, 4, 5]);
	mesh.visible = false;
	camera.rotation.y = 0;
	draw(camera);
	mesh.visible = true;
	draw(camera);
	expect(visible()).toEqual([0, 1, 2]);
});

test('画角を続けて広げるときは未転送の面から更新し、範囲を狭めるだけなら転送しない', () => {
	const geometry = new THREE.BufferGeometry();
	const vertices = [0, 4, 8].flatMap(x => [x - 1, 0, -10, x + 1, 0, -10, x, 2, -10]);
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
	geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
	const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
	const draw = cityVisibility([mesh], 2);
	const index = geometry.index;
	if (!index) throw new Error('missing index');
	const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 100);
	const observe = (fov: number) => {
		camera.fov = fov;
		camera.updateProjectionMatrix();
		draw(camera);
		return geometry.drawRange.count;
	};
	expect(observe(20)).toBe(3);
	index.clearUpdateRanges();
	index.array = new Uint32Array(index.array);
	expect(observe(40)).toBe(6);
	expect(index.updateRanges).toEqual([{ start: 2, count: 4 }]);
	expect(observe(75)).toBe(9);
	expect(index.updateRanges).toEqual([{ start: 2, count: 7 }]);
	expect(Array.from(index.array)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
	index.clearUpdateRanges();
	const version = index.version;
	expect(observe(20)).toBe(3);
	expect(index.version).toBe(version);
});

test('下向きの画角に水面だけが入るときも反射に必要な建物を描く', () => {
	const camera = new THREE.PerspectiveCamera(18, 1, 0.1, 100);
	camera.position.y = 2;
	camera.lookAt(0, -7, -10);
	const regular = sample(), pond = sample();
	cityVisibility([regular], 2)(camera);
	cityVisibility([pond], 2, true)(camera);
	expect(regular.geometry.drawRange.count).toBe(0);
	expect(pond.geometry.drawRange.count).toBe(3);
	expect(pond.geometry.index?.getX(0)).toBe(6);
});

test('角を落とした棟は両軸とも背後の時だけ裏面と判定する', () => {
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, -1, 0, 2, 0], 3));
	g.setIndex([0, 1, 2, 0, 2, 1]);
	const draw = cityVisibility([new THREE.Mesh(g, new THREE.MeshBasicMaterial())], 5);
	const camera = new THREE.PerspectiveCamera(45);
	const visible = (x: number, z: number) => {
		camera.position.set(x, 1, z);
		camera.lookAt(0, 1, 0);
		draw(camera);
		return Array.from(g.index!.array.slice(0, g.drawRange.count));
	};
	expect(visible(5, 5)).toEqual([0, 1, 2]);
	expect(visible(-5, -5)).toEqual([0, 2, 1]);
	expect(visible(-5, 6)).toHaveLength(6);
});

test('反射にしか映らない面を通常画面から外し、カメラが動くまで再転送しない', () => {
	const camera = new THREE.PerspectiveCamera(18, 1, 0.1, 100);
	camera.position.y = 2;
	camera.lookAt(0, -7, -10);
	const mesh = sample();
	const passes: { geometry: THREE.BufferGeometry; start: number; total: number; front: number }[] = [];
	const draw = cityVisibility([mesh], 2, true, passes);
	draw(camera);
	const index = mesh.geometry.index!;
	const { version } = index;
	expect(mesh.geometry.drawRange.count).toBe(0);
	showCityPass(passes, true);
	expect(mesh.geometry.drawRange.count).toBe(3);
	expect(index.getX(mesh.geometry.drawRange.start)).toBe(6);
	showCityPass(passes, false);
	draw(camera);
	expect(index.version).toBe(version);
	expect(mesh.geometry.drawRange.count).toBe(0);
	camera.lookAt(0, 2, -10);
	draw(camera);
	expect(index.getX(0)).toBe(0);
	expect(mesh.geometry.drawRange.count).toBe(3);
	showCityPass(passes, true);
	expect(mesh.geometry.drawRange.count).toBe(0);
	showCityPass(passes, false);
	expect(mesh.geometry.drawRange.count).toBe(3);
});
