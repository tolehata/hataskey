/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 天井に渡した電球のガーランド。たるんだ線に沿って電球を並べ、風でわずかに揺らす。
// 電球そのものは HDR で明るく光らせ、にじみ（ブルーム）で温かく見せる。照らす光は線ごとに1つだけ置く。

import * as THREE from 'three/webgpu';
import { uniform, color, mix, float, hash, positionWorld, floor } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 線の両端と、まん中のたるみ
const STRANDS = [
	{ a: [-3.95, 2.66, -1.95], b: [3.95, 2.66, -1.95], sag: 0.34 },
	{ a: [-3.95, 2.66, 1.6], b: [3.95, 2.66, -0.9], sag: 0.42 },
	{ a: [-3.95, 2.66, -0.6], b: [3.95, 2.66, 2.6], sag: 0.38 },
];
const SPACING = 0.42;

function catenary(a, b, sag, t, out) {
	out.lerpVectors(a, b, t);
	out.y -= sag * 4 * t * (1 - t);
	return out;
}

export function createStringLights(scene, quality) {
	const uGlow = uniform(1);
	const groups = [];
	const lights = [];
	const bulbMat = new THREE.MeshBasicNodeMaterial();
	// 電球ごとに少しだけ色と明るさを変える（揃いすぎると作り物に見える）
	const v = hash(floor(positionWorld.x.mul(7)).add(floor(positionWorld.z.mul(7)).mul(31)).add(1000));
	bulbMat.colorNode = mix(color('#ffb15a'), color('#ffd59a'), v).mul(float(4.5).add(v.mul(2))).mul(uGlow);
	const cordMat = new THREE.MeshStandardNodeMaterial({ color: '#121212', roughness: 0.6 });
	const capMat = new THREE.MeshStandardNodeMaterial({ color: '#2a2622', roughness: 0.5, metalness: 0.6 });

	const tmp = new THREE.Vector3();
	for (const s of STRANDS) {
		const a = new THREE.Vector3(...s.a);
		const b = new THREE.Vector3(...s.b);
		// 揺れの軸は両端を結ぶ線。group をその線の上に置き、線のまわりに回す
		const pivot = new THREE.Group();
		pivot.position.copy(a);
		const axis = new THREE.Vector3().subVectors(b, a).normalize();
		pivot.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
		scene.add(pivot);
		const inner = new THREE.Group();
		pivot.add(inner);
		pivot.updateMatrix();
		const toLocal = new THREE.Matrix4().copy(pivot.matrix).invert();

		const pts = [];
		for (let i = 0; i <= 24; i++) pts.push(catenary(a, b, s.sag, i / 24, new THREE.Vector3()).applyMatrix4(toLocal));
		const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0045, 4, false), cordMat);
		inner.add(cord);

		const len = a.distanceTo(b);
		const n = Math.floor(len / SPACING);
		const bulbGeos = [];
		const capGeos = [];
		for (let i = 1; i < n; i++) {
			const t = i / n;
			catenary(a, b, s.sag, t, tmp).applyMatrix4(toLocal);
			const drop = 0.07;
			const bulb = new THREE.SphereGeometry(0.032, 12, 8);
			bulb.scale(1, 1.25, 1);
			bulb.translate(tmp.x, tmp.y - drop - 0.035, tmp.z);
			bulbGeos.push(bulb);
			const cap = new THREE.CylinderGeometry(0.014, 0.016, 0.035, 8);
			cap.translate(tmp.x, tmp.y - drop + 0.0, tmp.z);
			capGeos.push(cap);
			const wire = new THREE.CylinderGeometry(0.0025, 0.0025, drop, 4);
			wire.translate(tmp.x, tmp.y - drop / 2, tmp.z);
			capGeos.push(wire);
		}
		inner.add(new THREE.Mesh(mergeGeometries(bulbGeos), bulbMat));
		inner.add(new THREE.Mesh(mergeGeometries(capGeos), capMat));

		// 線のまん中に、暖かい光を1つ
		const mid = catenary(a, b, s.sag, 0.5, new THREE.Vector3());
		const light = new THREE.PointLight('#ffb067', 0.9, 6, 2);
		light.position.copy(mid).y -= 0.15;
		scene.add(light);
		lights.push(light);
		groups.push({ pivot, inner, phase: Math.random() * 6 });
	}

	let t = 0;
	// 灯りの点光源は、にじみ（bloom）のある画質だけ景色の光に入れる（2026-12-09）。強さ 0 でも、光に入っている間は
	// three が景色じゅうの素材の色の計算に数えるので、低い画質の 1 コマを重くしていた。
	// 入れ外しで光の数が変わると、素材の組み直し（1 秒ほど）が走るが、それは画質を替えた瞬間の 1 度だけ
	let lightsOn = quality.bloom;
	for (const l of lights) l.visible = lightsOn;

	return {
		update(dtMs, ctx) {
			t += dtMs / 1000;
			const wind = ctx.weather.wind.strength;
			for (const g of groups) g.inner.rotation.x = Math.sin(t * 0.9 + g.phase) * 0.05 * wind + 0.02 * wind;
			// 昼はほとんど目立たず、夕方から灯る
			const night = 1 - ctx.sky.capsuleDay * 0.85;
			uGlow.value = 0.25 + 0.75 * night;
			for (const l of lights) l.intensity = lightsOn ? 0.9 * night : 0;
		},
		setQuality(q) {
			lightsOn = q.bloom;
			for (const l of lights) l.visible = lightsOn;
		},
	};
}
