/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 天井に渡した電球のガーランド。たるんだ線に沿って電球を並べ、風でわずかに揺らす。
// 電球そのものは HDR で明るく光らせ、にじみ（ブルーム）で温かく見せる。照らす光は線ごとに1つだけ置く。

import * as THREE from 'three/webgpu';
import { uniform, color, mix, float, normalView, attribute, abs, smoothstep, uv, fwidth, vec3 } from 'three/tsl';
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

export function createStringLights(scene, quality, visibility = null) {
	const uGlow = uniform(1);
	const groups = [];
	const lights = [];
	// コード・口金・電球を 1 本の紐につき 1 描画へ。温度は位置から求めず、
	// 電球ごとに固定して、風で揺れたときに色や明るさが変わらないようにする。
	const strandMat = new THREE.MeshBasicNodeMaterial();
	const part = attribute('aBulb', 'vec3');
	const height = uv().y;
	const edge = float(1).sub(abs(normalView.z));
	const fresnel = edge.mul(edge);
	const brass = mix(color('#3e2c1c'), color('#89613b'), smoothstep(0.41, 0.78, normalView.x));
	const collar = smoothstep(0.3, 0.44, abs(height.sub(0.5)));
	const socket = mix(brass, color('#211a16'), collar).mul(part.y.add(0.26));
	const metal = mix(color('#17151a'), socket, part.x.mul(2).min(1));
	// 発光するのは小さなフィラメント。ガラスの外周は暗い琥珀色になり、縁だけ空を反射する。
	const glass = mix(vec3(1, 0.281, 0.052), vec3(1, 0.48, 0.153), part.z);
	const x = abs(normalView.x);
	const core = abs(height.sub(0.331).sub(x.mul(0.136)));
	const pixel = fwidth(core).min(0.165);
	const wire = float(1).sub(smoothstep(0.009, pixel.mul(0.57).add(0.035), core));
	const hot = wire.mul(float(1).sub(smoothstep(0.32, 0.63, x))).mul(float(1).sub(edge));
	const pool = float(1).sub(smoothstep(0.012, 0.49, abs(height.sub(0.342))));
	const intensity = part.y.mul(uGlow);
	const tint = glass.mul(pool.mul(0.66).add(0.146)).mul(float(1).sub(edge.mul(0.76)));
	const catchLight = vec3(0.121, 0.128, 0.14).mul(fresnel);
	const bulb = tint.add(vec3(1.84, 1.135, 0.363).mul(hot)).mul(intensity).add(catchLight);
	strandMat.colorNode = mix(metal, bulb, smoothstep(0.52, 0.88, part.x));
	// 低い位置で丸く、口金に向けてくびれる吹きガラス。
	const profile = [[0, -0.075], [0.021, -0.067], [0.032, -0.049], [0.031, -0.032], [0.016, -0.011], [0.013, 0.001]]
		.map(([r, y]) => new THREE.Vector2(r, y));

	const tmp = new THREE.Vector3();
	for (const [strand, s] of STRANDS.entries()) {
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
		const pieces = [];
		function add(g, kind, intensity, warmth) {
			const data = new Float32Array(g.attributes.position.count * 3);
			for (let j = 0; j < data.length; j += 3) {
				data[j] = kind;
				data[j + 1] = intensity;
				data[j + 2] = warmth;
			}
			g.setAttribute('aBulb', new THREE.BufferAttribute(data, 3));
			pieces.push(g);
		}
		add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 34, 0.0045, 3, false), 0, 0, 0);
		const n = Math.floor(a.distanceTo(b) / SPACING);
		for (let i = 1; i < n; i++) {
			const t = i / n;
			catenary(a, b, s.sag, t, tmp).applyMatrix4(toLocal);
			const phase = i * 41.6 + strand * 3.28;
			const drop = 0.069 + 0.008 * Math.sin(phase);
			const energy = 1.29 + Math.sin(phase * 1.745) * 0.22;
			const warmth = 0.5 + 0.5 * Math.cos(phase);
			const bulb = new THREE.LatheGeometry(profile, 14);
			bulb.translate(tmp.x, tmp.y - drop - 0.016, tmp.z);
			add(bulb, 1, energy, warmth);
			const cap = new THREE.CylinderGeometry(0.012, 0.016, 0.034, 8, 1, true);
			cap.translate(tmp.x, tmp.y - drop, tmp.z);
			add(cap, 0.5, 0.62, warmth);
			const wire = new THREE.CylinderGeometry(0.0025, 0.0025, drop, 4, 1, true);
			wire.translate(tmp.x, tmp.y - drop / 2, tmp.z);
			add(wire, 0, 0, 0);
		}
		const garland = new THREE.Mesh(mergeGeometries(pieces), strandMat);
		garland.name = 'campfire / garland';
		inner.add(garland);
		if (visibility) {
			// 両端をつないだ軸のまわりで最大 ±0.07 rad 揺れる。
			// カメラを止めても揺れが描画範囲からはみ出さない幅を取る。
			const pos = garland.geometry.attributes.position;
			let reach = 0;
			for (let i = 0; i < pos.count; i++) reach = Math.max(reach, Math.hypot(pos.getY(i), pos.getZ(i)));
			visibility.add(garland, reach * 0.14);
		}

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
			uGlow.value = 0.083 + 0.917 * night;
			for (const l of lights) l.intensity = lightsOn ? 0.9 * night : 0;
		},
		setQuality(q) {
			lightsOn = q.bloom;
			for (const l of lights) l.visible = lightsOn;
		},
	};
}
