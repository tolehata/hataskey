/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火。コルテン鋼の鉢、割った薪（樹皮・焦げ・赤く息づく割れ目）、熾火の山、
// 揺らぎを重ねた HDR の炎（芯は白く、根元はわずかに青）、うっすらとした煙、立ちのぼる火の粉、
// ときどき薪がはぜて飛ぶ火の粉。火全体の明るさの揺れは ±10% 以内・2Hz 以下にして、目が疲れないようにする。

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { flicker } from '../logic/flicker.js';
import { SparkBursts } from '../logic/spark-bursts.js';
import { createRng } from '../logic/rng.js';
import {
	Fn, uniform, uniformArray, vec2, vec3, vec4, float, mix, smoothstep, abs, pow, uv, time, exp, atan, max, min,
	mx_fractal_noise_float, mx_fractal_noise_vec3, mx_noise_float, mx_worley_noise_vec2,
	positionWorld, normalWorld, color, instanceIndex, hash, fract, sin, cos, length, clamp, step, attribute, cameraViewMatrix,
} from 'three/tsl';

export const FIRE_POS = new THREE.Vector3(0, 0, -0.6);
const EMBERS = 70;
const SMOKE = 18;
const BURST_SLOTS = 4;
const SPARKS_PER_BURST = 36;

// 炎と火の粉の色（HDR。トーンマッピングとにじみで柔らかく見せる）
const EMBER_HOT = vec3(1.0, 0.82, 0.5);
const EMBER_COOL = vec3(1.0, 0.28, 0.05);

/** 温度（0〜1）から、炎の HDR の色を返す。赤 → 橙 → 黄 → 白 */
const fireRamp = Fn(([t]) => {
	const c = mix(vec3(0.5, 0.05, 0.01), vec3(1.0, 0.2, 0.025).mul(1.2), smoothstep(0.0, 0.3, t)).toVar();
	c.assign(mix(c, vec3(1.0, 0.42, 0.07).mul(2.0), smoothstep(0.25, 0.6, t)));
	c.assign(mix(c, vec3(1.0, 0.7, 0.3).mul(3.2), smoothstep(0.55, 0.85, t)));
	c.assign(mix(c, vec3(1.0, 0.9, 0.72).mul(4.6), smoothstep(0.82, 1.0, t)));
	return c;
});

/** 揺れる炎の板の材質。uv の下が根元、上が先。 */
function makeFlameMaterial(seed, uWind, uStoke, uGlow, uFlicker, uDay) {
	const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
	// 前もって色に不透明度を掛けておく合成：夜は光を足すように、昼は形が見えるように
	m.blending = THREE.CustomBlending;
	m.blendSrc = THREE.OneFactor;
	m.blendDst = THREE.OneMinusSrcAlphaFactor;
	m.blendSrcAlpha = THREE.OneFactor;
	m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;

	const density = Fn(() => {
		const u = uv();
		const y = u.y;
		// 風で先が流れる
		const x = u.x.sub(0.5).mul(2).sub(uWind.x.mul(y.mul(y)).mul(1.4));
		const t = time.add(seed * 17.0);
		const p = vec3(x.mul(1.5), y.mul(2.3).sub(t.mul(1.9)), t.mul(0.18).add(seed));
		// 揺らぎで揺らぎをゆがめると、炎らしい舌の形になる
		const q = mx_fractal_noise_vec3(p.mul(0.7), 2, 2.0, 0.5);
		const n = mx_fractal_noise_float(p.add(q.mul(0.75)), 4, 2.0, 0.5);
		const halfW = mix(float(0.82), float(0.05), pow(y, 0.72)).mul(n.mul(0.18).add(1));
		const dx = abs(x.add(n.mul(0.26).mul(y.add(0.12))));
		const body = float(1).sub(smoothstep(halfW.mul(0.25), halfW, dx));
		const tip = float(1).sub(smoothstep(0.3, 1.0, y.add(n.mul(0.38)).sub(uStoke.mul(0.08))));
		const base = smoothstep(0.0, 0.07, y);
		return clamp(body.mul(tip).mul(base).mul(n.mul(0.35).add(0.95)), 0, 1);
	});
	const d = density();
	const shade = Fn(() => {
		const y = uv().y;
		// 芯（根元のまん中）だけが白く、外と先は赤い
		const temp = pow(d, 1.6).mul(float(1.15).sub(y.mul(0.75)));
		const c = fireRamp(clamp(temp, 0, 1)).toVar();
		// 根元のわずかな青
		const blue = smoothstep(0.13, 0.0, y).mul(smoothstep(0.25, 0.7, d));
		c.assign(mix(c, vec3(0.22, 0.42, 1.0).mul(2.2), blue.mul(0.55)));
		return c.mul(uGlow.mul(0.35).add(0.65)).mul(uFlicker);
	})();
	const alpha = smoothstep(0.04, 0.4, d);
	m.colorNode = shade.mul(alpha).mul(0.62);
	// 明るい空の前では、もう少し不透明にして炎の形を残す
	m.opacityNode = alpha.mul(mix(float(0.36), float(0.72), uDay));
	return m;
}

