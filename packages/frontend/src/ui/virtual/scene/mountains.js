/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 街の後ろの山並み（遠景の設計 5.4）：手前の丘から奥の山まで 3 重。右の端は海に落ち、右を向くと開けた水平線。
// 縦の幕（上の縁が稜線、下の縁は海面の下）を 1 つにまとめて描く。
// 昼は森の色に斜面の明暗、奥ほど・低いほど地平線の色にかすむ。夜は空より暗い稜線、手前の丘の麓にまばらな灯り、
// 2 本目の稜線の一番高い所に細い鉄塔と、赤くゆっくり明滅する灯り
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, float, mix, step, floor, fract, hash, positionWorld, attribute, time, sin, smoothstep, cameraPosition, length, fwidth, max, min, clamp, dot, pow, normalize, exp, mx_noise_float } from 'three/tsl';
import { setColor } from './sky.js';
import { HAZE_SHADE } from './cloud-field.js';
import { lightDot } from './city-nodes.js';
import { SEA_Y, LAND_Y, ridgeHeight, ridgeZ, MOUNTAIN_X, VILLAGE_CELL } from '../logic/city-plan.js';
import { HAZE_K, hazeK } from '../logic/air-haze.js';

const [X0, X1] = MOUNTAIN_X;
const STEP = 10;
const TOWER_H = 45;

/** 稜線の細かな起伏（m）。大きな形（ridgeHeight）の上に乗せて、切り絵のようななめらかさを崩す。低い所ほど小さく */
const rough = (i, x, h) => (9 * Math.sin(x / 47 + i * 3.1) + 5 * Math.sin(x / 23 + i * 1.3) + 2.5 * Math.sin(x / 13 + i * 2.2)) * Math.min(1, h / 120);


/** 稜線 1 の一番高い所の x（鉄塔を立てる） */
function towerX() {
	let best = X0, h = -1;
	for (let x = -2800; x <= 1800; x += 10) {
		const v = ridgeHeight(1, x);
		if (v > h) { h = v; best = x; }
	}
	return best;
}

