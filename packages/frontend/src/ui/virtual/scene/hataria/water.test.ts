/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test } from 'vitest';
import { sampleSky } from '../../logic/time-of-day.js';
import { TIER_PRESETS } from '../../logic/quality.js';
import { createWater } from './water.js';

const ctx = { timeSec: 15, hour: 20, sky: sampleSky(20, 8), weather: { kind: 'rainLight', intensity: 0.6, wind: { strength: 0.5 } } };
const layout = { rx: 2.8, rz: 3.85, cz: -1.85 };

function setup(quality = TIER_PRESETS.high, reduceMotion = false, mobile = false, reuseCamera = false) {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.05, 8000);
	camera.position.set(1, 1.55, 4);
	camera.lookAt(0, 0.8, -3);
	camera.updateMatrixWorld();
	const previous = new THREE.RenderTarget(16, 16);
	const frames: { mirror: THREE.PerspectiveCamera; target: THREE.RenderTarget }[] = [];
	const renderer = {
		current: previous,
		getRenderTarget() { return this.current; },
		setRenderTarget(target: THREE.RenderTarget) { this.current = target; },
		render(s: THREE.Scene, mirror: THREE.PerspectiveCamera) {
			assert.equal(s, scene);
			assert.equal(s.children[0].visible, false);
			assert.notEqual(this.current, previous);
			frames.push({ mirror, target: this.current });
		},
	};
	const water = createWater({ scene, camera, renderer, quality, reduceMotion, mobile, reuseCamera });
	water.update(16, ctx, layout);
	const mesh = scene.children[0] as THREE.Mesh;
	return { scene, camera, previous, renderer, frames, water, mesh };
}

test('屋上の画質変更で同じ反射面の精度と解像度を行き来できる', () => {
	const quality = { ...TIER_PRESETS.low };
	const { frames, water } = setup(quality);
	try {
		for (const preset of [TIER_PRESETS.low, TIER_PRESETS.high, TIER_PRESETS.low]) {
			Object.assign(quality, preset);
			water.reflect(16, true);
			const target = frames[frames.length - 1].target;
			assert.equal(target, frames[0].target);
			assert.equal(target.texture.type, preset.bloom ? THREE.HalfFloatType : THREE.UnsignedByteType);
			assert.equal(target.width, preset.bloom ? 1280 : 256);
		}
	} finally {
		water.dispose();
	}
});

test('水面の楕円が配置に追従する。初回から鏡への写り込みを避け、低画質の反射は間引く', () => {
	const { scene, water, frames, renderer, previous, mesh } = setup(TIER_PRESETS.low);
	assert.equal(mesh.position.z, layout.cz);
	assert.equal(mesh.scale.x, layout.rx);
	assert.equal(mesh.scale.z, layout.rz);
	assert.ok(!Array.isArray(mesh.material) && mesh.material.transparent && !mesh.material.depthWrite);
	water.reflect(16, false);
	assert.equal(frames.length, 0);
	water.reflect(16, true);
	assert.equal(renderer.current, previous);
	assert.equal(mesh.visible, true);
	assert.ok(frames[0].target.width <= 256);
	for (let i = 0; i < 4; i++) {
		water.ripple(i * 0.3, -1.9);
		water.update(16, ctx, { ...layout, rx: 1.25 });
		water.reflect(16, true);
	}
	assert.equal(mesh.scale.x, 1.25);
	assert.equal(frames.length, 1);
	water.reflect(420, true);
	assert.equal(frames.length, 2);
	let disposed = 0;
	frames[0].target.addEventListener('dispose', () => disposed++);
	water.dispose();
	water.dispose();
	water.reflect(420, true);
	assert.equal(disposed, 1);
	assert.equal(scene.children.length, 0);
	assert.equal(frames.length, 2);
});

for (const coordinateSystem of [THREE.WebGLCoordinateSystem, THREE.WebGPUCoordinateSystem] as const) {
	test(`鏡像カメラは水面の下から上を見る。投影の手前は水面と一致する（${coordinateSystem}）`, () => {
		const { camera, frames, water } = setup();
		camera.coordinateSystem = coordinateSystem;
		camera.updateProjectionMatrix();
		const original = camera.projectionMatrix.clone();
		water.reflect(16, true);
		const { mirror } = frames[0];
		assert.notEqual(mirror, camera);
		assert.equal(mirror.position.y, -camera.position.y);
		const forward = camera.getWorldDirection(new THREE.Vector3());
		forward.y *= -1;
		assert.ok(forward.distanceTo(mirror.getWorldDirection(new THREE.Vector3())) < 1e-6);
		const near = coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;
		const depth = (y: number) => new THREE.Vector3(0, y, -3).project(mirror).z;
		assert.ok(Math.abs(depth(0) - near) < 1e-5);
		assert.ok(depth(-0.2) < near && depth(0.2) > near);
		assert.deepEqual(camera.projectionMatrix, original);
		water.dispose();
	});
}

