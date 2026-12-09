/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画質で使わない光は、景色の光から外す（2026-12-09 利用者の指摘「1F の描画が重すぎる（低でも）」）。
// 強さ 0 の点光源や、強さ 0 の影でも、three は景色じゅうの素材の色の計算に入れたまま（影は毎回 6 面の絵を引く）なので、
// 低い画質の 1 コマを重くしていた。灯りの点光源はにじみ（bloom）のある画質だけ、火の影は影のある画質だけ、光と影に入れる。
// 画質を替えた瞬間に一度だけ素材の組み直し（1 秒ほど）が走るが、ふだんのコマは軽くなる。
import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { createFire } from './fire.js';
import { createStringLights } from './string-lights.js';

const pointLights = (scene: THREE.Scene) => {
	const out: THREE.PointLight[] = [];
	scene.traverse(o => { if ((o as THREE.PointLight).isPointLight) out.push(o as THREE.PointLight); });
	return out;
};

describe('lights that a quality does not use are taken out of the lighting', () => {
	test('string lights: their point lights are in the lighting only while bloom is on', () => {
		const scene = new THREE.Scene();
		const s = createStringLights(scene, { bloom: false });
		const lights = pointLights(scene);
		expect(lights.length).toBeGreaterThan(0);
		expect(lights.every(l => !l.visible)).toBe(true);
		s.setQuality({ bloom: true });
		expect(lights.every(l => l.visible)).toBe(true);
		s.setQuality({ bloom: false });
		expect(lights.every(l => !l.visible)).toBe(true);
	});

	test('fire: its point light casts a shadow only while shadows are on', () => {
		const scene = new THREE.Scene();
		const q = { shadows: false, particles: 1, bloom: false };
		const fire = createFire(scene, q);
		expect(fire.shadowLight.castShadow).toBe(false);
		expect(fire.shadowOn).toBe(false);
		fire.setQuality({ ...q, shadows: true });
		expect(fire.shadowLight.castShadow).toBe(true);
		expect(fire.shadowOn).toBe(true);
		fire.setQuality({ ...q, shadows: false });
		expect(fire.shadowLight.castShadow).toBe(false);
		expect(fire.shadowOn).toBe(false);
	});
});
