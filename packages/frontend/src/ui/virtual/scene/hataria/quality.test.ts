/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { afterEach, expect, test, vi } from 'vitest';
import { TIER_PRESETS } from '../../logic/quality.js';
import { sampleSky } from '../../logic/time-of-day.js';
import { createCameraRig } from '../camera-rig.js';
import { createHataria } from './index.js';
import { createOptics } from './optics.js';
import { createStreetPeople } from './street-people.js';

function setup() {
	const renderer = {
		backend: { isWebGLBackend: true, parallel: true }, shadowMap: { enabled: true }, xr: { enabled: false },
		getRenderTarget: () => null, getMRT: () => null, setRenderTarget: vi.fn(), setMRT() {}, clear: vi.fn(),
		render: vi.fn(), compileAsync: vi.fn(async () => {}),
		getDrawingBufferSize(v: THREE.Vector2) { return v.set(390, 844); },
	};
	const camera = new THREE.PerspectiveCamera(62, 390 / 844, 0.05, 8000);
	const post = vi.spyOn(THREE.PostProcessing.prototype, 'render').mockImplementation(() => {});
	const release = vi.spyOn(THREE.PostProcessing.prototype, 'dispose');
	return { renderer, camera, post, release };
}

afterEach(() => vi.restoreAllMocks());