/** 薪 1 本の形。割った薪は扇形、丸太は円。樹皮か割れ面か木口かを頂点ごとに持たせる。 */
function makeLogGeometry(rng, { split, radius, length, seed }) {
	const shape = new THREE.Shape();
	const pts = [];
	if (split) {
		const span = THREE.MathUtils.lerp(1.2, 2.0, rng());
		const a0 = rng() * Math.PI * 2;
		const a1 = a0 + span;
		const jag = () => (rng() - 0.5) * radius * 0.12;
		pts.push(new THREE.Vector2(jag() * 0.5, jag() * 0.5));
		for (let i = 1; i <= 3; i++) {
			const r = (radius * i) / 4;
			pts.push(new THREE.Vector2(Math.cos(a0) * r + jag(), Math.sin(a0) * r + jag()));
		}
		for (let i = 0; i <= 12; i++) {
			const a = a0 + (span * i) / 12;
			const r = radius * (1 + (rng() - 0.5) * 0.08);
			pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
		}
		for (let i = 3; i >= 1; i--) {
			const r = (radius * i) / 4;
			pts.push(new THREE.Vector2(Math.cos(a1) * r + jag(), Math.sin(a1) * r + jag()));
		}
	} else {
		for (let i = 0; i < 18; i++) {
			const a = (i / 18) * Math.PI * 2;
			const r = radius * (1 + (rng() - 0.5) * 0.1);
			pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
		}
	}
	shape.setFromPoints(pts);
	const geo = new THREE.ExtrudeGeometry(shape, { depth: length, steps: 1, bevelEnabled: true, bevelSize: radius * 0.06, bevelThickness: radius * 0.08, bevelSegments: 1, curveSegments: 4 });
	geo.computeVertexNormals();
	const pos = geo.attributes.position;
	const nrm = geo.attributes.normal;
	const n = pos.count;
	const bark = new Float32Array(n);
	const end = new Float32Array(n);
	const lp = new Float32Array(n * 3);
	const sd = new Float32Array(n).fill(seed);
	for (let i = 0; i < n; i++) {
		const x = pos.getX(i);
		const y = pos.getY(i);
		const z = pos.getZ(i);
		const nx = nrm.getX(i);
		const ny = nrm.getY(i);
		const nz = nrm.getZ(i);
		const r = Math.hypot(x, y) || 1;
		const radial = (nx * x + ny * y) / r;
		bark[i] = r > radius * 0.7 ? THREE.MathUtils.clamp((radial - 0.55) * 2.5, 0, 1) : 0;
		end[i] = THREE.MathUtils.smoothstep(Math.abs(nz), 0.55, 0.9);
		lp[i * 3] = x;
		lp[i * 3 + 1] = y;
		lp[i * 3 + 2] = z;
	}
	geo.setAttribute('aBark', new THREE.BufferAttribute(bark, 1));
	geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
	geo.setAttribute('aLp', new THREE.BufferAttribute(lp, 3));
	geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
	geo.computeBoundingBox();
	const c = new THREE.Vector3();
	geo.boundingBox.getCenter(c);
	geo.translate(-c.x, -c.y, -c.z);
	return geo;
}

function placeAlong(geo, from, to, roll) {
	const dir = new THREE.Vector3().subVectors(to, from);
	const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
	const m = new THREE.Matrix4().makeRotationZ(roll);
	m.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
	m.setPosition(new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5));
	geo.applyMatrix4(m);
	return geo;
}

