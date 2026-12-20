/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test, vi } from 'vitest';
import { layoutHatariaLabels } from '../../logic/hataria-labels.js';
import { TIER_PRESETS } from '../../logic/quality.js';
import { sampleSky } from '../../logic/time-of-day.js';
import { createCameraRig } from '../camera-rig.js';
import { createOptics } from './optics.js';
import { buildHataria, createHataria } from './index.js';

test('屋上を作り直すたびに、接触影のノイズテクスチャをその回の分だけ解放する', () => {
	const dispose = vi.spyOn(THREE.DataTexture.prototype, 'dispose');
	try {
		const renderer = { backend: { isWebGPUBackend: true } };
		const camera = new THREE.PerspectiveCamera();
		const released = () => dispose.mock.contexts.filter(tex =>
			tex instanceof THREE.DataTexture && tex.image.width === 5 && tex.image.height === 5);
		for (let i = 0; i < 3; i++) {
			const optics = createOptics(renderer, new THREE.Scene(), camera, TIER_PRESETS.medium, false);
			assert.equal(released().length, i);
			optics.dispose();
			assert.equal(released().length, i + 1);
		}
		assert.equal(new Set(released()).size, 3);
	} finally {
		dispose.mockRestore();
	}
});

test('庭園の描画と入力。狭い画面でも6席が残り、池の外や裏側を押しても波紋にならない', () => {
	const frames: THREE.Camera[] = [];
	const renderer = {
		backend: { gl: { MAX_UNIFORM_BLOCK_SIZE: 35376, getParameter: () => 16384 } },
		getRenderTarget: () => null,
		setRenderTarget() {},
		render(_: THREE.Scene, cam: THREE.Camera) { frames.push(cam); },
	};
	const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 8000);
	const rig = createCameraRig(camera);
	const quality = { ...TIER_PRESETS.medium };
	const garden = createHataria({ camera, quality, renderer, reduceMotion: false, serverTime: undefined });
	const ctx = { hour: 18, sky: sampleSky(18, 7), weather: { kind: 'rainLight', wind: { dir: 0, strength: 0.2 }, intensity: 1 }, timeSec: 5 };
	const seats = Array.from({ length: 6 }, (_, id) => ({ id: String(id) }));
	const down = new THREE.Vector3(0, -1, 0);
	for (const [width, height] of [[1280, 720], [900, 900], [390, 844], [320, 640]]) {
		rig.setAspect(width / height);
		rig.update(10000);
		const { layout } = garden.update(16, ctx, seats, null);
		const points = seats.map(({ id }, i) => {
			const p = garden.anchor(i, new THREE.Vector3()).project(camera);
			return { id, x: (p.x + 1) * width * 0.5, y: (1 - p.y) * height * 0.5 };
		});
		assert.equal(layoutHatariaLabels(points, width, height).length, 6);
		assert.equal(garden.tap(new THREE.Ray(new THREE.Vector3(0, 1, layout.cz), down)), true);
		assert.equal(garden.tap(new THREE.Ray(new THREE.Vector3(0.99 * layout.rx, 1, layout.cz + layout.rz * 0.3), down)), false);
		assert.equal(garden.tap(new THREE.Ray(new THREE.Vector3(0, 1, layout.cz), down.clone().negate())), false);
	}
	const foliage = new Set<THREE.MeshStandardNodeMaterial>();
	garden.scene.traverse((obj: THREE.Object3D) => {
		if (!(obj instanceof THREE.InstancedMesh)) return;
		const count = obj.instanceMatrix.count;
		assert.ok(count <= 256 || count > 1000);
		if (obj.geometry.hasAttribute('aStem')) {
			assert.ok(obj.material instanceof THREE.MeshStandardNodeMaterial);
			foliage.add(obj.material);
		}
	});
	// 縦長の画面で細い葉をMSAA描画するとき、三角形の外の色がブルームの入力にならないこと。
	assert.ok(foliage.size > 0);
	for (const mat of foliage) {
		assert.equal(mat.vertexColors, false);
		assert.ok(mat.outputNode);
		let centroid = false;
		mat.colorNode?.traverse(node => {
			if ('interpolationSampling' in node && node.interpolationSampling === 'centroid') centroid = true;
		});
		assert.ok(centroid);
	}
	garden.arrival(0.6, 'single');
	garden.render(16, true);
	assert.equal(frames.length, 2);
	assert.equal(frames[1], camera);
	garden.render(16, false);
	assert.equal(frames.length, 3);

	// 点光源の数や順番が変わると市街地の描画プログラムが一度に作り直される。
	const visibleLights = () => {
		const lights: THREE.Light[] = [];
		garden.scene.traverseVisible((obj: THREE.Object3D) => {
			if (obj instanceof THREE.Light) lights.push(obj);
		});
		return lights;
	};
	const initial = visibleLights();
	const lamps = initial.filter((light): light is THREE.PointLight => light instanceof THREE.PointLight);
	assert.equal(lamps.length, 8);
	assert.ok(Math.abs(lamps[0].getWorldPosition(new THREE.Vector3()).y - 0.672) < 0.0001);
	for (const at of [120000, 211000, 290000, null]) {
		rig.update(16);
		const { walkers } = garden.update(16, ctx, seats, at);
		assert.equal(walkers == null, at === 120000 || at === 211000);
		assert.deepEqual(visibleLights().map(light => light.id), initial.map(light => light.id));
	}
	garden.dispose();
	garden.dispose();
	assert.equal(garden.scene.children.length, 0);
}, 15000);