test.each(['low', 'medium'] as const)('3Fに滞在したまま画質・影・にじみ・天気と植栽の量を変更できる（起動 %s）', async first => {
	const { renderer, camera, post } = setup();
	const rig = createCameraRig(camera);
	const quality = { ...TIER_PRESETS[first] };
	const mobile = first === 'low';
	rig.setAspect(mobile ? 390 / 844 : 16 / 9);
	const garden = createHataria({ camera, quality, renderer, reduceMotion: false, serverTime: undefined, mobile });
	const mist = garden.scene.getObjectByName('HATARIA garden mist') as THREE.InstancedMesh;
	const seats = garden.scene.getObjectByName('HATARIA / seats') as THREE.InstancedMesh;
	const rain = garden.scene.getObjectByName('HATARIA rain') as THREE.Sprite;
	const leaves = garden.scene.getObjectByName('HATARIA / broad leaves') as THREE.InstancedMesh;
	const ctx = { hour: 15, sky: sampleSky(15, 7), weather: { kind: 'rainHeavy', wind: { dir: 0, strength: 0.2 }, intensity: 1 }, timeSec: 3, reduceMotion: false };

	function draw() {
		post.mockClear();
		rig.update(50);
		garden.update(16, ctx, [], null);
		garden.render(16, false);
		const sun = garden.scene.children.find((el: THREE.Object3D) => el instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
		return { post: post.mock.calls.length, size: sun.castShadow ? sun.shadow.mapSize.x : 0 };
	}

	async function change(next: object, tier?: string) {
		Object.assign(quality, next); // world が同じオブジェクトを書き換えてから通知する
		await garden.setQuality(quality, tier);
		return draw();
	}

	try {
		const cold = first === 'low' ? { post: 0, size: 0 } : { post: 1, size: 1024 };
		expect(draw()).toEqual(cold);
		const old = seats.geometry;
		const count = mist.count;
		const releaseSeat = vi.spyOn(old, 'dispose');
		expect(await change(TIER_PRESETS.high)).toEqual({ post: 1, size: 2048 });
		expect(camera.layers.isEnabled(1)).toBe(!mobile);
		if (mobile) {
			expect(mist.count).toBeGreaterThan(count);
			expect(seats.geometry.attributes.position.count).toBeGreaterThan(old.attributes.position.count);
			expect(releaseSeat).toHaveBeenCalledOnce();
			expect(garden.scene.environment).toBeTruthy();
		}
		expect(await change(TIER_PRESETS.medium)).toEqual({ post: 1, size: 1024 });
		const full = { rain: rain.count, leaves: leaves.count };
		expect(await change({ bloom: false })).toEqual({ post: 0, size: 1024 });
		expect(await change({ sunShadow: 2048 })).toEqual({ post: 0, size: 2048 });
		expect(await change({ bloom: true, sunShadow: 512 })).toEqual({ post: 1, size: 512 });
		expect(await change({ bloom: false }, 'medium')).toEqual({ post: 0, size: 512 });
		expect(await change({ bloom: true }, 'low')).toEqual({ post: 1, size: 0 });
		expect(await change({ bloom: true }, 'medium')).toEqual({ post: 1, size: 512 });
		const compiled = renderer.compileAsync.mock.calls.length;
		await change({ particlesWeather: 0.2, particlesPlants: 0.2 });
		expect(renderer.compileAsync).toHaveBeenCalledTimes(compiled);
		expect(rain.count).toBeLessThan(full.rain);
		expect(leaves.count).toBeLessThan(full.leaves);
		expect(rain.visible).toBe(true);
		ctx.reduceMotion = true;
		draw();
		expect(rain.visible).toBe(false);
		ctx.reduceMotion = false;
		expect(await change(TIER_PRESETS.low)).toEqual({ post: 0, size: 0 });
		expect(camera.layers.isEnabled(1)).toBe(false);
		expect(garden.scene.environment).toBeNull();
		expect(await change(TIER_PRESETS[first])).toEqual(cold);
		expect(rain.visible).toBe(true);
	} finally {
		garden.dispose();
	}
	expect(camera.layers.isEnabled(1)).toBe(false);
});

test('街の歩行者の描画領域は同じモデルを使って増減し、交換した領域だけを解放する', () => {
	const root = new THREE.Group();
	const quality = { ...TIER_PRESETS.low };
	const people = createStreetPeople(root, quality);
	const mesh = root.getObjectByName('HATARIA / pedestrians') as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
	const camera = new THREE.PerspectiveCamera();
	camera.position.set(23, -67, -115);
	const low = mesh.geometry;
	const old = vi.spyOn(low, 'dispose');
	try {
		Object.assign(quality, TIER_PRESETS.high);
		people(camera, new THREE.Frustum(), 15, 1, () => {});
		expect(mesh.geometry.attributes.position.count).toBeGreaterThan(low.attributes.position.count);
		expect(old).toHaveBeenCalledOnce();
		const full = mesh.geometry;
		people(camera, new THREE.Frustum(), 16, 1, () => {});
		expect(mesh.geometry).toBe(full);
		Object.assign(quality, TIER_PRESETS.low);
		people(camera, new THREE.Frustum(), 17, 1, () => {});
		expect(mesh.geometry.attributes.position.count).toBe(low.attributes.position.count);
		expect(root.children).toEqual([mesh]);
	} finally {
		mesh.geometry.dispose();
		mesh.material.dispose();
	}
});

test('商店街から庭園に戻る前に、表示範囲を絞った幹も古い影を参照しないよう更新する', async () => {
	const { camera, renderer } = setup();
	const quality = { ...TIER_PRESETS.medium };
	const garden = createHataria({ camera, renderer, quality, mobile: true, reduceMotion: false, serverTime: undefined });
	const tree = garden.scene.getObjectByName('HATARIA / old trees') as THREE.Mesh;
	const index = tree.geometry.index!;
	const range = { ...tree.geometry.drawRange };
	try {
		expect(tree.receiveShadow).toBe(true);
		expect(range.count).toBeLessThan(index.count);
		index.clearUpdateRanges();
		const before = index.version;
		await garden.setQuality(TIER_PRESETS.low);
		await garden.setQuality(TIER_PRESETS.medium);
		expect(index.version).toBeGreaterThan(before);
		expect(index.updateRanges).toEqual([{ start: 0, count: 2 }]);
		expect(tree.geometry.drawRange).toEqual(range);
		index.clearUpdateRanges();
		index.addUpdateRange(1200, 54);
		const current = index.version;
		await garden.setQuality(TIER_PRESETS.high);
		expect(index.version).toBeGreaterThan(current);
		expect(index.updateRanges).toEqual([{ start: 1200, count: 54 }]);
	} finally {
		garden.dispose();
	}
});

test('軽量化で解放した影を復帰前に初期化する。失敗しても描き先を戻し、次のフレームで復帰する', async () => {
	const { camera, renderer, post } = setup();
	const quality = { ...TIER_PRESETS.medium };
	const garden = createHataria({ camera, renderer, quality, mobile: true, reduceMotion: false, serverTime: undefined });
	const sun = garden.scene.children.find((el: THREE.Object3D) => el instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
	const target = new THREE.RenderTarget(1024, 1024);
	const release = vi.spyOn(target, 'dispose');
	sun.shadow.map = target;
	try {
		await garden.setQuality(TIER_PRESETS.low);
		expect(target.width).toBe(1);
		expect(release).toHaveBeenCalledOnce();
		await garden.setQuality(TIER_PRESETS.high);
		expect(renderer.compileAsync).not.toHaveBeenCalled();
		renderer.clear.mockImplementationOnce(() => { throw new Error('clear'); });
		expect(() => garden.render(16, false)).toThrow('clear');
		expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null, 0, 0);
		garden.render(16, false);
		expect(renderer.clear).toHaveBeenCalledTimes(2);
		expect(target.width).toBe(2048);
		expect(post).toHaveBeenCalledOnce();
		garden.render(16, false);
		expect(renderer.clear).toHaveBeenCalledTimes(2);
	} finally {
		garden.dispose();
	}
});

test('準備中に低画質に戻したら、後から完成した描画先を使わない', async () => {
	const { camera, renderer, post, release } = setup();
	const ready = Promise.withResolvers<void>();
	renderer.compileAsync.mockReturnValueOnce(ready.promise);
	const optics = createOptics(renderer, new THREE.Scene(), camera, TIER_PRESETS.medium, false);
	try {
		const pending = optics.setQuality(TIER_PRESETS.high);
		await Promise.resolve();
		expect(renderer.compileAsync).toHaveBeenCalledOnce();
		optics.setQuality(TIER_PRESETS.low);
		optics.render();
		expect(release).toHaveBeenCalledOnce();
		ready.resolve();
		await pending;
		optics.render();
		expect(renderer.render).toHaveBeenCalledTimes(2);
		expect(post).not.toHaveBeenCalled();
		expect(release).toHaveBeenCalledTimes(2);
	} finally {
		ready.resolve();
		optics.dispose();
	}
});

test('WebGPUで描画中の街を未完成のパイプラインと共有しない', async () => {
	const { camera, renderer, post } = setup();
	const device = { ...renderer, backend: { isWebGPUBackend: true }, samples: 4 };
	const optics = createOptics(device, new THREE.Scene(), camera, TIER_PRESETS.low, false);
	try {
		await optics.setQuality(TIER_PRESETS.medium);
		optics.render();
		expect(post).toHaveBeenCalledOnce();
		expect(device.compileAsync).not.toHaveBeenCalled();
	} finally {
		optics.dispose();
	}
});

test('にじみのない設定でもフレアとぼけを別々に選べ、同じ設定では作り直さない', async () => {
	const { renderer, camera, post, release } = setup();
	const optics = createOptics(renderer, new THREE.Scene(), camera, TIER_PRESETS.low, false);
	try {
		for (const key of ['lensFlare', 'dof']) {
			const custom = { ...TIER_PRESETS.low, [key]: true };
			await optics.setQuality(custom);
			await optics.setQuality({ ...custom });
			optics.render();
		}
		expect(post).toHaveBeenCalledTimes(2);
		expect(release).toHaveBeenCalledTimes(1);
	} finally {
		optics.dispose();
	}
	expect(release).toHaveBeenCalledTimes(2);
});

test('準備中の連続変更は最後の設定を使う。不要になった描画先も一度ずつ解放する', async () => {
	const { renderer, camera, post, release } = setup();
	const ready = Promise.withResolvers<void>();
	renderer.compileAsync.mockReturnValueOnce(ready.promise);
	const optics = createOptics(renderer, new THREE.Scene(), camera, TIER_PRESETS.low, false);
	try {
		const previous = optics.setQuality(TIER_PRESETS.high);
		await Promise.resolve();
		expect(renderer.compileAsync).toHaveBeenCalledTimes(1);
		optics.render();
		expect(post).not.toHaveBeenCalled();
		const latest = optics.setQuality(TIER_PRESETS.medium);
		ready.resolve();
		await Promise.all([previous, latest]);
		optics.render();
		expect(post).toHaveBeenCalledTimes(1);
		expect(release).toHaveBeenCalledTimes(1);
		await optics.setQuality(TIER_PRESETS.low);
		optics.render();
		expect(post).toHaveBeenCalledTimes(1);
		expect(release).toHaveBeenCalledTimes(2);
	} finally {
		ready.resolve();
		optics.dispose();
	}
	expect(new Set(release.mock.contexts).size).toBe(2);
});

test('準備失敗時は前の描画を維持し、同じ画質でも再試行できる。終了後に完成した描画先を使わない', async () => {
	const { renderer, camera, post, release } = setup();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	renderer.compileAsync.mockRejectedValueOnce(new Error('compile'));
	const optics = createOptics(renderer, new THREE.Scene(), camera, TIER_PRESETS.low, false);
	await optics.setQuality(TIER_PRESETS.medium);
	optics.render();
	expect(renderer.render).toHaveBeenCalledOnce();
	expect(post).not.toHaveBeenCalled();
	expect(release).toHaveBeenCalledOnce();
	await optics.setQuality(TIER_PRESETS.medium);
	optics.render();
	expect(post).toHaveBeenCalledOnce();
	const ready = Promise.withResolvers<void>();
	renderer.compileAsync.mockReturnValueOnce(ready.promise);
	const last = optics.setQuality(TIER_PRESETS.high);
	await Promise.resolve();
	optics.dispose();
	ready.resolve();
	await last;
	optics.dispose();
	expect(release).toHaveBeenCalledTimes(3);
	expect(new Set(release.mock.contexts).size).toBe(3);
});
