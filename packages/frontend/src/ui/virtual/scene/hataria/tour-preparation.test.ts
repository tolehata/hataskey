/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test } from 'vitest';
import { createTourPreparation } from './tour-preparation.js';

function route() {
	const scene = new THREE.Scene();
	const street = new THREE.Group();
	const lamp = new THREE.PointLight();
	const city = new THREE.Mesh();
	city.layers.enable(2);
	const car = new THREE.Mesh();
	const crowd = new THREE.Mesh();
	street.visible = car.visible = false;
	crowd.frustumCulled = false;
	street.add(car, crowd);
	scene.add(city, lamp, street);

	const visible = () => {
		const list: THREE.Object3D[] = [];
		scene.traverseVisible(obj => {
			if (obj.layers.isEnabled(0) && (obj instanceof THREE.Mesh || obj instanceof THREE.Light)) list.push(obj);
		});
		return list;
	};
	const restored = () => {
		assert.deepEqual(visible(), [city, lamp]);
		assert.equal(city.layers.mask, 5);
		assert.equal(street.visible, false);
		assert.equal(car.visible, false);
		assert.equal(car.frustumCulled, true);
		assert.equal(crowd.frustumCulled, false);
		assert.equal(crowd.layers.mask, 1);
	};
	return { scene, lamp, car, crowd, visible, restored };
}

test('周回の準備は一つずつ。完了待ちの間も元の景色が残り、周回を中断すると次を送らない', async () => {
	const { scene, lamp, car, crowd, visible, restored } = route();
	const calls: THREE.Object3D[][] = [];
	let resume!: () => void;
	const blocked = new Promise<void>(resolve => { resume = resolve; });
	const step = createTourPreparation(scene, () => {
		calls.push(visible());
		return blocked;
	}, [car, crowd].values());

	step(1000, null);
	step(1000, 35000);
	step(200, 200);
	assert.equal(calls.length, 0);
	step(500, 700);
	restored();
	step(1200, 1900);
	assert.deepEqual(calls, [[lamp, car]]);
	resume();
	await blocked;
	step(1000, null);
	assert.equal(calls.length, 1);
	step(700, 700);
	restored();
	await blocked;
	step(700, 1400);
	assert.deepEqual(calls, [[lamp, car], [lamp, crowd]]);
});

test('周回の先読みで同期例外やリンク失敗が起きても表示を戻して再試行しない', async () => {
	for (const fail of [() => { throw new Error('compile'); }, () => Promise.reject(new Error('link'))]) {
		const { scene, car, crowd, restored } = route();
		let calls = 0;
		const step = createTourPreparation(scene, () => {
			calls++;
			return fail();
		}, [car, crowd].values());
		step(900, 900);
		restored();
		await Promise.resolve();
		step(900, 1800);
		assert.equal(calls, 1);
		restored();
	}
});