/** 3 本の幕と鉄塔を 1 つの形に。属性は aRidge（何本目）・aTop（陸の面から稜線までの高さの割合）・aSlope（稜線の傾き） */
function buildGeometry() {
	const pos = [], ridge = [], top = [], slope = [], index = [];
	const n = Math.round((X1 - X0) / STEP);
	for (let i = 0; i < 3; i++) {
		const base = pos.length / 3;
		for (let k = 0; k <= n; k++) {
			const x = X0 + k * STEP;
			const H = x2 => { const b = ridgeHeight(i, x2); return Math.max(0, b + rough(i, x2, b)); };
			const h = H(x);
			const z = ridgeZ(i, x);
			const s = (H(x + STEP) - H(x - STEP)) / (2 * STEP);
			const hh = Math.max(h, 1);
			// 上の縁と下の縁（下は海面の 5 m 下まで下ろして、端が宙に浮かないように）
			pos.push(x, LAND_Y + h, z, x, SEA_Y - 5, z);
			ridge.push(i, i);
			top.push(1, (SEA_Y - 5 - LAND_Y) / hh);
			slope.push(s, s);
			if (k > 0) {
				const a = base + (k - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
				// カメラ（+z の側）から見て表になる向き
				index.push(a, b, c, c, b, d);
			}
		}
	}
	// 鉄塔：細い四角の柱（稜線 1 の色で、昼はかすみ、夜は影）
	const tx = towerX();
	const tb = ridgeHeight(1, tx);
	const ty = LAND_Y + Math.max(0, tb + rough(1, tx, tb));
	const tz = ridgeZ(1, tx) + 5;
	const box = new THREE.BoxGeometry(3, TOWER_H, 3);
	box.translate(tx, ty + TOWER_H / 2 - 2, tz);
	const bp = box.attributes.position;
	const tBase = pos.length / 3;
	for (let k = 0; k < bp.count; k++) {
		pos.push(bp.getX(k), bp.getY(k), bp.getZ(k));
		ridge.push(1);
		top.push(1);
		slope.push(0);
	}
	for (let k = 0; k < box.index.count; k++) index.push(tBase + box.index.getX(k));
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('aRidge', new THREE.Float32BufferAttribute(ridge, 1));
	g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
	g.setAttribute('aSlope', new THREE.Float32BufferAttribute(slope, 1));
	g.setIndex(index);
	// 後処理などが法線を読むので付けておく（色は aSlope とノイズで決める）
	g.computeVertexNormals();
	return { geometry: g, tower: new THREE.Vector3(tx, ty + TOWER_H, tz) };
}

export function createMountains(scene, quality, opts = {}) {
	const uHorizon = uniform(new THREE.Color());
	const uTop = uniform(new THREE.Color());
	const uAmbient = uniform(new THREE.Color());
	const uAmbientI = uniform(0.3);
	const uLights = uniform(1);
	const uSunDir = uniform(new THREE.Vector3(0, 1, 0));
	// かすみの濃さ（雨や雪の日は濃く。街・車の光と同じ。logic/air-haze.js）
	const uHazeK = uniform(HAZE_K);
	// 雲の影の差し込み口（雲の工程が入れる）。既定は影なし
	const cloudShade = opts.cloudShade ?? (() => float(1));

	const { geometry, tower } = buildGeometry();
	const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
	mat.colorNode = Fn(() => {
		const P = positionWorld;
		const ri = attribute('aRidge', 'float');
		const t = clamp(attribute('aTop', 'float'), 0, 1);
		const slope = attribute('aSlope', 'float');
		const day = smoothstep(0.3, 1.0, uAmbientI);
		const isFront = float(1).sub(step(0.5, ri));
		// 稜線ごとのかすみ：0.42・0.62・0.8
		const hazeBase = mix(mix(0.42, 0.62, clamp(ri, 0, 1)), 0.8, clamp(ri.sub(1), 0, 1));

		// ── 昼：森の色に、斜面の向きで明暗。谷筋はノイズの傾きで ──
		const n1 = mx_noise_float(vec3(P.x.div(260), P.y.div(110), ri.mul(7.3)));
		const n2 = mx_noise_float(vec3(P.x.div(60), P.y.div(36), ri.mul(7.3).add(3.1))).mul(0.5).add(0.5);
		const N = normalize(vec3(slope.negate().add(n1.mul(0.45)), 1, 0.8));
		const sunUp = smoothstep(-0.04, 0.12, uSunDir.y);
		const sunCol = mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.6, 0.34), smoothstep(0.35, 0.03, uSunDir.y));
		const shade = cloudShade(P.xz, uSunDir, day);
		const sunTerm = clamp(dot(N, uSunDir), 0, 1).mul(sunUp).mul(shade);
		const skyTint = mix(vec3(1), uTop.div(max(dot(uTop, vec3(0.333)), 0.04)), 0.35);
		const light = uAmbient.mul(float(0.38).add(sunTerm.mul(0.85))).mul(mix(skyTint, sunCol, sunTerm));
		const forest = mix(vec3(0.12, 0.17, 0.11), vec3(0.21, 0.26, 0.16), n2);
		// 稜線のすぐ下はわずかに明るい（空を受ける）
		const rim = smoothstep(0.85, 1.0, t).mul(0.12).add(1);
		const dayCol = forest.mul(light).mul(rim);
		// 低いほどかすむ（谷の空気）。雨や雪の日は街と同じ割合で濃く（logic/air-haze.js の ridgeHaze：1 − (1 − h)^f）
		const hazeClear = clamp(hazeBase.add(float(1).sub(hazeBase).mul(0.6).mul(float(1).sub(t))), 0, 0.95);
		const haze = min(float(1).sub(pow(float(1).sub(hazeClear), uHazeK.div(HAZE_K))), 0.95);
		// 雲の影の下の空気は暗い（逆光の昼は斜面に直射が当たらず、影はかすみの暗さとして見える）
		const dayHazed = mix(dayCol, uHorizon.mul(mix(float(1), shade, HAZE_SHADE)), haze);

		// ── 夜：空の地平線より暗い（手前ほど暗い）。奥は少しだけ空に寄せて重なりを見せる ──
		const nightCol = uHorizon.mul(mix(0.5, 0.66, ri.div(2)));
		const body = mix(nightCol, dayHazed, day);

		// ── 夜の麓の灯り：手前の丘の下 4 割に、まばらな暖色の点（画素より小さくならない大きさ） ──
		// ます目の番号は幕の左の端でも正（hash() は負の数を 0 に丸め、左の 4 割の灯りが点かなくなる）
		const cx = P.x.div(VILLAGE_CELL.cellW);
		const cy = P.y.sub(LAND_Y).div(VILLAGE_CELL.cellH);
		const id = floor(cx).mul(VILLAGE_CELL.kx).add(floor(cy).mul(VILLAGE_CELL.ky)).add(VILLAGE_CELL.offset);
		const lit = step(0.968, hash(id)).mul(step(t, 0.4)).mul(step(0.03, t)).mul(isFront);
		const off = vec2(hash(id.add(17)).mul(0.6).add(0.2), hash(id.add(29)).mul(0.6).add(0.2));
		const fw = max(fwidth(cx), fwidth(cy));
		const r = max(float(0.1), fw.mul(0.8));
		const d = length(vec2(fract(cx), fract(cy)).sub(off));
		const dotv = smoothstep(r, r.mul(0.35), d).mul(min(float(1), pow(float(0.1).div(r), 2).mul(3)));
		const warm = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.85, 0.62), hash(id.add(41)));
		const dist = length(P.sub(cameraPosition));
		const fade = float(1).sub(min(float(1).sub(exp(dist.negate().mul(uHazeK))), 0.85).mul(0.6));
		return body.add(warm.mul(lit).mul(dotv).mul(0.8).mul(uLights).mul(fade));
	})();
	const mesh = new THREE.Mesh(geometry, mat);
	opts.visibility?.add(mesh);
	mesh.frustumCulled = false;
	scene.add(mesh);

	// 鉄塔の頂の赤い灯り：小さな 1 点を、ゆっくり明滅
	const beaconMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	beaconMat.positionNode = vec3(tower.x, tower.y, tower.z);
	beaconMat.scaleNode = vec2(7, 7);
	const pulse = pow(sin(time.mul(1.3)).mul(0.5).add(0.5), 2).mul(0.85).add(0.15);
	beaconMat.colorNode = vec3(1.0, 0.16, 0.08).mul(pulse).mul(uLights).mul(1.3);
	beaconMat.opacityNode = lightDot(0.2);
	const beacon = new THREE.Sprite(beaconMat);
	beacon.frustumCulled = false;
	beacon.renderOrder = 2;
	scene.add(beacon);

	return {
		tower,
		update(dtMs, ctx) {
			const s = ctx.sky;
			setColor(uHorizon, s.skyHorizon);
			setColor(uTop, s.skyTop);
			setColor(uAmbient, s.ambient);
			uAmbientI.value = s.ambientIntensity;
			uLights.value = s.cityLights;
			if (ctx.celestial) uSunDir.value.copy(ctx.celestial.sunDir);
			uHazeK.value = hazeK(s.overcast ?? 0);
			beacon.visible = s.cityLights > 0.01;
		},
		setQuality() {},
	};
}
