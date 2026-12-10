/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 植物の葉・茎は index（共有する頂点）を外さずにまとめる（2026-12-10 利用者の指摘「UI V がまだ重すぎる」）。
// 外していた間は、三角形ごとに頂点が増え、揺れの計算つきの頂点シェーダーが本描きと日の影で 3〜4 倍走っていた。
import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { withIndex } from './geometry-index.js';
import { createPlants } from './plants.js';
import { createGreenery } from './greenery.js';
import { TIER_PRESETS } from '../logic/quality.js';

const meshesOf = (scene: THREE.Scene) => {
	const out: THREE.Mesh[] = [];
	scene.traverse(o => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
	return out;
};

describe('withIndex', () => {
	test('a shape without an index gets 0, 1, 2, … (the same triangles); a shape with one is left as it is', () => {
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 2, 0, 0, 2, 1, 0], 3));
		expect(withIndex(g)).toBe(g);
		expect([...g.index!.array]).toEqual([0, 1, 2, 3, 4, 5]);
		const box = new THREE.BoxGeometry();
		const before = box.index;
		expect(withIndex(box).index).toBe(before);
	});

	test('more than 65535 vertices use a 32-bit index', () => {
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(70000 * 3), 3));
		expect(withIndex(g).index!.array).toBeInstanceOf(Uint32Array);
	});
});

describe('the merged plant meshes keep shared vertices', () => {
	for (const tier of ['low', 'high'] as const) {
		test(`hanging plants, ropes, bowls and the planter greenery are indexed and share vertices (${tier})`, () => {
			const scene = new THREE.Scene();
			createPlants(scene, TIER_PRESETS[tier]);
			createGreenery(scene, TIER_PRESETS[tier]);
			const merged = meshesOf(scene).filter(m => m.castShadow);
			expect(merged.length).toBeGreaterThanOrEqual(5);
			let verts = 0, corners = 0;
			for (const m of merged) {
				const g = m.geometry;
				expect(g.index, m.name || m.uuid).not.toBeNull();
				expect(g.index!.count % 3).toBe(0);
				// どの index も頂点の中を指す
				let max = 0;
				for (const v of g.index!.array) if (v > max) max = v;
				expect(max).toBeLessThan(g.attributes.position.count);
				verts += g.attributes.position.count;
				corners += g.index!.count;
			}
			// 三角形の角の数に対して、頂点はずっと少ない（外していた間は同じ数だった）
			expect(verts / corners).toBeLessThan(0.5);
		});
	}
});
