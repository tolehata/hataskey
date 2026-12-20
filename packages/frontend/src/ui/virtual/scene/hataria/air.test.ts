/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { test } from 'vitest';
import { cityLighting } from '../../logic/hataria-districts.js';
import { TIER_PRESETS } from '../../logic/quality.js';
import { sampleSky, sunTimes } from '../../logic/time-of-day.js';
import { createGardenMist, createHaze } from './air.js';

test('朝靄は季節ごとの日の出に寄り、昼の晴天と上空で薄れる。雨と船の陰で色が変わる', () => {
	const air = createHaze();
	const fog = new THREE.FogExp2();
	const sample = (hour: number, month: number, wet = 0, height = 0, shade = 0, time = 0) => {
		const sky = sampleSky(hour, month);
		assert.ok('capsuleDay' in sky && typeof sky.capsuleDay === 'number');
		const sun = new THREE.Vector3(12 - hour, Math.sin(sky.sunElevation * 0.83), -1);
		const u = {
			day: { value: sky.capsuleDay }, cloud: { value: wet }, orbit: { value: height },
			time: { value: time }, sun: { value: sun }, sunset: { value: 0 }, shade: { value: shade },
		};
		air.update(u, fog, cityLighting(hour, { capsuleDay: sky.capsuleDay, overcast: wet }).fog);
		assert.ok(fog.density > 0 && Number.isFinite(fog.density));
		assert.ok(fog.color.toArray().every(c => c >= 0 && c <= 1));
		assert.ok(air.flow.value.toArray().every(v => v >= 0 && v < 1));
		return { fog: fog.density, damp: air.damp.value, light: fog.color.r, sun: air.sunward.value.r };
	};
	for (const month of [1, 6, 12]) {
		const { rise, set } = sunTimes(month);
		const morning = sample(rise, month);
		const noon = sample(12, month);
		const rain = sample(12, month, 0.85);
		assert.ok(morning.damp > noon.damp && morning.fog > noon.fog);
		assert.ok(morning.damp > sample(set, month).damp);
		assert.ok(morning.damp > sample(0, month).damp);
		assert.ok(rain.fog > noon.fog && rain.sun < noon.sun);
		assert.ok(sample(12, month, 0, 1).fog < noon.fog);
		assert.ok(sample(12, month, 0, 0, 1).light < noon.light);
		assert.deepEqual(sample(12, month, 0, 0, 0, 14400), noon);
		assert.ok(air.flow.value.length() > 0);
		assert.deepEqual(sample(12, month), noon);
		assert.equal(air.flow.value.length(), 0);
	}
});

test('池と遊歩道の靄は一つの描画にまとめ、鏡像から外す。空と共用する雲のテクスチャは破棄しない', () => {
	const parent = new THREE.Group();
	const field = new THREE.DataTexture();
	let disposed = 0;
	field.addEventListener('dispose', () => disposed++);
	const u = {
		field, air: createHaze(), time: uniform(0), day: uniform(0), sunset: uniform(0), cloud: uniform(0), shade: uniform(0),
	};
	const counts: number[] = [];
	for (const quality of [TIER_PRESETS.low, TIER_PRESETS.medium]) {
		const fog = createGardenMist(parent, u, quality);
		assert.equal(parent.children.length, 1);
		const mesh = parent.children[0];
		assert.ok(mesh instanceof THREE.InstancedMesh);
		assert.ok(mesh.material instanceof THREE.MeshBasicNodeMaterial);
		assert.equal(mesh.material.depthWrite, false);
		assert.equal(mesh.material.fog, false);
		assert.ok(mesh.material.transparent && mesh.material.depthTest);
		assert.ok(mesh.count > 0 && mesh.count <= 6);
		counts.push(mesh.count);
		for (const rx of [3.235, 0.969]) {
			fog.update({ rx, rz: 3.85, cz: -1.85 });
			assert.deepEqual(mesh.scale.toArray(), [rx, 1, 3.85]);
			assert.equal(mesh.position.z, -1.85);
		}
		fog.reflecting(true);
		assert.equal(mesh.visible, false);
		fog.reflecting(false);
		assert.equal(mesh.visible, true);
		fog.dispose();
		assert.equal(parent.children.length, 0);
	}
	assert.ok(counts[0] < counts[1]);
	assert.equal(disposed, 0);
	field.dispose();
});
