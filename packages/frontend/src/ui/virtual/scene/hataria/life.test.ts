/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { TIER_PRESETS } from '../../logic/quality.js';
import { gardenVisit, promenadeAt } from './promenade.js';
import { createGardenLife } from './life.js';
import { createResidents } from './residents.js';

const layout = { rx: 2.8, rz: 3.85, cz: -1.85 };
const night = { hour: 21, sky: { capsuleDay: 0 }, weather: { kind: 'clear' } };
const day = { hour: 12, sky: { capsuleDay: 1 }, weather: { kind: 'clear' } };

function positions(scene: THREE.Scene) {
	const mesh = scene.getObjectByName('carp') as THREE.InstancedMesh;
	const matrix = new THREE.Matrix4();
	return Array.from({ length: mesh.count }, (_, i) => {
		mesh.getMatrixAt(i, matrix);
		return new THREE.Vector3().setFromMatrixPosition(matrix);
	});
}

describe('庭園の生き物と通路', () => {
	test('方向転換の途中でも接地中の靴は同じ場所を踏み続ける', () => {
		const cast = createResidents(new THREE.Group());
		const sample = (phase: number) => {
			const distance = (4 + phase) * 1.127;
			const { x, z, heading } = promenadeAt(distance);
			const actor = cast.walk(0, x, 0, z, heading, 1, distance, distance, true, false, false, true);
			return actor.ball[0].clone().applyMatrix4(actor.root.matrix);
		};
		const start = sample(0.14);
		expect(start.distanceTo(sample(0.38))).toBeLessThan(0.001);
		expect(start.distanceTo(sample(0.85))).toBeGreaterThan(0.2);
		cast.dispose();
	});
	test('庭園の人数を通路とテラスに分け、画質だけを替えても作り直さない', () => {
		const quality = { ...TIER_PRESETS.high };
		const scene = new THREE.Scene();
		const life = createGardenLife({ scene, quality, reduceMotion: false });
		life.update(16, day, layout);
		const residents: THREE.Object3D[] = [];
		scene.traverseVisible(object => {
			if (/^(walker|reader)-/.test(object.name)) residents.push(object);
		});
		const fish = scene.getObjectByName('carp') as THREE.InstancedMesh;
		expect(residents.length).toBeGreaterThanOrEqual(5);
		expect(residents.length).toBeLessThanOrEqual(15);
		const high = fish.count;
		quality.particles = TIER_PRESETS.low.particles;
		life.update(40, day, layout);
		expect(fish.count).toBeLessThan(high);
		expect(fish.count).toBeGreaterThan(0);
		life.dispose();
	});

	test('滞在先を選び直す間も、支持脚を滑らせずに園路内で連続して向きを変える', () => {
		for (let i = 0; i < 4; i++) {
			const scale = 0.924 + i * 0.031;
			const next = gardenVisit(i, scale);
			const stops = new Set<string>();
			let before = next(0), slip = 0, rotation = 0, jump = 0, outside = false;
			const sole = (pose: ReturnType<typeof next>, side: number) => {
				const p = pose.feet[side];
				const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
				return new THREE.Vector2(pose.x + scale * (c * p.x + s * p.z), pose.z + scale * (c * p.z - s * p.x));
			};
			for (let frame = 0; frame < 3600; frame++) {
				const pose = next(0.05);
				rotation = Math.max(rotation, Math.abs(pose.heading - before.heading));
				jump = Math.max(jump, Math.hypot(pose.x - before.x, pose.z - before.z));
				outside ||= Math.abs(pose.x) >= 2.8 || pose.z <= -7.8 || pose.z >= -6.2;
				if (pose.rest === 1) stops.add(pose.x.toFixed(2));
				for (const foot of [0, 1]) {
					if (pose.feet[foot].lift < 1e-8 && before.feet[foot].lift < 1e-8) {
						slip = Math.max(slip, sole(pose, foot).distanceTo(sole(before, foot)));
					}
				}
				before = pose;
			}
			expect(stops.size).toBeGreaterThanOrEqual(3);
			expect(outside).toBe(false);
			expect(slip).toBeLessThan(0.001);
			expect(rotation).toBeLessThan(0.08);
			expect(jump).toBeLessThan(0.07);
		}
	});
	test('画面外からの登場を待つ犬も先読みし、途中で入場したら作りかけの毛並みを一度だけ仕上げる', () => {
		const scene = new THREE.Scene();
		const life = createGardenLife({ scene, quality: TIER_PRESETS.low, reduceMotion: false });
		const camera = new THREE.PerspectiveCamera(100, 1, 0.02, 100);
		camera.position.set(0, 1, 25);
		camera.updateMatrixWorld(true);
		try {
			life.update(100, { ...day, camera, weather: { kind: 'rainHeavy' } }, layout);
			expect([...life.tourMeshes()]).toHaveLength(0);
			life.update(100, { ...day, camera }, layout);
			expect(life.walkers).toHaveLength(0);
			const stages = life.tourMeshes();
			for (let i = 0; i < 12; i++) expect(stages.next().done).toBe(false);
			expect(scene.getObjectByName('walker-0')?.visible).toBe(false);
			expect(scene.getObjectByName('promenade-dog')).toBeUndefined();

			// 本体の描画を先に進め、その後で残りの先読みを再開する。
			life.update(100, day, layout);
			const dog = scene.getObjectByName('promenade-dog');
			expect(dog?.visible).toBe(true);
			expect([...stages].filter(obj => obj?.isSkinnedMesh)).toHaveLength(3);
			const dogs = scene.getObjectsByProperty('name', 'promenade-dog');
			expect(dogs).toHaveLength(1);
			expect(dogs[0]).toBe(dog);
			const fur = scene.getObjectByName('Shiba / double coat') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>;
			const map = fur.material.bumpMap as THREE.DataTexture;
			expect(map.format).toBe(THREE.RedFormat);
			expect(map.image.data.length).toBe(384 * 384);
		} finally {
			life.dispose();
		}
		expect(scene.children).toHaveLength(0);
	});

	test('犬と飼い主は眺めのよい場所で足を止め、端で途切れたり飛んだりしない', () => {
		const scene = new THREE.Scene();
		const life = createGardenLife({ scene, quality: TIER_PRESETS.medium, reduceMotion: false });
		life.update(16, day, layout);
		const pair = ['walker-0', 'promenade-dog'].map(name => scene.getObjectByName(name)!);
		const previous = pair.map(o => o.position.clone());
		let paused = 0, moved = 0;
		for (let i = 0; i < 280; i++) {
			life.update(100, day, layout);
			if (pair[0].position.distanceTo(previous[0]) < 0.0001 && pair[1].position.distanceTo(previous[1]) < 0.0001) paused++;
			else moved++;
			for (const [j, actor] of pair.entries()) {
				expect(actor.visible).toBe(true);
				expect(actor.position.distanceTo(previous[j])).toBeLessThan(0.17);
				expect(Math.abs(actor.position.x)).toBeLessThan(2.8);
				expect(actor.position.z).toBeGreaterThan(-7.8);
				expect(actor.position.z).toBeLessThan(-6.2);
				previous[j].copy(actor.position);
			}
		}
		expect(paused).toBeGreaterThan(40);
		expect(moved).toBeGreaterThan(15);
		life.dispose();
	}, 15000);

	test.each(['low', 'high'] as const)('%s の昼夜と雨。魚は水中に収まり、動物と人をまとめて描画し解放できる', tier => {
		const scene = new THREE.Scene();
		const life = createGardenLife({ scene, quality: TIER_PRESETS[tier], reduceMotion: tier === 'low' });
		life.update(16, night, layout);
		expect(scene.getObjectByName('fireflies')?.visible).toBe(true);
		const root = scene.getObjectByName('hataria-life')!;
		const batches = root.children.filter(child => child instanceof THREE.InstancedMesh);
		expect(batches.length).toBeGreaterThan(0);
		expect(batches.length).toBeLessThanOrEqual(5);
		for (const ctx of [day, { ...day, weather: { kind: 'rainHeavy' } }, night]) {
			for (let j = 0; j < 60; j++) life.update(100, ctx, { ...layout, rx: 1.1 });
			if (ctx === day) expect(scene.getObjectByName('fireflies')?.visible).toBe(false);
			scene.traverse(o => {
				if (!(o instanceof THREE.InstancedMesh)) return;
				expect(o.count).toBeLessThanOrEqual(o.instanceMatrix.count);
				expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true);
			});
			for (const p of positions(scene)) {
				expect(p.y).toBeGreaterThan(-0.52);
				expect(p.y).toBeLessThan(0);
				expect(Math.hypot(p.x / 1.1, (p.z - layout.cz) / layout.rz)).toBeLessThan(1);
			}
		}
		life.dispose();
		life.dispose();
		expect(scene.children).toHaveLength(0);
	});

	test('同じ群れを比べると、近い魚だけが指先から離れる', () => {
		const a = new THREE.Scene(), b = new THREE.Scene();
		const [base, tapped] = [a, b].map(scene => createGardenLife({ scene, quality: TIER_PRESETS.high, reduceMotion: false }));
		for (const life of [base, tapped]) life.update(16, day, layout);
		const before = positions(b);
		const { x, z } = before[0];
		tapped.disturb(x + 0.01, z);
		for (const life of [base, tapped]) life.update(40, day, layout);
		const a1 = positions(a), b1 = positions(b);
		expect(a1[0].x).toBeGreaterThan(b1[0].x);
		for (const [i, p] of before.entries()) {
			if (Math.hypot(p.x - x - 0.01, p.z - z) > 1) expect(a1[i]).toEqual(b1[i]);
		}
		base.dispose();
		tapped.dispose();
	});
});
