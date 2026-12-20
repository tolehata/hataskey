/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火。コルテン鋼の鉢、割った薪（樹皮・焦げ・赤く息づく割れ目）、熾火の山、
// 揺らぎを重ねた HDR の炎（芯は金色に、根元はわずかに青）、うっすらとした煙、立ちのぼる火の粉、
// ときどき薪がはぜて飛ぶ火の粉。火全体の明るさの揺れは ±10% 以内・2Hz 以下にして、目が疲れないようにする。

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceField } from './surface-field.js';
import { flicker } from '../logic/flicker.js';
import { SparkBursts } from '../logic/spark-bursts.js';
import { createRng } from '../logic/rng.js';
import {
	Fn, uniform, uniformArray, vec2, vec3, vec4, float, mix, smoothstep, abs, pow, uv, time, exp, atan, max,
	texture, positionGeometry,
	positionWorld, normalWorld, color, instanceIndex, hash, fract, sin, cos, length, clamp, step, attribute, cameraViewMatrix,
} from 'three/tsl';

export const FIRE_POS = new THREE.Vector3(0, 0, -0.6);
const EMBERS = 70;
const SMOKE = 12;
const BURST_SLOTS = 4;
const SPARKS_PER_BURST = 36;

// 炎と火の粉の色（HDR。トーンマッピングとにじみで柔らかく見せる）
const EMBER_HOT = vec3(1.0, 0.82, 0.5);
const EMBER_COOL = vec3(1.0, 0.28, 0.05);

/** 透明な舌の重なりを含めた色温度。黄色い芯にも階調を残し、先端は赤銅色に消える。 */
const fireRamp = Fn(([t]) => {
	const ember = mix(vec3(0.31, 0.015, 0.002), vec3(1.08, 0.107, 0.012), smoothstep(0.0, 0.32, t));
	const copper = mix(ember, vec3(1.93, 0.424, 0.026), smoothstep(0.26, 0.62, t));
	const gold = mix(copper, vec3(2.57, 0.925, 0.092), smoothstep(0.54, 0.86, t));
	return mix(gold, vec3(2.98, 1.69, 0.31), smoothstep(0.82, 1, t));
});