export function createFire(scene, quality) {
	const root = new THREE.Group();
	root.position.copy(FIRE_POS);
	scene.add(root);
	const rng = createRng(20261202);

	const uGlow = uniform(1);
	const uFlicker = uniform(1);
	const uStoke = uniform(0);
	const uHeat = uniform(1);
	const uWind = uniform(new THREE.Vector2(0, 0));
	const uNow = uniform(0);
	const uDay = uniform(0);
	const uSparkFrac = uniform(Math.max(0.3, quality.particles));

	// ── 鉢：外は錆びたコルテン鋼、縁は丸めて厚く、内側はすすで黒い ──
	const prof = [
		[0.0, 0.085], [0.2, 0.085], [0.31, 0.115], [0.41, 0.175], [0.48, 0.25], [0.525, 0.32], [0.548, 0.355],
		[0.56, 0.366], [0.565, 0.378], [0.558, 0.39], [0.542, 0.392],
		[0.52, 0.366], [0.455, 0.29], [0.37, 0.21], [0.27, 0.16], [0.0, 0.14],
	];
	const INNER_FROM = 11;
	const bowlGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 72);
	{
		const count = bowlGeo.attributes.position.count;
		const inner = new Float32Array(count);
		for (let i = 0; i < count; i++) inner[i] = i % prof.length >= INNER_FROM ? 1 : (i % prof.length >= 8 ? 0.35 : 0);
		bowlGeo.setAttribute('aInner', new THREE.BufferAttribute(inner, 1));
	}
	const bowlMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0.3 });
	const aInner = attribute('aInner', 'float');
	bowlMat.colorNode = Fn(() => {
		const p = positionWorld;
		const n1 = mx_noise_float(p.mul(9)).mul(0.5).add(0.5);
		const n2 = mx_noise_float(p.mul(38)).mul(0.5).add(0.5);
		// 雨の筋のような縦の濃淡
		const streak = mx_noise_float(vec3(p.x.mul(34), p.y.mul(2.5), p.z.mul(34))).mul(0.5).add(0.5);
		const rust = mix(color('#4a2414'), color('#8e4a26'), n1).toVar();
		rust.assign(mix(rust, color('#b0612f'), smoothstep(0.62, 0.9, n2).mul(0.6)));
		rust.mulAssign(mix(float(0.62), float(1.05), streak));
		const soot = mix(color('#0e0b0a'), color('#2a1c16'), n2.mul(0.6));
		return mix(rust, soot, aInner);
	})();
	bowlMat.roughnessNode = mix(float(0.82), float(0.95), aInner);
	bowlMat.emissiveNode = Fn(() => {
		// 内側の下の方は、熾火の熱で赤く光る
		const y = positionWorld.y;
		const heat = smoothstep(0.3, 0.15, y).mul(aInner);
		const n = mx_noise_float(positionWorld.mul(20).add(vec3(0, time.mul(0.2), 0))).mul(0.5).add(0.5);
		return vec3(1.0, 0.28, 0.06).mul(heat.mul(n.mul(0.8).add(0.4)).mul(1.4)).mul(uGlow.mul(0.6).add(0.4)).mul(uFlicker);
	})();
	const bowl = new THREE.Mesh(bowlGeo, bowlMat);
	bowl.castShadow = true;
	bowl.receiveShadow = true;
	root.add(bowl);
	// 鉢の足（低い輪）
	const footMat = new THREE.MeshStandardNodeMaterial({ color: '#1a1512', roughness: 0.7, metalness: 0.5 });
	const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.085, 48, 1, true), footMat);
	foot.position.y = 0.0425;
	foot.castShadow = true;
	root.add(foot);

	// ── 薪：テントのように立てかけた割り薪と、下に寝かせた丸太 ──
	const logGeos = [];
	const APEX = new THREE.Vector3(0.02, 0.6, -0.01);
	for (let i = 0; i < 6; i++) {
		const a = (i / 6) * Math.PI * 2 + 0.25 + (rng() - 0.5) * 0.25;
		const bottom = new THREE.Vector3(Math.cos(a) * 0.29, 0.17, Math.sin(a) * 0.29);
		const top = APEX.clone().add(new THREE.Vector3(Math.cos(a + 0.6) * 0.04, (rng() - 0.5) * 0.06, Math.sin(a + 0.6) * 0.04));
		top.add(top.clone().sub(bottom).normalize().multiplyScalar(0.07));
		const split = i !== 2 && i !== 5;
		const g = makeLogGeometry(rng, { split, radius: split ? 0.07 + rng() * 0.012 : 0.045 + rng() * 0.01, length: bottom.distanceTo(top), seed: rng() });
		logGeos.push(placeAlong(g, bottom, top, rng() * Math.PI * 2));
	}
	for (const [a, b] of [[[-0.33, 0.215, 0.1], [0.3, 0.235, 0.16]], [[-0.08, 0.235, -0.31], [0.14, 0.215, 0.3]]]) {
		const from = new THREE.Vector3(...a);
		const to = new THREE.Vector3(...b);
		const g = makeLogGeometry(rng, { split: false, radius: 0.05, length: from.distanceTo(to), seed: rng() });
		logGeos.push(placeAlong(g, from, to, rng() * 6));
	}
	const logs = new THREE.Mesh(mergeGeometries(logGeos), (() => {
		const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
		const aBark = attribute('aBark', 'float');
		const aEnd = attribute('aEnd', 'float');
		const aLp = attribute('aLp', 'vec3');
		const aSeed = attribute('aSeed', 'float');
		// 焦げの量：低いところほど焦げる。上の端は木の色が残る
		const charAmt = Fn(() => {
			const h = positionWorld.y;
			const n = mx_noise_float(aLp.mul(14).add(aSeed.mul(40))).mul(0.5).add(0.5);
			return clamp(smoothstep(0.62, 0.3, h).add(n.mul(0.5)).sub(0.2), 0, 1);
		})();
		const crack = Fn(() => {
			// 炭の亀甲模様（ワニ皮のような割れ）
			const w = mx_worley_noise_vec2(aLp.mul(vec3(46, 46, 16)).add(aSeed.mul(13)));
			return float(1).sub(smoothstep(0.0, 0.035, w.y.sub(w.x)));
		})();
		m.colorNode = Fn(() => {
			const ridge = mx_noise_float(vec3(aLp.x.mul(55), aLp.y.mul(55), aLp.z.mul(7))).mul(0.5).add(0.5);
			const barkC = mix(color('#1f1510'), color('#4d3828'), ridge);
			const grain = sin(aLp.z.mul(4).add(mx_noise_float(aLp.mul(vec3(30, 30, 3))).mul(3)).add(length(aLp.xy).mul(140))).mul(0.5).add(0.5);
			const woodC = mix(color('#8c6644'), color('#c49a6c'), grain.mul(0.6).add(0.2));
			const rings = fract(length(aLp.xy).mul(90).add(mx_noise_float(aLp.mul(30)).mul(0.6)));
			const endC = mix(color('#4a3220'), color('#7a5838'), smoothstep(0.2, 0.5, rings).mul(smoothstep(0.9, 0.6, rings)));
			const base = mix(mix(woodC, barkC, aBark), endC, aEnd).toVar();
			// 割れ目は深く暗い（光るのは熱いところだけ）
			const charC = mix(color('#1c1816'), color('#060505'), crack);
			base.assign(mix(base, charC, charAmt));
			// 上を向いた焦げには白い灰
			const ash = smoothstep(0.55, 0.95, normalWorld.y).mul(charAmt).mul(0.45);
			return mix(base, color('#8f8984'), ash);
		})();
		m.roughnessNode = mix(float(0.9), float(0.98), charAmt);
		m.emissiveNode = Fn(() => {
			const h = positionWorld.y;
			// 割れ目がゆっくり息をするように赤く光る
			const breath = mx_noise_float(aLp.mul(11).add(vec3(0, time.mul(0.32), aSeed.mul(9)))).mul(0.5).add(0.5);
			const low = smoothstep(0.55, 0.2, h);
			const glow = crack.mul(charAmt).mul(pow(breath, 1.6)).mul(low.mul(0.85).add(0.15)).toVar();
			// 火の中の木口は芯まで赤い
			glow.addAssign(aEnd.mul(low).mul(breath).mul(0.6));
			const t = clamp(glow.mul(uHeat), 0, 1);
			const c = mix(vec3(0.7, 0.07, 0.01), vec3(1.0, 0.34, 0.05).mul(1.8), t);
			return c.mul(t.mul(1.3)).mul(uGlow.mul(0.55).add(0.45)).mul(uFlicker);
		})();
		return m;
	})());
	logs.castShadow = true;
	logs.receiveShadow = true;
	root.add(logs);

	// ── 熾火：灰の床と、赤く息づく炭のかたまり ──
	const coalGeos = [];
	for (let i = 0; i < 80; i++) {
		const r = Math.sqrt(rng()) * 0.34;
		const a = rng() * Math.PI * 2;
		const s = THREE.MathUtils.lerp(0.022, 0.055, rng() * rng());
		const g = new THREE.DodecahedronGeometry(s, 0);
		g.scale(1 + rng() * 0.6, 0.55 + rng() * 0.3, 1 + rng() * 0.4);
		g.rotateY(rng() * 6);
		g.rotateX((rng() - 0.5) * 0.6);
		g.translate(Math.cos(a) * r, 0.15 + 0.07 * (1 - r / 0.34) + s * 0.3, Math.sin(a) * r);
		const sd = new Float32Array(g.attributes.position.count).fill(rng());
		g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
		g.deleteAttribute('uv');
		coalGeos.push(g);
	}
	const coalMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
	const cSeed = attribute('aSeed', 'float');
	const coalHeat = Fn(() => {
		const p = positionWorld;
		const rr = length(p.xz.sub(vec2(FIRE_POS.x, FIRE_POS.z)));
		const breath = mx_noise_float(p.mul(16).add(vec3(cSeed.mul(20), time.mul(0.28), 0))).mul(0.5).add(0.5);
		const w = mx_worley_noise_vec2(p.mul(70));
		const vein = float(1).sub(smoothstep(0.0, 0.12, w.y.sub(w.x)));
		const center = smoothstep(0.36, 0.05, rr);
		// 上を向いた面は灰をかぶって暗く、横や下の隙間ほど赤い
		const under = smoothstep(0.9, 0.2, normalWorld.y);
		return clamp(center.mul(breath).mul(vein.mul(0.7).add(under.mul(0.6))).mul(cSeed.mul(0.6).add(0.6)), 0, 1);
	})();
	coalMat.colorNode = Fn(() => {
		const ash = smoothstep(0.5, 0.95, normalWorld.y).mul(mx_noise_float(positionWorld.mul(60)).mul(0.5).add(0.5));
		return mix(color('#141110'), color('#7d7570'), ash.mul(0.7));
	})();
	coalMat.emissiveNode = Fn(() => {
		const t = coalHeat.mul(uHeat);
		return fireRamp(clamp(t.mul(0.55), 0, 1)).mul(t).mul(uGlow.mul(0.5).add(0.5)).mul(uFlicker);
	})();
	const coals = new THREE.Mesh(mergeGeometries(coalGeos), coalMat);
	coals.receiveShadow = true;
	root.add(coals);
	const ashMat = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
	ashMat.colorNode = Fn(() => mix(color('#2a2523'), color('#6d6661'), mx_noise_float(positionWorld.mul(40)).mul(0.5).add(0.5)))();
	ashMat.emissiveNode = Fn(() => {
		const n = mx_noise_float(positionWorld.mul(24).add(vec3(0, time.mul(0.2), 0))).mul(0.5).add(0.5);
		const rr = length(positionWorld.xz.sub(vec2(FIRE_POS.x, FIRE_POS.z)));
		return vec3(1.0, 0.25, 0.04).mul(pow(n, 3).mul(smoothstep(0.38, 0.1, rr)).mul(2.0)).mul(uHeat).mul(uGlow.mul(0.5).add(0.5));
	})();
	const ash = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), ashMat);
	ash.rotation.x = -Math.PI / 2;
	ash.position.y = 0.168;
	root.add(ash);

	// ── 炎：カメラの方を向く板を重ねる（真ん中の大きな炎と、薪から立つ小さな舌） ──
	const flames = new THREE.Group();
	flames.position.y = 0.18;
	root.add(flames);
	const flameDefs = [
		{ seed: 0.0, w: 0.72, h: 1.2, x: 0, z: 0 },
		{ seed: 3.1, w: 0.44, h: 0.82, x: -0.13, z: 0.05 },
		{ seed: 7.7, w: 0.42, h: 0.78, x: 0.14, z: -0.04 },
		{ seed: 11.3, w: 0.3, h: 0.54, x: 0.05, z: 0.13 },
		{ seed: 5.9, w: 0.3, h: 0.58, x: -0.06, z: -0.13 },
		{ seed: 13.7, w: 0.22, h: 0.36, x: 0.22, z: 0.09 },
		{ seed: 2.3, w: 0.22, h: 0.4, x: -0.22, z: -0.06 },
	];
	const flameMeshes = flameDefs.map((def, i) => {
		const geo = new THREE.PlaneGeometry(def.w, def.h);
		geo.translate(0, def.h / 2, 0);
		const mesh = new THREE.Mesh(geo, makeFlameMaterial(def.seed, uWind, uStoke, uGlow, uFlicker, uDay));
		mesh.position.set(def.x, 0, def.z);
		mesh.renderOrder = 20 + (i === 0 ? 1 : 0);
		mesh.userData.phase = rng() * 10;
		flames.add(mesh);
		return mesh;
	});
	function applyFlameCount(q) {
		const n = q.particles < 0.5 ? 3 : flameDefs.length;
		flameMeshes.forEach((m, i) => { m.visible = i < n; });
	}
	applyFlameCount(quality);

	// 夜に火のまわりをぼんやり明るくする光のにじみ
	const haloMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	haloMat.colorNode = color('#ff7a30');
	haloMat.opacityNode = Fn(() => {
		const d = length(uv().sub(0.5)).mul(2);
		return pow(clamp(float(1).sub(d), 0, 1), 2.6).mul(0.22).mul(uGlow).mul(uFlicker);
	})();
	const halo = new THREE.Sprite(haloMat);
	halo.scale.setScalar(2.2);
	halo.position.y = 0.6;
	halo.renderOrder = 19;
	root.add(halo);

	// ── 立ちのぼる火の粉（時間から位置を決めるので、毎フレームの計算はいらない） ──
	const emberMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	{
		const s1 = hash(instanceIndex.add(11));
		const s2 = hash(instanceIndex.add(101));
		const s3 = hash(instanceIndex.add(211));
		const life = mix(2.2, 4.4, s1);
		const phase = fract(time.div(life).add(s2));
		const rise = mix(1.0, 2.0, s3).mul(uStoke.mul(0.4).add(1));
		const ang = s1.mul(Math.PI * 2);
		const r0 = s2.mul(0.2);
		const drift = phase.mul(phase);
		const curl = sin(time.mul(mix(0.8, 1.6, s3)).add(s1.mul(30))).mul(0.12).mul(phase);
		emberMat.positionNode = vec3(
			cos(ang).mul(r0).add(curl).add(uWind.x.mul(drift).mul(1.8)),
			float(0.4).add(phase.mul(rise)),
			sin(ang).mul(r0).add(cos(time.mul(0.9).add(s2.mul(30))).mul(0.1).mul(phase)).add(uWind.y.mul(drift).mul(1.8)),
		);
		const sz = mix(0.008, 0.02, s3).mul(float(1).sub(phase.mul(0.5)));
		emberMat.scaleNode = vec2(sz, sz.mul(2.2));
		emberMat.rotationNode = uWind.x.mul(-0.8).mul(phase);
		const twinkle = sin(time.mul(mix(7.0, 15.0, s1)).add(s2.mul(60))).mul(0.35).add(0.65);
		emberMat.colorNode = mix(EMBER_HOT.mul(5.0), EMBER_COOL.mul(1.6), smoothstep(0.1, 0.9, phase)).mul(twinkle);
		emberMat.opacityNode = Fn(() => {
			const d = length(uv().sub(0.5).mul(vec2(1, 1))).mul(2);
			const disc = pow(clamp(float(1).sub(d), 0, 1), 1.5);
			const fade = smoothstep(0.0, 0.06, phase).mul(float(1).sub(smoothstep(0.6, 1.0, phase)));
			return disc.mul(fade);
		})();
	}
	const embers = new THREE.Sprite(emberMat);
	embers.count = Math.round(EMBERS * quality.particles);
	embers.frustumCulled = false;
	embers.renderOrder = 22;
	root.add(embers);

	// ── はぜる火の粉：枠ごとに「起点・始まった時刻・強さ・種」を渡し、あとはシェーダーで飛ばす ──
	const burstA = uniformArray(Array.from({ length: BURST_SLOTS }, () => new THREE.Vector4(0, 0.4, 0, -100)), 'vec4');
	const burstB = uniformArray(Array.from({ length: BURST_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4');
	const sparkMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	{
		const slot = instanceIndex.div(SPARKS_PER_BURST);
		const local = float(instanceIndex.mod(SPARKS_PER_BURST));
		const A = burstA.element(slot);
		const B = burstB.element(slot);
		const strength = B.x;
		const bseed = B.y.mul(977.0);
		const r1 = hash(local.add(bseed).add(1.0));
		const r2 = hash(local.add(bseed).add(57.0));
		const r3 = hash(local.add(bseed).add(131.0));
		const r4 = hash(local.add(bseed).add(263.0));
		const age = uNow.sub(A.w);
		const life = mix(0.45, 1.5, r2).mul(strength.mul(0.5).add(0.6));
		// 弱いはぜ方では飛ぶ火の粉の数も少ない
		const used = step(r4, strength.mul(0.85).add(0.15)).mul(step(local, uSparkFrac.mul(SPARKS_PER_BURST)));
		const alive = step(0.0, age).mul(step(age, life)).mul(used);
		const speed = mix(1.0, 3.4, r1).mul(strength.mul(0.7).add(0.45));
		const theta = r3.mul(Math.PI * 2);
		const elev = mix(0.45, 1.4, r4);
		const v0 = vec3(cos(elev).mul(cos(theta)), sin(elev), cos(elev).mul(sin(theta))).mul(speed);
		const k = float(2.2);
		const ek = exp(k.negate().mul(age));
		const wind3 = vec3(uWind.x, 0, uWind.y);
		const disp = v0.mul(float(1).sub(ek).div(k)).add(vec3(0, -0.55, 0).mul(age.mul(age))).add(wind3.mul(age.mul(age)).mul(0.9));
		sparkMat.positionNode = A.xyz.add(disp);
		// 進む向きに少し伸ばす（画面の上での向き）
		const vel = v0.mul(ek).add(vec3(0, -1.1, 0).mul(age)).add(wind3.mul(age).mul(1.8));
		const vView = cameraViewMatrix.mul(vec4(vel, 0)).xy;
		sparkMat.rotationNode = atan(vView.y, vView.x).sub(Math.PI / 2);
		const w = mix(0.007, 0.015, r2).mul(alive);
		sparkMat.scaleNode = vec2(w, w.add(length(vel).mul(0.022).mul(alive)));
		const temp = clamp(float(1).sub(age.div(life)), 0, 1);
		sparkMat.colorNode = mix(EMBER_COOL.mul(1.8), EMBER_HOT.mul(11.0), pow(temp, 1.4));
		sparkMat.opacityNode = Fn(() => {
			const d = length(uv().sub(0.5)).mul(2);
			return pow(clamp(float(1).sub(d), 0, 1), 1.2).mul(alive).mul(smoothstep(0.0, 0.04, age)).mul(smoothstep(0.0, 0.25, temp));
		})();
	}
	const sparks = new THREE.Sprite(sparkMat);
	sparks.count = BURST_SLOTS * SPARKS_PER_BURST;
	sparks.frustumCulled = false;
	sparks.renderOrder = 23;
	root.add(sparks);

	// ── うっすらとした煙（昼はわずかに見え、夜は火に下から照らされる） ──
	const smokeMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
	{
		const s1 = hash(instanceIndex.add(401));
		const s2 = hash(instanceIndex.add(503));
		const life = mix(6.0, 9.0, s1);
		const phase = fract(time.div(life).add(s2));
		const curl = sin(time.mul(0.35).add(s1.mul(20))).mul(0.25).mul(phase);
		smokeMat.positionNode = vec3(
			curl.add(uWind.x.mul(phase.mul(phase)).mul(2.6)),
			float(1.0).add(phase.mul(1.5)),
			cos(time.mul(0.3).add(s2.mul(20))).mul(0.2).mul(phase).add(uWind.y.mul(phase).mul(1.5)),
		);
		smokeMat.scaleNode = vec2(mix(0.35, 1.5, phase), mix(0.35, 1.5, phase));
		smokeMat.rotationNode = s1.mul(6.28).add(time.mul(0.1).mul(s2.sub(0.5)));
		smokeMat.colorNode = mix(vec3(0.42, 0.28, 0.2).mul(uGlow.mul(0.8).add(0.2)), mix(vec3(0.16, 0.16, 0.18), vec3(0.62, 0.62, 0.64), uDay), smoothstep(0.0, 0.5, phase));
		smokeMat.opacityNode = Fn(() => {
			const p = uv().sub(0.5);
			const wisps = mx_noise_float(vec3(p.mul(3.2), s1.mul(30).add(time.mul(0.15)))).mul(0.5).add(0.5);
			const disc = smoothstep(0.5, 0.05, length(p));
			const fade = smoothstep(0.0, 0.2, phase).mul(float(1).sub(smoothstep(0.55, 1.0, phase)));
			return disc.mul(wisps).mul(fade).mul(0.075);
		})();
	}
	const smoke = new THREE.Sprite(smokeMat);
	smoke.count = Math.round(SMOKE * quality.particles);
	smoke.frustumCulled = false;
	smoke.renderOrder = 24;
	root.add(smoke);

	// ── 火の明かり（影のある画質では影を落とす） ──
	// 影は、影のある画質だけ落とす（castShadow）。以前はどの画質でも影ありで作り、影を切る画質では shadow.intensity を 0 に
	// していた（castShadow を後から書き換えると、three が景色じゅうの素材を組み直して 1 秒ほど固まるため）。
	// しかし強さ 0 の影でも、景色じゅうの素材が点光源の影の絵を毎回何度も引くので、低い画質の 1 コマを重くしていた（2026-12-09）。
	// 固まるのは画質を替えた瞬間の 1 度だけなので、ふだんのコマの軽さを取る
	const light = new THREE.PointLight('#ff9a4a', 6, 0, 2);
	light.position.set(0, 0.78, 0);
	light.castShadow = !!quality.shadows;
	light.shadow.mapSize.set(512, 512);
	light.shadow.bias = -0.004;
	light.shadow.radius = 3;
	light.shadow.camera.near = 0.1;
	light.shadow.camera.far = 9;
	// 影は毎コマ描き直さない（main の ShadowSchedule が描くコマを決める）。
	// 最初の1回は必ず描く（本画面が描かれていない影の板を先に使うと、あとで板の大きさが変わったときに
	// 捨てられた板を使い続けて、本画面の描画がまるごと無効になる）
	light.shadow.autoUpdate = false;
	light.shadow.needsUpdate = true;
	root.add(light);
	const warmA = new THREE.Color('#ff8a3a');
	const warmB = new THREE.Color('#ffb066');

	// 押せる範囲（見えない円柱）
	const pickTarget = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.6, 1.7, 12), new THREE.MeshBasicNodeMaterial());
	pickTarget.position.y = 0.85;
	pickTarget.visible = false;
	root.add(pickTarget);

	const bursts = new SparkBursts({ rng: Math.random });
	const camLocal = new THREE.Vector3();
	let nowSec = 0;
	let lastStoke = 0;
	let popFlash = 0;
	let onPop = null;

	function startBurst(b) {
		const a = Math.random() * Math.PI * 2;
		const r = Math.random() * 0.2;
		burstA.array[b.slot].set(Math.cos(a) * r, 0.3 + Math.random() * 0.2, Math.sin(a) * r, nowSec);
		burstB.array[b.slot].set(b.strength, b.seed, 0, 0);
		popFlash = Math.max(popFlash, 0.12 * b.strength);
		onPop?.(b.strength);
	}

	return {
		pickTarget,
		/** 影を落とす点光源（描き直しは main が決める） */
		get shadowLight() { return light; },
		/** 火の影を描くかどうか */
		get shadowOn() { return light.castShadow; },
		/** はぜたときに呼ぶ（音を鳴らすため） */
		set onPop(fn) { onPop = fn; },
		/** 確認用：すぐにはぜさせる */
		pop(strength = 1) { startBurst(bursts.pop(strength)); },
		update(dtMs, ctx) {
			nowSec += dtMs / 1000;
			uNow.value = nowSec;
			const s = ctx.sky;
			const f = flicker(ctx.timeSec);
			const stoke = ctx.stoke ?? 0;
			// 薪をくべたら、すぐに強くはぜる
			if (stoke - lastStoke > 0.05) startBurst(bursts.pop(1));
			lastStoke = stoke;
			for (const b of bursts.update(dtMs)) startBurst(b);
			popFlash *= Math.exp(-dtMs / 180);

			uFlicker.value = f;
			uGlow.value = s.fireGlow;
			uDay.value = s.capsuleDay;
			uStoke.value = stoke;
			uHeat.value = 0.85 + 0.35 * stoke + popFlash;
			const w = ctx.weather?.wind;
			if (w) uWind.value.set(Math.sin(w.dir) * w.strength * 0.5, -Math.cos(w.dir) * w.strength * 0.2);
			light.intensity = (1.0 + 3.2 * s.fireGlow) * (1 + 0.35 * stoke) * f * (1 + popFlash);
			light.color.copy(warmA).lerp(warmB, (f - 0.9) * 5);
			flames.scale.set(1 + 0.12 * stoke, 1 + 0.35 * stoke, 1 + 0.12 * stoke);
			halo.scale.setScalar(2.2 * (1 + 0.25 * stoke));
			// 炎の板はいつもカメラの方を向ける（縦の軸だけで回す）。高さは板ごとにゆっくり違えて揺らす
			if (ctx.camera) {
				camLocal.copy(ctx.camera.position);
				root.worldToLocal(camLocal);
				const a = Math.atan2(camLocal.x, camLocal.z);
				for (const m of flameMeshes) {
					m.rotation.y = a;
					const ph = m.userData.phase;
					m.scale.y = 1 + Math.sin(ctx.timeSec * 1.3 + ph) * 0.05 + Math.sin(ctx.timeSec * 0.7 + ph * 2) * 0.04;
				}
			}
		},
		setQuality(q) {
			embers.count = Math.round(EMBERS * q.particles);
			uSparkFrac.value = Math.max(0.3, q.particles);
			smoke.count = Math.round(SMOKE * q.particles);
			applyFlameCount(q);
			light.castShadow = !!q.shadows;
		},
	};
}