test('屋上の分割準備は毎回、扉のある元の視点と描画先を戻してからコマを譲る', async () => {
	const camera = new THREE.PerspectiveCamera(62, 390 / 844, 0.05, 8000);
	const rig = createCameraRig(camera);
	rig.setFloor(2);
	rig.setYaw(0.7);
	rig.update(300);
	const doors = new THREE.Group();
	camera.add(doors);
	const metadata = { owner: camera };
	camera.userData = metadata;
	const position = camera.position.clone();
	const heading = camera.quaternion.clone();
	const mask = camera.layers.mask;
	const initial = new THREE.RenderTarget(2, 2);
	let target = initial;
	const main = new Set<THREE.Object3D>();
	const reflection = new Set<THREE.Object3D>();
	const environment = new THREE.RenderTarget(2, 2);
	const release = vi.spyOn(environment, 'dispose');
	const renderer = {
		backend: {},
		shadowMap: { enabled: true },
		getRenderTarget: () => target,
		setRenderTarget(t: THREE.RenderTarget) { target = t; },
		compileAsync(scene: THREE.Scene, view: THREE.PerspectiveCamera) {
			// compileAsync 中の自動生成では反射が真っ黒になる。最初のバッチから準備済みであること。
			assert.equal(scene.environment, environment.texture);
			const isMain = view === camera;
			assert.equal(target === initial, isMain);
			assert.equal(view.layers.isEnabled(1), isMain);
			const objects = isMain ? main : reflection;
			scene.traverseVisible(object => {
				if (!(object instanceof THREE.Mesh) || !object.layers.test(view.layers)) return;
				assert.equal(object.frustumCulled, false);
				assert.ok(!objects.has(object));
				objects.add(object);
			});
			return Promise.resolve();
		},
	};
	let last = 0;
	const step = (value: number) => {
		assert.ok(value >= last && value <= 1);
		last = value;
		assert.equal(target, initial);
		assert.ok(camera.position.equals(position));
		assert.ok(camera.quaternion.equals(heading));
		assert.equal(camera.layers.mask, mask);
		assert.deepEqual(camera.children, [doors]);
		assert.equal(camera.userData, metadata);
		return Promise.resolve();
	};
	const ctx = { hour: 21, sky: sampleSky(21, 7), weather: { kind: 'clear', wind: { dir: 0, strength: 0.2 }, intensity: 0 }, timeSec: 3 };
	const garden = await buildHataria({ camera, quality: TIER_PRESETS.medium, renderer, reduceMotion: false }, step);
	const bake = vi.spyOn(THREE.PMREMGenerator.prototype, 'fromEquirectangular').mockReturnValue(environment);
	try {
		await garden.prepare(ctx, [], step);
		assert.equal(bake.mock.calls.length, 1);
		assert.equal(release.mock.calls.length, 0);
		assert.ok(main.size > 20 && reflection.size > 20);
	} finally {
		bake.mockRestore();
		garden.dispose();
		initial.dispose();
	}
	assert.equal(release.mock.calls.length, 1);
}, 20000);