// 風と上昇流で先がほどける炎。同じ板の中で根元と先端の流速を変える。
function makeFlameMaterial(uFacing, uWind, uStoke, uGlow, uFlicker, uDay, uNow) {
	const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	const shape = attribute('aFlame', 'vec2');
	const seed = shape.x, phase = shape.y;
	const center = attribute('aOrigin', 'vec2');
	const height = uv().y;
	const tilt = height.mul(height);
	const flutter = sin(uNow.mul(1.3).add(phase)).mul(0.051).add(sin(uNow.mul(0.7).add(phase.mul(2))).mul(0.048));
	const lift = positionGeometry.y.mul(flutter.add(1));
	const curl = sin(phase.add(uNow.mul(3.15)).sub(height.mul(6.3)));
	const x = positionGeometry.x.add(sin(phase.add(uNow.mul(2.74))).mul(tilt).mul(0.046)).add(curl.mul(height).mul(0.037));
	const lean = tilt.mul(lift).mul(0.57);
	// 炎の根元は薪に巻き付く。中央の稜線を手前へ膨らませて、薪の陰から途中で現れる層を作る。
	const depth = positionGeometry.z.mul(float(1).sub(height)).mul(curl.mul(0.28).add(0.87));
	m.positionNode = vec3(center.x.add(uFacing.x.mul(x)).add(uFacing.y.mul(depth)).add(uWind.x.mul(lean)), lift,
		center.y.sub(uFacing.y.mul(x)).add(uFacing.x.mul(depth)).add(uWind.y.mul(lean)));
	// 前もって色に不透明度を掛けておく合成：夜は光を足すように、昼は形が見えるように
	m.blending = THREE.CustomBlending;
	m.blendSrc = THREE.OneFactor;
	m.blendDst = THREE.OneMinusSrcAlphaFactor;
	m.blendSrcAlpha = THREE.OneFactor;
	m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;

	const density = Fn(() => {
		const u = uv();
		const y = u.y;
		// 乱流の速度差で渦を引き伸ばす。高い位置では舌が二股に離れ、細く消える。
		const x = u.x.sub(0.5).mul(2);
		const t = uNow.mul(1.03).add(seed.mul(7.31));
		const travel = y.mul(float(1).sub(y.mul(0.24)));
		const cell = texture(surfaceField(), vec2(x.mul(0.117).add(seed), travel.mul(0.49).sub(t.mul(0.273))));
		const wake = vec2(x.mul(0.219), travel.mul(0.879).sub(t.mul(0.516))).add(cell.rg.sub(0.5).mul(0.122)).add(seed);
		const fine = texture(surfaceField(), wake);
		const n = cell.r.sub(0.5).mul(1.33).add(fine.r.sub(0.5).mul(0.71));
		const halfW = mix(float(0.84), float(0.047), pow(y, 0.79)).mul(n.mul(0.173).add(1));
		const dx = abs(x.add(n.mul(0.36).mul(y.add(0.128))));
		const body = float(1).sub(smoothstep(halfW.mul(0.19), halfW, dx));
		const tip = float(1).sub(smoothstep(0.29, 1.01, y.add(n.mul(0.32)).sub(uStoke.mul(0.08))));
		const fissure = smoothstep(0.16, 0.49, fine.r.add(cell.g.mul(0.16)));
		const trail = smoothstep(0.14, 0.52, fine.g.add(cell.r.mul(0.21)));
		const split = fissure.mul(trail.mul(0.73).add(0.27));
		const veil = mix(float(1), split, smoothstep(0.13, 0.86, y)).mul(float(1).sub(smoothstep(0.89, 1, y)));
		const base = smoothstep(0.0, 0.079, y);
		// 二次燃焼の薄い膜が、主炎の脇で空気を巻き込みながらほどける。
		const band = abs(dx.sub(halfW.mul(0.61)).add(n.mul(0.118)));
		const curl = float(1).sub(smoothstep(0.008, 0.14, band)).mul(trail).mul(smoothstep(0.06, 0.29, y));
		return clamp(body.add(curl.mul(0.217)).mul(tip).mul(base).mul(veil).mul(n.mul(0.29).add(0.935)).mul(fine.g.mul(0.23).add(0.895)), 0, 1);
	});
	const d = density();
	const shade = Fn(() => {
		const y = uv().y;
		// 根元の芯から外縁へ、橙色の濃さを変える
		const temp = pow(d, 1.7).mul(float(1.09).sub(y.mul(0.57)));
		const c = fireRamp(clamp(temp, 0, 1)).toVar();
		// 根元のわずかな青
		const blue = smoothstep(0.13, 0.0, y).mul(smoothstep(0.25, 0.7, d));
		c.assign(mix(c, vec3(0.39, 0.48, 1.26), blue.mul(0.51)));
		return c.mul(uGlow.mul(0.35).add(0.65)).mul(uFlicker);
	})();
	const alpha = smoothstep(0.016, 0.612, d);
	m.colorNode = shade.mul(alpha).mul(0.565);
	// 明るい空の前では、もう少し不透明にして炎の形を残す
	m.opacityNode = alpha.mul(mix(float(0.536), float(0.755), uDay));
	return m;
}

