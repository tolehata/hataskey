/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test } from 'vitest';
import { TIER_PRESETS } from '../../logic/quality.js';
import { chassis, fleetColors } from './street-cars.js';
import { createStreetPeople } from './street-people.js';

test('近景車のタイヤは路面に接し、遠景でも左右の前照灯と尾灯を分ける', () => {
	for (let variant = 0; variant <= fleetColors.length; variant++) {
		const geometry = chassis(variant, 2);
		const { position, normal, aFinish, aPaint, aWheel } = geometry.attributes;
		const distant = variant === fleetColors.length;
		assert.ok(geometry.index && geometry.index.count / 3 <= (distant ? 100 : 2000));
		assert.equal(aPaint.count, 2);
		assert.equal(aWheel.count, 2);
		const lamps = new Set<number>();
		const tires = new Set<number>();
		for (let i = 0; i < position.count; i++) {
			const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
			assert.ok(Number.isFinite(x + y + z));
			assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.99);
			assert.ok(y >= -0.001);
			const corner = Math.sign(x) * 2 + Math.sign(z);
			if (y < 0.001) tires.add(corner);
			if (Math.abs(x) > 1.5 && Math.abs(z) > 0.3 && Math.sign(x) * aFinish.getY(i) > 1) lamps.add(corner);
		}
		assert.equal(lamps.size, 4);
		if (!distant) assert.equal(tires.size, 4);
		geometry.dispose();
	}
});

test('側窓は左右とも運転席が前にあり、後窓には前面の顔とハンドルを映さない', () => {
	for (let variant = 0; variant < fleetColors.length; variant++) {
		const geometry = chassis(variant, 1);
		const { position, aFinish } = geometry.attributes;
		const panes: { x: number; z: number; u: number }[] = [];
		for (let i = 0; i < position.count; i++) {
			if (aFinish.getX(i) > 1 && Math.abs(aFinish.getW(i) - 95 / 128) < 1e-5) {
				panes.push({ x: position.getX(i), z: position.getZ(i), u: aFinish.getZ(i) });
			}
		}
		const centre = panes.filter(p => Math.abs(p.z) < 0.01).sort((a, b) => a.x - b.x);
		assert.equal(centre.length, 2);
		assert.ok(Math.abs(centre[0].u - centre[1].u) > 0.2);
		// 柱の左右で頂点の位置が重なる。幅の広いバンでも側窓の中央の帯だけを調べる。
		const outer = Math.max(...panes.map(p => Math.abs(p.z)));
		for (const sign of [-1, 1]) {
			const side = panes.filter(p => p.z * sign > outer - 0.04).sort((a, b) => a.x - b.x);
			assert.ok(side.length >= 3);
			assert.ok(side[0].u < side[side.length - 1].u);
		}
		geometry.dispose();
	}
});

test('夜市の歩行者は靴底が浮かず、手前の街灯とぶつからない', () => {
	const root = new THREE.Group();
	const people = createStreetPeople(root, TIER_PRESETS.high);
	const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 8000);
	camera.position.set(23, -67, -115);
	camera.lookAt(31.25, -69, -118.6);
	camera.updateMatrixWorld(true);
	const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
	const view = new THREE.Frustum().setFromProjectionMatrix(matrix, camera.coordinateSystem);
	const mesh = root.getObjectByName('HATARIA / pedestrians');
	assert.ok(mesh instanceof THREE.Mesh);
	const { index, attributes, drawRange } = mesh.geometry;
	assert.ok(index);
	const p = attributes.position;
	let closest = Infinity;
	for (const t of [0, 10, 91, 92, 93, 94, 95, 96]) {
		people(camera, view, t, 0, () => {});
		assert.ok(drawRange.count > 0 && drawRange.count <= index.count);
		let ground = Infinity;
		for (let i = 0; i < drawRange.count; i++) {
			const j = index.getX(i);
			const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
			ground = Math.min(ground, y);
			closest = Math.min(closest, (x - 31.25) ** 2 + (z + 118.6) ** 2);
		}
		assert.ok(Math.abs(ground + 70) < 0.001);
	}
	assert.ok(closest > 0.113 ** 2 && closest < 1);
	mesh.geometry.dispose();
	mesh.material.dispose();
});