test('反射描画に失敗しても水面と元の描き先を戻す。次の描画を妨げない', () => {
	const { water, renderer, previous, mesh, frames } = setup(TIER_PRESETS.medium, true);
	const render = renderer.render;
	renderer.render = () => { throw new Error('mirror'); };
	assert.throws(() => water.reflect(16, true), /mirror/);
	assert.equal(renderer.current, previous);
	assert.equal(mesh.visible, true);
	renderer.render = render;
	water.reflect(16, true);
	assert.equal(frames.length, 1);
	water.dispose();
});

test('巡回中は水面が視野外・上空なら撮影せず、席に戻るとすぐ更新する', () => {
	const { camera, water, frames } = setup();
	const seat = camera.position.clone();
	const direction = camera.quaternion.clone();
	water.reflect(16, true);
	camera.rotateY(Math.PI);
	water.reflect(500, true);
	camera.position.set(0, 730, 0);
	camera.lookAt(0, 0, -1.85);
	water.reflect(500, true);
	assert.equal(frames.length, 1);
	camera.position.copy(seat);
	camera.quaternion.copy(direction);
	camera.aspect = 9 / 16;
	camera.updateProjectionMatrix();
	water.reflect(16, true);
	assert.equal(frames.length, 2);
	assert.ok(frames[1].target.width < frames[1].target.height);
	water.dispose();
});

test('モバイル中画質は鏡像だけを小さく描き、波紋の更新と切り離す', () => {
	const { water, camera, frames } = setup(TIER_PRESETS.medium, false, true);
	camera.aspect = 390 / 844;
	camera.updateProjectionMatrix();
	const cameras: (THREE.PerspectiveCamera | null | undefined)[] = [];
	water.reflect(16, true, (_active: boolean, mirror?: THREE.PerspectiveCamera | null) => cameras.push(mirror));
	assert.equal(cameras[0], frames[0].mirror);
	assert.equal(cameras[1], undefined);
	assert.equal(frames[0].target.height, 512);
	water.update(110, ctx, layout);
	water.reflect(110, true);
	assert.equal(frames.length, 1);
	water.reflect(16, true);
	assert.equal(frames.length, 2);
	water.dispose();
});

test('鏡像の事前準備は描画先をすぐに戻し、初回の反射を間引かない', () => {
	const { mesh, renderer, previous, frames, water } = setup(TIER_PRESETS.low);
	const pending = Promise.resolve();
	const changes: boolean[] = [];
	const job = water.reflect(0, true, (active: boolean) => changes.push(active), (mirror: THREE.PerspectiveCamera) => {
		assert.ok(mirror.position.y < 0);
		assert.notEqual(renderer.current, previous);
		assert.equal(mesh.visible, false);
		return pending;
	});
	assert.equal(job, pending);
	assert.deepEqual(changes, [true, false]);
	assert.equal(renderer.current, previous);
	assert.equal(mesh.visible, true);
	assert.equal(frames.length, 0);
	water.reflect(0, true);
	assert.equal(frames.length, 1);
	water.dispose();
});

test('モバイルでカメラを共用しても、鏡像の準備や描画が中断されたときに視線・扉・投影を戻す', async () => {
	const { scene, camera, renderer, water, previous } = setup(TIER_PRESETS.medium, false, true, true);
	const panel = new THREE.Group();
	panel.position.set(0, 1, -0.5);
	camera.add(panel);
	camera.updateMatrixWorld();
	const saved = camera.clone(false);
	const world = panel.matrixWorld.clone();
	const metadata = { panel, owner: camera };
	camera.userData = metadata;
	const animations = camera.animations;
	const check = () => {
		assert.ok(camera.position.equals(saved.position));
		assert.ok(camera.quaternion.equals(saved.quaternion));
		assert.ok(camera.up.equals(saved.up));
		assert.ok(camera.projectionMatrix.equals(saved.projectionMatrix));
		assert.ok(camera.projectionMatrixInverse.equals(saved.projectionMatrixInverse));
		assert.ok(camera.matrixWorldInverse.equals(saved.matrixWorldInverse));
		assert.equal(camera.layers.mask, saved.layers.mask);
		assert.equal(panel.parent, camera);
		assert.equal(camera.userData, metadata);
		assert.equal(camera.animations, animations);
		assert.ok(panel.matrixWorld.equals(world));
		assert.equal(renderer.current, previous);
	};
	const job = water.reflect(0, true, null, async (mirror: THREE.PerspectiveCamera) => {
		assert.equal(mirror, camera);
		assert.equal(camera.position.y, -saved.position.y);
		await Promise.resolve();
		check();
	});
	check();
	await job;
	renderer.render = (s, mirror) => {
		assert.equal(s, scene);
		assert.equal(mirror, camera);
		assert.ok(camera.position.y < 0);
		camera.updateMatrixWorld();
		throw new Error('interrupted');
	};
	assert.throws(() => water.reflect(16), /interrupted/);
	check();
	water.dispose();
	previous.dispose();
});