/** 薪 1 本の形。割った薪は扇形、丸太は円。樹皮か割れ面か木口かを頂点ごとに持たせる。 */
function makeLogGeometry(rng, { split, radius, length, seed, stored = false }) {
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
		const count = stored ? 13 : 18;
		for (let i = 0; i < count; i++) {
			const a = (i / count) * Math.PI * 2;
			const r = radius * (1 + (rng() - 0.5) * 0.1);
			pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
		}
	}
	shape.setFromPoints(pts);
	const geo = new THREE.ExtrudeGeometry(shape, { depth: length, steps: 1, bevelEnabled: !stored, bevelSize: radius * 0.06, bevelThickness: radius * 0.08, bevelSegments: 1, curveSegments: 4 });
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
	const bowlGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 52);
	{
		const count = bowlGeo.attributes.position.count;
		const inner = new Float32Array(count);
		for (let i = 0; i < count; i++) inner[i] = i % prof.length >= INNER_FROM ? 1 : (i % prof.length >= 8 ? 0.35 : 0);
		bowlGeo.setAttribute('aInner', new THREE.BufferAttribute(inner, 1));
	}
	const bowlMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0.3 });
	const aInner = attribute('aInner', 'float');
	// 縁は使うほど地金が現れ、流れ落ちた雨が外側の酸化皮膜に筋を残す。
	const scale = texture(surfaceField(), uv().mul(vec2(4, 0.577)));
	const oxide = texture(surfaceField(), uv().mul(vec2(9, 1.83)));
	const rolled = smoothstep(0.36, 0.389, positionWorld.y).mul(float(1).sub(aInner));
	bowlMat.colorNode = Fn(() => {
		const rust = mix(color('#371f18'), color('#8b4b2a'), scale.r.mul(0.75).add(oxide.g.mul(0.28)));
		const flake = smoothstep(0.53, 0.84, scale.g.add(oxide.a.mul(0.22)));
		const steel = mix(rust, color('#a4653a'), flake.mul(0.49)).mul(oxide.b.mul(0.31).add(0.84));
		const rim = mix(steel, color('#b18c68'), rolled.mul(oxide.g.mul(0.4).add(0.22)));
		return mix(rim, mix(color('#100d0c'), color('#332219'), oxide.g), aInner);
	})();
	bowlMat.roughnessNode = mix(scale.r.mul(0.19).add(0.64), 0.94, aInner).sub(rolled.mul(0.39));
	bowlMat.emissiveNode = Fn(() => {
		const heat = float(1).sub(smoothstep(0.153, 0.346, positionWorld.y)).mul(aInner);
		const glow = heat.mul(scale.g.add(0.148)).add(rolled.mul(0.083));
		return vec3(1.0, 0.266, 0.058).mul(glow).mul(uGlow.mul(0.75).add(0.25)).mul(uFlicker);
	})();
	const bowl = new THREE.Mesh(bowlGeo, bowlMat);
	bowl.castShadow = true;
	bowl.receiveShadow = true;
	root.add(bowl);
	// 鉢の足（低い輪）
	const footMat = new THREE.MeshStandardNodeMaterial({ color: '#1a1512', roughness: 0.7, metalness: 0.5 });
	const footProfile = [[0.274,0.02],[0.274,0.037],[0.261,0.044],[0.217,0.048],[0.204,0.087],[0.232,0.094]];
	const ironwork = [new THREE.LatheGeometry(footProfile.map(([r, y]) => new THREE.Vector2(r, y)), 32)];
	// 炉脚と同じ黒皮鉄。両端は曲げたフラットバーで薪を受ける。
	const rack = new THREE.Matrix4().makeRotationY(-0.274).setPosition(-0.974, 0, 1.227);
	const bar = (w, h, d, x, y, z) => ironwork.push(new THREE.BoxGeometry(w, h, d).translate(x,y,z).applyMatrix4(rack));
	for (const x of [-0.273, 0.273]) {
		for (const z of [-0.148, 0.148]) bar(0.024, 0.067, 0.036, x, 0.034, z);
		bar(0.036, 0.019, 0.416, x, 0.071, 0);
		for (const z of [-0.199, 0.199]) bar(0.036, 0.27, 0.018, x, 0.203, z);
	}
	for (const z of [-0.199, 0.199]) {
		bar(0.601, 0.016, 0.017, 0, 0.083, z);
		bar(0.626, 0.017, 0.025, 0, 0.337, z);
	}
	const foot = new THREE.Mesh(mergeGeometries(ironwork), footMat);
	foot.name = 'campfire / ironwork';
	foot.castShadow = true;
	foot.receiveShadow = true;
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
	// 予備薪。木口は微妙に揃えず、灰や熱を被らない材として同じ描画に含める。
	const dry = createRng(85121);
	for (const [y,z,r] of [[0.142, -0.124, 0.061], [0.147, 0, 0.065], [0.146, 0.125, 0.063],
		[0.251, -0.069, 0.068], [0.256, 0.065, 0.065], [0.365, 0.012, 0.061]]) {
		const from = new THREE.Vector3(-0.32 - dry()*0.059, y, z).applyMatrix4(rack);
		const to = new THREE.Vector3(0.309 + dry()*0.083, y+0.013*dry(), z+0.017*(dry()-0.5)).applyMatrix4(rack);
		const g = makeLogGeometry(dry, { split: false, radius: r, length: from.distanceTo(to), seed: dry(), stored: true });
		logGeos.push(placeAlong(g, from, to, dry()*6));
	}
	const logs = new THREE.Mesh(mergeGeometries(logGeos), (() => {
		const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
		const aBark = attribute('aBark', 'float');
		const aEnd = attribute('aEnd', 'float');
		const aLp = attribute('aLp', 'vec3');
		const aSeed = attribute('aSeed', 'float');
		// 割れは木口から縦に伸びる。異なる二方向の繊維を合成し、円周に継ぎ目を残さない。
		const fibres = texture(surfaceField(), vec2(aLp.x.add(aLp.y.mul(0.61)).mul(6.7), aLp.z.mul(0.87)).add(aSeed));
		const cells = texture(surfaceField(), vec2(aLp.y.sub(aLp.x.mul(0.86)).mul(3.52), aLp.z.mul(1.456)).add(aSeed));
		const endGrain = texture(surfaceField(), aLp.xy.mul(4.2).add(aSeed));
		const fuel = float(1).sub(smoothstep(0.44, 0.57, length(positionWorld.xz.sub(vec2(FIRE_POS.x, FIRE_POS.z)))));
		const woodHeat = float(1).sub(smoothstep(0.291, 0.645, positionWorld.y));
		const charAmt = clamp(woodHeat.add(cells.r.mul(0.58)).sub(0.183), 0, 1).mul(fuel);
		const crack = max(cells.a, mix(fibres.a.mul(0.68), endGrain.a, aEnd));
		m.colorNode = Fn(() => {
			const ridge = fibres.r.mul(0.57).add(fibres.g.mul(0.43));
			const barkC = mix(color('#1e1410'), color('#614734'), ridge).mul(float(1).sub(fibres.a.mul(0.53)));
			const grain = sin(length(aLp.xy).mul(244).add(fibres.r.mul(3.61))).mul(0.18).add(fibres.g.mul(0.51)).add(0.26);
			const woodC = mix(color('#7d5436'), color('#d1ac7c'), grain);
			const rings = fract(length(aLp.xy).mul(93).add(endGrain.r.mul(0.54)));
			const endC = mix(color('#885638'), color('#c9945c'), smoothstep(0.084, 0.732, rings)).mul(float(1).sub(endGrain.a.mul(0.314)));
			const base = mix(mix(woodC, barkC, aBark), endC, aEnd).toVar();
			// 割れ目は深く暗い（光るのは熱いところだけ）
			const charC = mix(color('#292321'), color('#060403'), crack).mul(cells.g.mul(0.62).add(0.64));
			base.assign(mix(base, charC, charAmt));
			const up = smoothstep(0.07, 0.91, normalWorld.y);
			const ash = smoothstep(0.59, 0.9, fibres.b.mul(0.41).add(cells.r.mul(0.44)).add(up.mul(0.31)));
			// 炎は広がりのある光源。点光源に近い木口だけが白く焼けないよう距離減衰を補う。
			const away = positionWorld.sub(vec3(FIRE_POS.x, 0.78, FIRE_POS.z));
			const r2 = away.dot(away);
			const spread = r2.div(r2.add(0.151));
			const charred = mix(base, color('#b8ada3'), ash.mul(charAmt).mul(float(1).sub(crack)).mul(0.54));
			return charred.mul(spread);
		})();
		m.roughnessNode = mix(float(0.9), float(0.98), charAmt);
		m.emissiveNode = Fn(() => {
			const h = positionWorld.y;
			// 割れ目がゆっくり息をするように赤く光る
			const breath = sin(uNow.mul(1.43).add(aSeed.mul(35)).add(aLp.z.mul(12))).mul(0.178).add(cells.r.mul(0.51)).add(0.396);
			const low = float(1).sub(smoothstep(0.215, 0.613, h));
			const glow = crack.mul(charAmt).mul(breath).mul(low.mul(0.95).add(0.28)).toVar();
			// 火の中の木口は芯まで赤い
			glow.addAssign(aEnd.mul(low).mul(breath).mul(0.6).mul(fuel));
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
		// 小さな炭は8面、大きな炭は20面。位置・種・個数は同じ。
		const g = s < 0.036 ? new THREE.OctahedronGeometry(s, 0) : new THREE.IcosahedronGeometry(s, 0);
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
	const clinker = texture(surfaceField(), positionWorld.xz.mul(4.18).add(cSeed));
	const coalHeat = Fn(() => {
		const p = positionWorld;
		const rr = length(p.xz.sub(vec2(FIRE_POS.x, FIRE_POS.z)));
		const breath = sin(time.mul(1.5).add(cSeed.mul(41))).mul(0.23).add(clinker.r.mul(0.45)).add(0.407);
		const vein = clinker.a;
		const center = smoothstep(0.36, 0.05, rr);
		// 上を向いた面は灰をかぶって暗く、横や下の隙間ほど赤い
		const under = smoothstep(0.9, 0.2, normalWorld.y);
		return clamp(center.mul(breath).mul(vein.mul(0.7).add(under.mul(0.6))).mul(cSeed.mul(0.6).add(0.6)), 0, 1);
	})();
	coalMat.colorNode = Fn(() => {
		const ash = smoothstep(0.5, 0.95, normalWorld.y).mul(clinker.g.mul(0.63).add(clinker.b.mul(0.44)));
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
	const ashField = texture(surfaceField(), positionWorld.xz.mul(2.76));
	ashMat.colorNode = mix(color('#282220'), color('#8e8275'), ashField.g);
	ashMat.emissiveNode = Fn(() => {
		const n = ashField.r.mul(0.76).add(ashField.a.mul(0.27)).add(uFlicker.mul(0.141));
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
	// 奥の舌から順に重ね、最後に大きな芯を描く。画質を変えても同じ頂点・素材を使う。
	// 炎のない四隅は先細りの輪郭で切り、透明な画素を塗る面積も減らす。
	const uFacing = uniform(new THREE.Vector2(1, 0));
	const flameShape = new THREE.BufferGeometry();
	const vertices = [], origins = [], params = [], coords = [], sheets = [];
	const n = 6;
	for (const def of flameDefs) {
		const phase = rng() * 10, triangles = [];
		for (let i = 0; i <= n; i++) {
			const v = i / n;
			const w = 0.492 - 0.174 * v + 0.018 * Math.cos(v * 5);
			const j = vertices.length / 3;
			for (const s of [-1, 0, 1]) {
				vertices.push(s * w * def.w, v * def.h, s === 0 ? def.w * 0.178 : 0);
				origins.push(def.x, def.z);
				params.push(def.seed, phase);
				coords.push(0.5 + s * w, v);
			}
			if (i) for (const k of [j, j + 1]) triangles.push(k - 3, k - 2, k, k, k - 2, k + 1);
		}
		sheets.push(triangles);
	}
	flameShape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
	flameShape.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
	flameShape.setAttribute('aFlame', new THREE.Float32BufferAttribute(params, 2));
	flameShape.setAttribute('aOrigin', new THREE.Float32BufferAttribute(origins, 2));
	flameShape.setIndex([2, 1, 0, 4, 6, 2, 1, 5, 3, 0].flatMap(id => sheets[id]));
	flameShape.computeVertexNormals();
	flameShape.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.55, 0), 1.32);
	const flame = new THREE.Mesh(flameShape, makeFlameMaterial(uFacing, uWind, uStoke, uGlow, uFlicker, uDay, uNow));
	flame.name = 'campfire / flames';
	flame.renderOrder = 21;
	flames.add(flame);
	function applyFlameCount(q) {
		const low = q.particles < 0.5;
		flameShape.setDrawRange(low ? 0 : 3 * n * 12, (low ? 3 : flameDefs.length) * n * 12);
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
	sparks.name = 'campfire / burst';
	sparks.visible = false;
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
		smokeMat.scaleNode = vec2(mix(0.29, 1.19, phase), mix(0.35, 1.52, phase));
		smokeMat.rotationNode = s1.mul(6.28).add(time.mul(0.1).mul(s2.sub(0.5)));
		smokeMat.colorNode = mix(vec3(0.42, 0.28, 0.2).mul(uGlow.mul(0.8).add(0.2)), mix(vec3(0.16, 0.16, 0.18), vec3(0.62, 0.62, 0.64), uDay), smoothstep(0.0, 0.5, phase));
		smokeMat.opacityNode = Fn(() => {
			const p = uv().sub(0.5);
			const plume = texture(surfaceField(), p.mul(0.53).add(vec2(s1.mul(9), time.mul(-0.028))));
			const wisps = smoothstep(0.031, 0.91, plume.r.mul(0.83).add(plume.g.mul(0.23)));
			const disc = smoothstep(0.5, 0.05, length(p));
			const fade = smoothstep(0.0, 0.2, phase).mul(float(1).sub(smoothstep(0.55, 1.0, phase)));
			return disc.mul(wisps).mul(fade).mul(0.106);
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
	let activeBursts = 0;
	const expires = new Float64Array(BURST_SLOTS);
	let lastStoke = 0;
	let popFlash = 0;
	let onPop = null;

	function startBurst(b) {
		const a = Math.random() * Math.PI * 2;
		const r = Math.random() * 0.2;
		// 生きている枠だけ先頭に置く。連続してはぜたときも、粒ごとの種と開始時刻を維持する。
		let slot = activeBursts;
		if (activeBursts < BURST_SLOTS) activeBursts++;
		else {
			slot = 0;
			for (let i = 1; i < BURST_SLOTS; i++) {
				if (burstA.array[i].w < burstA.array[slot].w) slot = i;
			}
		}
		burstA.array[slot].set(Math.cos(a) * r, 0.3 + Math.random() * 0.2, Math.sin(a) * r, nowSec);
		burstB.array[slot].set(b.strength, b.seed, 0, 0);
		expires[slot] = nowSec + 1.5 * (b.strength * 0.5 + 0.6);
		sparks.count = activeBursts * SPARKS_PER_BURST;
		sparks.visible = true;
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
			// 全ての舌は同じ方角を向く。板ごとの揺れは頂点で求める。
			if (ctx.camera) {
				camLocal.copy(ctx.camera.position);
				root.worldToLocal(camLocal);
				const d = Math.hypot(camLocal.x, camLocal.z);
				if (d > 0.001) uFacing.value.set(camLocal.z / d, camLocal.x / d);
			}
			for (let i = activeBursts - 1; i >= 0; i--) {
				if (nowSec < expires[i]) continue;
				activeBursts--;
				expires[i] = expires[activeBursts];
				burstA.array[i].copy(burstA.array[activeBursts]);
				burstB.array[i].copy(burstB.array[activeBursts]);
			}
			sparks.count = activeBursts * SPARKS_PER_BURST;
			sparks.visible = activeBursts > 0;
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
