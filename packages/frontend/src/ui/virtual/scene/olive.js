/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 鉢植えのオリーブの木（仕様 7.17）。ねじれた2本の幹から枝が分かれ、細長い葉が枝先に集まる。
// 葉は表が深い灰緑、裏が銀色で、風が吹くと裏が光る。幹・枝・葉・飾りは同じ「揺れ」の式で動くので、離れない。
// 季節の行事の間は飾りが付く（クリスマス・お正月・バレンタイン・七夕・ハロウィン）。
// 飾りは枝の先から順に、約2秒でふわっと現れ、行事が終わると静かに消える。飾りの光は影を落とさない。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, float, mix, sin, cos, time, attribute, positionLocal, smoothstep, clamp, color, uv, length, frontFacing, mx_noise_float, abs, step, max, instancedBufferAttribute, pow, select } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng, between } from '../logic/rng.js';
import { dressFor } from '../logic/seasonal-dress.js';

const POT_TOP = 0.62;
const TOP_LIMIT = 2.5;
const OUT_DIR = 1500; // 消えるのにかける時間（ms）
const IN_DIR = 2000; // 現れるのにかける時間（ms）
// 飾りの電球が葉を照らす色（電球のない装いは照らさない）
const TREE_LIGHT = { christmas: '#ffb066', halloween: '#c86a40', newYear: '#8a6a30' };

// ── 形を作る小さな道具 ──

/** 太さが先へ細くなる管。曲線に沿って輪を並べる */
function taperedTube(curve, segs, radial, r0, r1) {
	const frames = curve.computeFrenetFrames(segs, false);
	const pos = [];
	const nor = [];
	const uvs = [];
	const idx = [];
	const P = new THREE.Vector3();
	for (let i = 0; i <= segs; i++) {
		const t = i / segs;
		curve.getPointAt(t, P);
		const r = r0 + (r1 - r0) * t;
		const N = frames.normals[i];
		const B = frames.binormals[i];
		for (let j = 0; j <= radial; j++) {
			const a = (j / radial) * Math.PI * 2;
			const cx = Math.cos(a);
			const cy = Math.sin(a);
			const nx = cx * N.x + cy * B.x;
			const ny = cx * N.y + cy * B.y;
			const nz = cx * N.z + cy * B.z;
			pos.push(P.x + r * nx, P.y + r * ny, P.z + r * nz);
			nor.push(nx, ny, nz);
			uvs.push(j / radial, t);
		}
	}
	for (let i = 0; i < segs; i++) {
		for (let j = 0; j < radial; j++) {
			const a = i * (radial + 1) + j;
			const b = a + radial + 1;
			idx.push(a, b, a + 1, b, b + 1, a + 1);
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	g.setIndex(idx);
	return g;
}

/** すべての頂点に同じ値の属性を付ける */
function fill(g, name, value) {
	const n = g.attributes.position.count;
	const size = Array.isArray(value) ? value.length : 1;
	const arr = new Float32Array(n * size);
	for (let i = 0; i < n; i++) {
		if (size === 1) arr[i] = value;
		else arr.set(value, i * size);
	}
	g.setAttribute(name, new THREE.BufferAttribute(arr, size));
	return g;
}

/** 揺れ・現れ方のための属性をまとめて付ける（anchor は枝に付いている点、center は飾りの真ん中） */
function tag(g, { anchor, center, order = 0, phase = 0, hang = 0, leafT = null }) {
	fill(g, 'aAnchor', [anchor.x, anchor.y, anchor.z]);
	fill(g, 'aCenter', [center.x, center.y, center.z]);
	fill(g, 'aOrder', order);
	fill(g, 'aPhase', phase);
	fill(g, 'aHang', hang);
	if (leafT) g.setAttribute('aLeafT', leafT);
	else fill(g, 'aLeafT', 0);
	return g;
}

/** オリーブの葉。輪郭8点を中央の少し高い葉脈へつなぐ。付け根と先の幅は0なので1点ずつで足りる。 */
function leafGeometry() {
	const L = 0.075;
	const W = 0.0075;
	const pos = [];
	const lt = [];
	const idx = [];
	for (let i = 0; i < 8; i++) {
		const t = (4 - Math.abs(4 - i)) / 4;
		const w = W * Math.sin(Math.PI * Math.min(1, t * 1.08)) * (1 - 0.15 * t);
		pos.push(i < 4 ? -w : w, t * L, 0.0012 - t * t * 0.012);
		lt.push(t);
		idx.push(i, (i + 1) % 8, 8);
	}
	pos.push(0, L * 0.5, 0.0024 - 0.25 * 0.012);
	lt.push(0.5);
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setIndex(idx);
	g.computeVertexNormals();
	g.setAttribute('aLeafT', new THREE.Float32BufferAttribute(lt, 1));
	return g;
}

function heartShape(s) {
	const h = new THREE.Shape();
	h.moveTo(0, -0.9 * s);
	h.bezierCurveTo(-0.15 * s, -0.55 * s, -1.0 * s, -0.25 * s, -0.95 * s, 0.3 * s);
	h.bezierCurveTo(-0.9 * s, 0.85 * s, -0.25 * s, 0.95 * s, 0, 0.45 * s);
	h.bezierCurveTo(0.25 * s, 0.95 * s, 0.9 * s, 0.85 * s, 0.95 * s, 0.3 * s);
	h.bezierCurveTo(1.0 * s, -0.25 * s, 0.15 * s, -0.55 * s, 0, -0.9 * s);
	return h;
}

function starShape(R, r) {
	const s = new THREE.Shape();
	for (let i = 0; i < 10; i++) {
		const a = Math.PI / 2 + (i * Math.PI) / 5;
		const rad = i % 2 ? r : R;
		const x = Math.cos(a) * rad;
		const y = Math.sin(a) * rad;
		if (i === 0) s.moveTo(x, y);
		else s.lineTo(x, y);
	}
	s.closePath();
	return s;
}

/** 金の扇。折り目ごとに山と谷を付けて、紙らしく光らせる */
function fanGeometry(R) {
	const pos = [];
	const col = [];
	const n = 14;
	const a0 = -1.25;
	const a1 = 1.25;
	const r0 = R * 0.22;
	for (let i = 0; i < n; i++) {
		const t0 = a0 + ((a1 - a0) * i) / n;
		const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
		const z0 = i % 2 ? 0.004 : -0.004;
		const z1 = (i + 1) % 2 ? 0.004 : -0.004;
		const p = (a, r, z) => [Math.sin(a) * r, Math.cos(a) * r, z];
		const A = p(t0, r0, z0 * 0.3);
		const B = p(t0, R, z0);
		const C = p(t1, R, z1);
		const D = p(t1, r0, z1 * 0.3);
		pos.push(...A, ...B, ...C, ...A, ...C, ...D);
		const shade = i % 2 ? 1 : 0.82;
		for (let k = 0; k < 6; k++) col.push(shade, shade, shade);
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
	g.computeVertexNormals();
	g.translate(0, -R * 0.35, 0);
	return g;
}

/** かぼちゃ。縦の溝のある、少しつぶれた球 */
function pumpkinGeometry(r) {
	const g = new THREE.SphereGeometry(1, 28, 18);
	const p = g.attributes.position;
	const local = new Float32Array(p.count * 3);
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i);
		const y = p.getY(i);
		const z = p.getZ(i);
		local.set([x, y, z], i * 3);
		const a = Math.atan2(z, x);
		const rib = 1 - 0.1 * Math.pow(Math.abs(Math.sin(a * 4)), 0.5);
		p.setXYZ(i, x * rib * r, y * 0.78 * r * (1 - 0.12 * Math.max(0, y) ** 6), z * rib * r);
	}
	g.setAttribute('aUnit', new THREE.BufferAttribute(local, 3));
	g.computeVertexNormals();
	return g;
}

// ── 木 ──

export function createOlive(quality, { now = () => new Date() } = {}) {
	const rng = createRng(4011);
	const group = new THREE.Group();

	const uWind = uniform(0.2);
	const uWindDir = uniform(new THREE.Vector2(0, 1));
	const uSwayQ = uniform(quality.plantSway ? 1 : 0.15);
	const uShow = uniform(0);
	const uGlow = uniform(1);
	const uTreeLight = uniform(new THREE.Color(0, 0, 0));

	// 揺れ：根元からの高さの二乗で大きくなる。枝ごとの位相でばらつかせる
	const swayAt = (pt, ph) => {
		const h = clamp(pt.y.sub(POT_TOP).div(1.9), 0, 1);
		const h2 = h.mul(h);
		const t = time;
		const gust = sin(t.mul(0.37).add(ph)).mul(0.5).add(0.5);
		const k = uWind.mul(uSwayQ).mul(gust.mul(0.6).add(0.4));
		const ox = sin(t.mul(1.1).add(ph)).mul(0.035).add(uWindDir.x.mul(0.05)).mul(h2).mul(k);
		const oz = cos(t.mul(0.83).add(ph.mul(1.7))).mul(0.03).add(uWindDir.y.mul(0.04)).mul(h2).mul(k);
		const idle = sin(t.mul(0.5).add(ph)).mul(0.004).mul(h);
		return vec3(ox.add(idle), 0, oz);
	};

	/** 幹・枝・葉・飾りに共通の動き。飾りは center を中心に大きさ 0 から育ち、吊るした飾りは振り子のように揺れる */
	const motion = ({ grow = false } = {}) => Fn(() => {
		const anchor = attribute('aAnchor', 'vec3');
		const center = attribute('aCenter', 'vec3');
		const ph = attribute('aPhase', 'float');
		const hang = attribute('aHang', 'float');
		const leafT = attribute('aLeafT', 'float');
		let p = positionLocal;
		if (grow) {
			const o = attribute('aOrder', 'float');
			const s = smoothstep(o.mul(0.55), o.mul(0.55).add(0.45), uShow);
			p = center.add(p.sub(center).mul(s.max(0.0001)));
		}
		// 吊るした飾り：吊り点より下ほど、風の向きへ振れる
		const below = anchor.y.sub(p.y).max(0).mul(hang);
		const t = time;
		const swing = sin(t.mul(2.1).add(ph.mul(3.1))).mul(0.5).add(uWind.mul(0.8));
		const sw = vec3(uWindDir.x.mul(swing), 0, uWindDir.y.mul(swing)).mul(below).mul(uWind.add(0.12)).mul(0.9).mul(uSwayQ);
		// 葉のそよぎ：先ほど細かく震える
		const flutter = sin(t.mul(7.3).add(ph.mul(11.0))).mul(leafT).mul(uWind.add(0.08)).mul(0.006).mul(uSwayQ);
		return p.add(swayAt(anchor, ph)).add(sw).add(vec3(flutter, flutter.mul(0.6), flutter.negate()));
	})();

	// 鉢：縁の厚い、少し背の高い素焼きの鉢
	const potProfile = [[0, 0], [0.2, 0], [0.24, 0.02], [0.27, 0.4], [0.3, 0.5], [0.33, 0.52], [0.34, 0.6], [0.31, 0.62], [0.29, 0.6], [0.28, 0.56], [0, 0.56]].map(([x, y]) => new THREE.Vector2(x, y));
	const potMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
	potMat.colorNode = Fn(() => {
		const n = mx_noise_float(positionLocal.mul(vec3(18, 6, 18))).mul(0.5).add(0.5);
		const fine = mx_noise_float(positionLocal.mul(90)).mul(0.5).add(0.5);
		const base = mix(color('#9a4f32'), color('#c0704a'), n);
		// 縁の下に、雨水の跡のような少し暗い帯
		const band = smoothstep(0.47, 0.5, positionLocal.y).mul(smoothstep(0.55, 0.5, positionLocal.y));
		return base.mul(fine.mul(0.16).add(0.9)).mul(float(1).sub(band.mul(0.18)));
	})();
	const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 40), potMat);
	pot.castShadow = true;
	pot.receiveShadow = true;
	group.add(pot);
	const soil = new THREE.Mesh(new THREE.CircleGeometry(0.285, 32), new THREE.MeshStandardNodeMaterial({ color: '#241a12', roughness: 1 }));
	soil.rotation.x = -Math.PI / 2;
	soil.position.y = 0.575;
	group.add(soil);
	// 土の上の小石
	const pebbleParts = [];
	for (let i = 0; i < 46; i++) {
		const a = rng() * Math.PI * 2;
		const r = Math.sqrt(rng()) * 0.26;
		const g = new THREE.IcosahedronGeometry(between(rng, 0.008, 0.016), 0);
		g.scale(1, 0.6, 1);
		g.translate(Math.cos(a) * r, 0.58, Math.sin(a) * r);
		pebbleParts.push(g);
	}
	const pebbles = new THREE.Mesh(mergeGeometries(pebbleParts), new THREE.MeshStandardNodeMaterial({ color: '#8f887c', roughness: 0.9, flatShading: true }));
	group.add(pebbles);

	// 枝の伸び方：真上へ伸びすぎず、壁（＋x）と天井から離れる
	const branches = [];
	const twigs = [];
	const up = new THREE.Vector3(0, 1, 0);
	const tmp = new THREE.Vector3();
	function grow(start, dir, len, r0, depth, phase) {
		const pts = [start.clone()];
		const d = dir.clone().normalize();
		const p = start.clone();
		const steps = depth === 0 ? 6 : 4;
		for (let i = 0; i < steps; i++) {
			tmp.set(between(rng, -1, 1), between(rng, -0.6, 1), between(rng, -1, 1)).multiplyScalar(depth === 0 ? 0.22 : 0.35);
			d.add(tmp).addScaledVector(up, depth === 0 ? 0.25 : 0.08);
			if (p.x > 0.32) d.x -= 0.35;
			if (p.y > TOP_LIMIT - 0.25) d.y -= 0.6;
			d.normalize();
			p.addScaledVector(d, len / steps);
			pts.push(p.clone());
		}
		const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
		const r1 = Math.max(0.0015, r0 * (depth === 0 ? 0.62 : 0.45));
		branches.push({ curve, depth, r0, r1, phase });
		if (depth >= 3) {
			twigs.push({ curve, phase });
			return;
		}
		const kids = [3, 4, 4][depth];
		for (let k = 0; k < kids; k++) {
			const t = depth === 0 ? between(rng, 0.7, 1) : between(rng, 0.35, 1);
			const at = curve.getPointAt(t);
			const tan = curve.getTangentAt(t);
			// 親の向きから 35〜60° 外へ開く
			const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(between(rng, -1, 1), between(rng, -1, 1), between(rng, -1, 1))).normalize();
			const childDir = tan.clone().applyAxisAngle(side, between(rng, 0.6, 1.05));
			const rAt = r0 + (r1 - r0) * t;
			grow(at, childDir, len * between(rng, 0.55, 0.7), rAt * (depth === 0 ? 0.75 : 0.62), depth + 1, depth === 0 ? phase + k * 1.7 : phase);
		}
	}
	// 2本の幹が少しねじれながら立ち上がる
	for (let s = 0; s < 2; s++) {
		const a = s * Math.PI + 0.4;
		const start = new THREE.Vector3(Math.cos(a) * 0.035, 0.57, Math.sin(a) * 0.035);
		grow(start, new THREE.Vector3(Math.cos(a) * 0.18 - 0.08, 1, Math.sin(a) * 0.18), 0.98 + s * 0.08, 0.05 - s * 0.008, 0, s * 2.3);
	}

	// 樹皮：灰色がかった茶色に、縦長の細かい割れ目
	const barkParts = branches.map(b => {
		const g = taperedTube(b.curve, b.depth === 0 ? 16 : b.depth === 1 ? 8 : 5, b.depth < 2 ? 8 : 5, b.r0, b.r1);
		// 枝は自分の位置で揺れる（anchor = 自分の位置）
		g.setAttribute('aAnchor', g.attributes.position.clone());
		g.setAttribute('aCenter', g.attributes.position.clone());
		fill(g, 'aOrder', 0);
		fill(g, 'aPhase', b.phase);
		fill(g, 'aHang', 0);
		fill(g, 'aLeafT', 0);
		return g;
	});
	const barkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
	barkMat.positionNode = motion();
	barkMat.colorNode = Fn(() => {
		const q = uv();
		const n = mx_noise_float(vec3(q.x.mul(9), q.y.mul(60), 3.1)).mul(0.5).add(0.5);
		const crack = smoothstep(0.25, 0.05, abs(mx_noise_float(vec3(q.x.mul(14), q.y.mul(26), 8.7))));
		const base = mix(color('#5e564c'), color('#857a6c'), n);
		return mix(base, color('#2c2620'), crack.mul(0.7));
	})();
	const bark = new THREE.Mesh(mergeGeometries(barkParts), barkMat);
	for (const g of barkParts) g.dispose();
	bark.castShadow = true;
	// シェーダーの揺れを含む球でカメラと点光源の各面を判定。最大風速でも枝の移動量は約8cm。
	bark.geometry.computeBoundingSphere();
	bark.geometry.boundingSphere.radius += 0.12;
	group.add(bark);

	// 葉：小枝に向かい合わせに付き、先に集まる。表は深い灰緑、裏は銀色
	const leafBase = leafGeometry();
	const leafParts = [];
	const q = new THREE.Quaternion();
	const m = new THREE.Matrix4();
	const sc = new THREE.Vector3();
	const at = new THREE.Vector3();
	const tan = new THREE.Vector3();
	const outv = new THREE.Vector3();
	const anchors = [];
	const leafTarget = quality.particles < 0.5 ? 0.55 : 1;
	for (const tw of [...twigs, ...branches.filter(b => b.depth === 2)]) {
		const pairs = Math.round(12 * leafTarget);
		for (let i = 0; i < pairs; i++) {
			const t = 0.25 + (0.75 * (i + rng() * 0.4)) / pairs;
			tw.curve.getPointAt(Math.min(1, t), at);
			tw.curve.getTangentAt(Math.min(1, t), tan);
			// 向かい合う2枚ずつ、段ごとに 90° ずらして付ける（十字対生）。平たい羽のように並ばないように
			const turn = i * (Math.PI / 2) + between(rng, -0.5, 0.5);
			for (const sgn of [1, -1]) {
				outv.crossVectors(tan, up);
				if (outv.lengthSq() < 0.01) outv.set(1, 0, 0);
				outv.normalize().applyAxisAngle(tan, turn).multiplyScalar(sgn);
				// 葉の向き：小枝の向きと外向きの間。少し垂れたり上を向いたり
				const dirL = tan.clone().multiplyScalar(between(rng, 0.35, 0.95)).add(outv).addScaledVector(up, between(rng, -0.25, 0.4)).normalize();
				q.setFromUnitVectors(up, dirL);
				q.multiply(new THREE.Quaternion().setFromAxisAngle(up, between(rng, -1.2, 1.2)));
				const s = between(rng, 0.9, 1.3);
				sc.set(s, s, s);
				m.compose(at, q, sc);
				const g = leafBase.clone();
				g.applyMatrix4(m);
				tag(g, { anchor: at, center: at, phase: tw.phase, leafT: g.attributes.aLeafT });
				fill(g, 'aTint', rng());
				leafParts.push(g);
			}
		}
		// 先の房
		tw.curve.getPointAt(1, at);
		tw.curve.getTangentAt(1, tan);
		for (let k = 0; k < 6; k++) {
			const dirL = tan.clone().add(new THREE.Vector3(between(rng, -0.7, 0.7), between(rng, -0.2, 0.6), between(rng, -0.7, 0.7))).normalize();
			q.setFromUnitVectors(up, dirL);
			const s = between(rng, 0.7, 1.05);
			sc.set(s, s, s);
			m.compose(at, q, sc);
			const g = leafBase.clone();
			g.applyMatrix4(m);
			tag(g, { anchor: at, center: at, phase: tw.phase, leafT: g.attributes.aLeafT });
			fill(g, 'aTint', rng());
			leafParts.push(g);
		}
		anchors.push({ pos: at.clone(), phase: tw.phase, tip: true });
		const mid = tw.curve.getPointAt(0.5);
		anchors.push({ pos: mid, phase: tw.phase, tip: false });
	}
	const leafMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.55 });
	leafMat.positionNode = motion();
	// 電球の飾りがあるとき、その光が近くの葉をほんのり照らす
	leafMat.emissiveNode = uTreeLight.mul(uShow).mul(uGlow).mul(0.03);
	leafMat.colorNode = Fn(() => {
		const tint = attribute('aTint', 'float');
		const lt = attribute('aLeafT', 'float');
		const top = mix(color('#34422b'), color('#56663f'), tint);
		const under = mix(color('#7d8a78'), color('#a1ab97'), tint);
		// 裏は銀色、表は根元ほど少し明るい
		return select(frontFacing, top.mul(mix(1.1, 0.92, lt)), under);
	})();
	leafMat.roughnessNode = select(frontFacing, float(0.62), float(0.8));
	const leaves = new THREE.Mesh(mergeGeometries(leafParts), leafMat);
	for (const g of leafParts) g.dispose();
	leaves.castShadow = true;
	leaves.geometry.computeBoundingSphere();
	leaves.geometry.boundingSphere.radius += 0.14; // 枝の揺れ＋葉先のそよぎ
	group.add(leaves);

	// 飾りを付ける点：手前（見る人の側）に向いた、外側の枝先を選ぶ
	const toViewer = new THREE.Vector3(-3.5, 0, 5.6).normalize();
	const axis = new THREE.Vector3();
	const outward = a => {
		axis.set(a.pos.x, 0, a.pos.z);
		return { r: axis.length(), facing: axis.normalize().dot(toViewer) };
	};
	const hangSpots = anchors
		.map(a => ({ ...a, ...outward(a) }))
		.filter(a => a.r > 0.18 && a.facing > -0.35 && a.pos.y > 1.45)
		.sort((a, b) => a.pos.y - b.pos.y);
	const topPoint = branches.reduce((best, b) => {
		const e = b.curve.getPointAt(1);
		return e.y > best.y ? e : best;
	}, new THREE.Vector3());
	// 枝に巻く電球の並び：幹と太い枝に沿って、少し螺旋に
	const wrapPoints = [];
	for (const b of branches.filter(b => b.depth <= 2)) {
		const len = b.curve.getLength();
		const n = Math.max(2, Math.round(len / 0.05));
		for (let i = 0; i < n; i++) {
			const t = (i + 0.5) / n;
			if (b.depth === 0 && t < 0.35) continue;
			const p = b.curve.getPointAt(t);
			const tg = b.curve.getTangentAt(t);
			const side = new THREE.Vector3().crossVectors(tg, up).normalize();
			if (side.lengthSq() < 0.1) side.set(1, 0, 0);
			const r = b.r0 + (b.r1 - b.r0) * t + 0.012;
			side.applyAxisAngle(tg, i * 1.9);
			wrapPoints.push({ pos: p.addScaledVector(side, r), phase: b.phase });
		}
	}
	// 外側から現れる順番（幹から遠いほど早く）
	const maxR = Math.max(...wrapPoints.map(w => Math.hypot(w.pos.x, w.pos.y - 1.4, w.pos.z)), 0.01);
	const orderOf = p => 1 - Math.min(1, Math.hypot(p.x, p.y - 1.4, p.z) / maxR);

	const pickSpots = (count, seed) => {
		const r = createRng(seed);
		const pool = [...hangSpots];
		const out = [];
		while (out.length < count && pool.length) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
		return out;
	};

	// ── 飾りの部品 ──

	/** 光の粒（電球）。夜ほど明るく、±10%・2Hz 以下でゆらぐ */
	function bulbs(points, palette, size, strength) {
		const max = points.length;
		const posArr = new Float32Array(max * 3);
		const phArr = new Float32Array(max);
		const ordArr = new Float32Array(max);
		const colArr = new Float32Array(max * 3);
		const c = new THREE.Color();
		points.forEach((p, i) => {
			posArr.set([p.pos.x, p.pos.y, p.pos.z], i * 3);
			phArr[i] = p.phase;
			ordArr[i] = orderOf(p.pos);
			c.set(palette[i % palette.length]);
			colArr.set([c.r, c.g, c.b], i * 3);
		});
		const base = instancedBufferAttribute(new THREE.InstancedBufferAttribute(posArr, 3));
		const ph = instancedBufferAttribute(new THREE.InstancedBufferAttribute(phArr, 1));
		const ord = instancedBufferAttribute(new THREE.InstancedBufferAttribute(ordArr, 1));
		const col = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colArr, 3));
		const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
		const s = smoothstep(ord.mul(0.55), ord.mul(0.55).add(0.45), uShow);
		mat.positionNode = base.add(swayAt(base, ph));
		mat.scaleNode = vec2(size, size).mul(s);
		const freq = ph.mul(0.37).fract().mul(1.4).add(0.3); // 0.3〜1.7Hz
		const flick = sin(time.mul(freq.mul(Math.PI * 2)).add(ph.mul(7.0))).mul(0.1).add(1);
		mat.colorNode = col.mul(strength).mul(uGlow).mul(flick);
		mat.opacityNode = Fn(() => {
			const d = length(uv().sub(0.5)).mul(2);
			const core = smoothstep(0.35, 0.0, d);
			const halo = pow(clamp(float(1).sub(d), 0, 1), 2.2).mul(0.35);
			return core.add(halo).mul(s);
		})();
		const sprite = new THREE.Sprite(mat);
		sprite.count = max;
		sprite.frustumCulled = false;
		sprite.renderOrder = 8;
		sprite.userData.fullCount = max;
		return sprite;
	}

	/** 糸で吊るす：吊り点から飾りの上まで細い糸 */
	function thread(from, to) {
		const len = from.distanceTo(to);
		const g = new THREE.CylinderGeometry(0.0009, 0.0009, len, 3, 1, true);
		g.translate(0, -len / 2, 0);
		g.translate(from.x, from.y, from.z);
		return g;
	}

	/** 吊るす飾りをまとめる。make(spot, center, i) が形を返す */
	function hanging(spots, drop, make, phaseBoost = 0) {
		const parts = [];
		const threads = [];
		spots.forEach((s, i) => {
			const len = drop + (i % 3) * 0.02;
			const center = s.pos.clone().add(new THREE.Vector3(0, -len, 0));
			const order = orderOf(s.pos);
			const g = make(s, center, i);
			if (!g) return;
			const list = Array.isArray(g) ? g : [g];
			for (const part of list) {
				tag(part.geo, { anchor: s.pos, center, order, phase: s.phase + phaseBoost + i, hang: 1 });
				parts.push(part);
			}
			const th = thread(s.pos, center.clone().add(new THREE.Vector3(0, 0.02, 0)));
			tag(th, { anchor: s.pos, center: s.pos, order, phase: s.phase + phaseBoost + i, hang: 1 });
			threads.push(th);
		});
		return { parts, threads };
	}

	/** 材料ごとにまとめて1つの形にする */
	function meshesByMaterial(parts, extra = []) {
		const byMat = new Map();
		for (const p of [...parts, ...extra]) {
			if (!byMat.has(p.mat)) byMat.set(p.mat, []);
			byMat.get(p.mat).push(p.geo);
		}
		const out = [];
		for (const [mat, geos] of byMat) {
			const mesh = new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g)).map(stripTo)), mat);
			mesh.frustumCulled = false;
			mesh.castShadow = false;
			out.push(mesh);
		}
		return out;
	}
	const KEEP = ['position', 'normal', 'color', 'aAnchor', 'aCenter', 'aOrder', 'aPhase', 'aHang', 'aLeafT', 'aUnit'];
	function stripTo(g) {
		for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name);
		if (!g.attributes.normal) g.computeVertexNormals();
		const n = g.attributes.position.count;
		if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
		if (!g.attributes.aUnit) g.setAttribute('aUnit', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
		return g;
	}

	const ornamentMat = (opts, extra) => {
		const m = new THREE.MeshPhysicalNodeMaterial({ ...opts });
		m.positionNode = motion({ grow: true });
		if (extra) extra(m);
		return m;
	};
	const threadMat = ornamentMat({ color: '#d9cfae', roughness: 0.8 });

	// ── 行事ごとの装い ──

	const builders = {
		christmas() {
			const g = new THREE.Group();
			const n = quality.particles < 0.5 ? 70 : quality.particles < 0.8 ? 110 : 150;
			const pts = wrapPoints.filter((_, i) => i % Math.max(1, Math.round(wrapPoints.length / n)) === 0).slice(0, n);
			g.add(bulbs(pts, ['#ffcf8a', '#ffd9a0', '#ffbf70'], 0.034, 5.5));
			const red = ornamentMat({ color: '#a5101c', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }, m => {
				m.emissiveNode = color('#ff4030').mul(0.035).mul(uGlow);
			});
			const gold = ornamentMat({ color: '#d8a845', metalness: 0.75, roughness: 0.3 }, m => {
				m.emissiveNode = color('#ffb35a').mul(0.06).mul(uGlow);
			});
			const { parts, threads } = hanging(pickSpots(quality.particles < 0.5 ? 14 : 24, 11), 0.05, (s, c, i) => {
				const r = i % 4 === 0 ? 0.034 : 0.026;
				const ball = new THREE.SphereGeometry(r, 18, 12);
				ball.translate(c.x, c.y - r, c.z);
				const cap = new THREE.CylinderGeometry(0.006, 0.006, 0.01, 8);
				cap.translate(c.x, c.y + 0.002, c.z);
				return [{ geo: ball, mat: i % 2 ? gold : red }, { geo: cap, mat: gold }];
			});
			for (const mesh of meshesByMaterial(parts, threads.map(t => ({ geo: t, mat: threadMat })))) g.add(mesh);
			// てっぺんの星
			const starGeo = new THREE.ExtrudeGeometry(starShape(0.07, 0.03), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2 });
			starGeo.center();
			const starAt = topPoint.clone().add(new THREE.Vector3(0, 0.09, 0));
			starGeo.rotateY(-0.55);
			starGeo.translate(starAt.x, starAt.y, starAt.z);
			tag(starGeo, { anchor: topPoint, center: starAt, order: 1, phase: 0 });
			const starMat = ornamentMat({ color: '#f6cf6a', metalness: 0.6, roughness: 0.25 }, m => {
				m.emissiveNode = color('#ffc35a').mul(mix(0.6, 2.4, uGlow)).mul(sin(time.mul(1.3)).mul(0.08).add(1));
			});
			for (const mesh of meshesByMaterial([{ geo: starGeo, mat: starMat }])) g.add(mesh);
			g.add(bulbs([{ pos: starAt, phase: 0 }], ['#ffd27a'], 0.32, 1.6));
			return g;
		},
		newYear() {
			const g = new THREE.Group();
			const pts = wrapPoints.filter((_, i) => i % 6 === 0).slice(0, quality.particles < 0.5 ? 18 : 30);
			g.add(bulbs(pts, ['#ffd98a'], 0.026, 3.2));
			const red = ornamentMat({ color: '#c0182a', roughness: 0.35, clearcoat: 0.6 });
			const white = ornamentMat({ color: '#f4efe6', roughness: 0.4, clearcoat: 0.6 });
			const goldPaper = ornamentMat({ color: '#e0b04f', metalness: 0.55, roughness: 0.38, vertexColors: true, side: THREE.DoubleSide }, m => {
				m.emissiveNode = color('#ffb84a').mul(0.05).mul(uGlow);
			});
			const spots = pickSpots(quality.particles < 0.5 ? 8 : 14, 23);
			const { parts, threads } = hanging(spots, 0.04, (s, c, i) => {
				if (i % 2 === 0) {
					// 紅白の水引：赤と白の結びを少しずらして重ね、下に房を垂らす
					const k1 = new THREE.TorusKnotGeometry(0.03, 0.0032, 72, 5, 2, 3);
					const k2 = k1.clone();
					k1.rotateX(Math.PI / 2).rotateY(0.3).translate(c.x - 0.002, c.y - 0.02, c.z);
					k2.rotateX(Math.PI / 2).rotateY(0.3).translate(c.x + 0.003, c.y - 0.022, c.z + 0.002);
					const t1 = new THREE.CylinderGeometry(0.002, 0.002, 0.06, 4);
					t1.translate(c.x - 0.006, c.y - 0.07, c.z);
					const t2 = new THREE.CylinderGeometry(0.002, 0.002, 0.06, 4);
					t2.translate(c.x + 0.006, c.y - 0.07, c.z);
					return [{ geo: k1, mat: red }, { geo: k2, mat: white }, { geo: t1, mat: red }, { geo: t2, mat: white }];
				}
				const fan = fanGeometry(0.075);
				fan.rotateY(between(rng, -0.6, 0.3));
				fan.translate(c.x, c.y - 0.03, c.z);
				return [{ geo: fan, mat: goldPaper }];
			});
			for (const mesh of meshesByMaterial(parts, threads.map(t => ({ geo: t, mat: threadMat })))) g.add(mesh);
			// 鉢に松の小枝（3本）
			const pine = ornamentMat({ color: '#2f5a2e', roughness: 0.7, side: THREE.DoubleSide });
			const twig = ornamentMat({ color: '#5a4430', roughness: 0.9 });
			const pineParts = [];
			for (let s = 0; s < 3; s++) {
				const a = -0.9 + s * 0.75;
				const base = new THREE.Vector3(Math.cos(a) * -0.2, 0.6, Math.sin(a) * 0.2 + 0.05);
				const tipDir = new THREE.Vector3(Math.cos(a) * -0.4, 1, Math.sin(a) * 0.4).normalize();
				const curve = new THREE.CatmullRomCurve3([base, base.clone().addScaledVector(tipDir, 0.12).add(new THREE.Vector3(0, 0, 0.02)), base.clone().addScaledVector(tipDir, 0.24)]);
				const stem = taperedTube(curve, 6, 5, 0.006, 0.003);
				tag(stem, { anchor: base, center: base, order: 0.2, phase: s });
				pineParts.push({ geo: stem, mat: twig });
				for (let c = 0; c < 6; c++) {
					const at2 = curve.getPointAt(0.3 + c * 0.13);
					const needles = [];
					for (let k = 0; k < 22; k++) {
						const d = new THREE.Vector3(between(rng, -1, 1), between(rng, -0.2, 1), between(rng, -1, 1)).normalize();
						const L = between(rng, 0.045, 0.07);
						const side = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(0.0016);
						const tipP = at2.clone().addScaledVector(d, L);
						needles.push(at2.x - side.x, at2.y - side.y, at2.z - side.z, at2.x + side.x, at2.y + side.y, at2.z + side.z, tipP.x, tipP.y, tipP.z);
					}
					const ng = new THREE.BufferGeometry();
					ng.setAttribute('position', new THREE.Float32BufferAttribute(needles, 3));
					ng.computeVertexNormals();
					tag(ng, { anchor: base, center: at2, order: 0.2, phase: s });
					pineParts.push({ geo: ng, mat: pine });
				}
			}
			for (const mesh of meshesByMaterial(pineParts)) g.add(mesh);
			return g;
		},
		valentine() {
			const g = new THREE.Group();
			const heartGeo = new THREE.ExtrudeGeometry(heartShape(0.028), { depth: 0.01, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 3, curveSegments: 10 });
			heartGeo.center();
			const red = ornamentMat({ color: '#d0142e', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.88 }, m => {
				m.emissiveNode = color('#ff2a4a').mul(mix(0.06, 0.32, uGlow));
			});
			const pink = ornamentMat({ color: '#f07aa0', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.88 }, m => {
				m.emissiveNode = color('#ff8ab4').mul(mix(0.06, 0.3, uGlow));
			});
			const { parts, threads } = hanging(pickSpots(quality.particles < 0.5 ? 14 : 26, 37), 0.05, (s, c, i) => {
				const h = heartGeo.clone();
				h.rotateY(between(rng, -0.7, 0.4)).rotateZ(between(rng, -0.25, 0.25));
				h.translate(c.x, c.y - 0.03, c.z);
				return [{ geo: h, mat: i % 3 === 0 ? pink : red }];
			});
			for (const mesh of meshesByMaterial(parts, threads.map(t => ({ geo: t, mat: threadMat })))) g.add(mesh);
			// 細い金のリボン：枝の間をゆるく螺旋に渡す
			const ribbonPts = [];
			for (let i = 0; i <= 40; i++) {
				const t = i / 40;
				const a = t * Math.PI * 4.2 + 0.5;
				const r = 0.28 + 0.22 * Math.sin(t * Math.PI);
				ribbonPts.push(new THREE.Vector3(Math.cos(a) * r - 0.05, 1.6 + t * 0.75, Math.sin(a) * r));
			}
			const ribbonCurve = new THREE.CatmullRomCurve3(ribbonPts);
			const ribbon = taperedTube(ribbonCurve, 160, 3, 0.0035, 0.0035);
			ribbon.scale(1, 1, 1);
			ribbon.setAttribute('aAnchor', ribbon.attributes.position.clone());
			ribbon.setAttribute('aCenter', ribbon.attributes.position.clone());
			const ord = new Float32Array(ribbon.attributes.position.count);
			for (let i = 0; i < ord.length; i++) ord[i] = 1 - ribbon.attributes.uv.getY(i);
			ribbon.setAttribute('aOrder', new THREE.BufferAttribute(ord, 1));
			fill(ribbon, 'aPhase', 0.7);
			fill(ribbon, 'aHang', 0);
			fill(ribbon, 'aLeafT', 0);
			const goldRibbon = ornamentMat({ color: '#e8bd5a', metalness: 0.8, roughness: 0.28 }, m => {
				m.emissiveNode = color('#ffc46a').mul(0.12).mul(uGlow);
			});
			for (const mesh of meshesByMaterial([{ geo: ribbon, mat: goldRibbon }])) g.add(mesh);
			return g;
		},
		tanabata() {
			const g = new THREE.Group();
			const five = ['#d9473f', '#3c64c8', '#e8c34a', '#f3efe6', '#7a4fb0'];
			// 紙は夜でも色がわかるよう、上の電球の明かりを受けたくらいにほんのり明るくする
			const paperMats = five.map(c => ornamentMat({ color: c, roughness: 0.85, side: THREE.DoubleSide, sheen: 0.4 }, m => { m.emissiveNode = color(c).mul(mix(0.03, 0.16, uGlow)); }));
			const { parts, threads } = hanging(pickSpots(quality.particles < 0.5 ? 16 : 30, 53), 0.025, (s, c, i) => {
				const strip = new THREE.PlaneGeometry(0.03, 0.13, 1, 4);
				strip.translate(0, -0.065, 0);
				strip.rotateY(between(rng, -0.9, 0.4));
				strip.translate(c.x, c.y, c.z);
				return [{ geo: strip, mat: paperMats[i % 5] }];
			}, 0.5);
			// 紙の吹き流し（3つ）：小さな玉の下に、長い紙の帯を輪に垂らす
			const streamers = pickSpots(3, 71).map((s, k) => ({ ...s, pos: s.pos.clone() }));
			const ball = ornamentMat({ color: '#f2c14e', roughness: 0.7 });
			const st = hanging(streamers, 0.03, (s, c, k) => {
				const list = [];
				const b = new THREE.SphereGeometry(0.03, 14, 10);
				b.translate(c.x, c.y - 0.03, c.z);
				list.push({ geo: b, mat: ball });
				for (let j = 0; j < 12; j++) {
					const a = (j / 12) * Math.PI * 2;
					const strip = new THREE.PlaneGeometry(0.012, 0.36, 1, 8);
					strip.translate(0, -0.18, 0);
					strip.rotateY(-a);
					strip.translate(c.x + Math.cos(a) * 0.026, c.y - 0.05, c.z + Math.sin(a) * 0.026);
					list.push({ geo: strip, mat: paperMats[(j + k) % 5] });
				}
				return list;
			}, 2.2);
			for (const mesh of meshesByMaterial([...parts, ...st.parts], [...threads, ...st.threads].map(t => ({ geo: t, mat: threadMat })))) g.add(mesh);
			return g;
		},
		halloween() {
			const g = new THREE.Group();
			const n = quality.particles < 0.5 ? 40 : 80;
			const pts = wrapPoints.filter((_, i) => i % Math.max(1, Math.round(wrapPoints.length / n)) === 0).slice(0, n);
			g.add(bulbs(pts, ['#ff7a1a', '#a35cff', '#ff7a1a'], 0.05, 2.6));
			// かぼちゃのランタン：くり抜いた目と口から、中の火の光がもれる
			const pumpkinMat = ornamentMat({ color: '#e0731f', roughness: 0.55, clearcoat: 0.3 }, m => {
				m.emissiveNode = Fn(() => {
					const u = attribute('aUnit', 'vec3');
					const front = smoothstep(0.35, 0.6, u.z);
					// 目（2つの三角）と、ぎざぎざの口
					const ex = abs(abs(u.x).sub(0.32));
					const eye = step(ex.mul(1.6), u.y.sub(0.08)).mul(step(u.y, 0.36));
					const mouth = step(abs(u.y.add(0.2).sub(sin(u.x.mul(26)).mul(0.04))), 0.085).mul(step(abs(u.x), 0.5));
					const carve = clamp(eye.add(mouth), 0, 1).mul(front);
					const flick = sin(time.mul(9.0).add(u.x.mul(3))).mul(0.06).add(sin(time.mul(1.7)).mul(0.04)).add(1);
					const inner = color('#ffb347').mul(carve).mul(mix(1.2, 5.0, uGlow)).mul(flick);
					// 皮の内側から少し透ける光
					return inner.add(color('#ff7a1a').mul(0.05).mul(uGlow));
				})();
			});
			const stemMat = ornamentMat({ color: '#4d5a2a', roughness: 0.8 });
			const facing = Math.atan2(-3.5, 5.6); // 見る人のほうを向ける
			const { parts, threads } = hanging(pickSpots(quality.particles < 0.5 ? 5 : 8, 97), 0.05, (s, c) => {
				const r = 0.05;
				const body = pumpkinGeometry(r);
				body.rotateY(facing);
				body.translate(c.x, c.y - r * 0.8, c.z);
				const stem = new THREE.CylinderGeometry(0.004, 0.006, 0.016, 6);
				stem.translate(c.x, c.y + 0.004, c.z);
				return [{ geo: body, mat: pumpkinMat }, { geo: stem, mat: stemMat }];
			});
			// 鉢のそばに大きなかぼちゃ
			const big = pumpkinGeometry(0.12);
			big.rotateY(facing);
			const bigAt = new THREE.Vector3(-0.42, 0.095, 0.3);
			big.translate(bigAt.x, bigAt.y, bigAt.z);
			tag(big, { anchor: bigAt, center: bigAt, order: 0.1, phase: 0 });
			const bigStem = new THREE.CylinderGeometry(0.012, 0.018, 0.05, 7);
			bigStem.translate(bigAt.x, bigAt.y + 0.105, bigAt.z);
			tag(bigStem, { anchor: bigAt, center: bigAt, order: 0.1, phase: 0 });
			for (const mesh of meshesByMaterial([...parts, { geo: big, mat: pumpkinMat }, { geo: bigStem, mat: stemMat }], threads.map(t => ({ geo: t, mat: threadMat })))) g.add(mesh);
			// 大きなかぼちゃの中の灯り
			g.add(bulbs([{ pos: bigAt.clone().add(new THREE.Vector3(0.02, 0.02, 0.04)), phase: 0 }], ['#ffa040'], 0.5, 0.9));
			return g;
		},
	};

	// ── 装いの切り替え ──
	const built = new Map();
	let shown = null; // いま付いている装い
	let forced; // 確認用に選んだ装い（undefined なら日付で決める）
	let mode = 'auto'; // 'auto'（季節に合わせる）か 'off'（飾らない）
	let checkIn = 0;
	let wanted = null;
	const dressGroup = new THREE.Group();
	group.add(dressGroup);
	const groupFor = id => {
		if (!built.has(id)) built.set(id, builders[id]());
		return built.get(id);
	};

	return {
		group,
		get dress() { return shown; },
		/** 装いを入れ替えている途中。飾り自体は影を落とさない */
		get changing() { return wanted !== shown || (!!shown && uShow.value < 1); },
		/** 確認用：行事を選ぶ（null は飾りなし、undefined は日付に戻す） */
		setDress(id) { forced = id; checkIn = 0; },
		/** 'auto'（季節に合わせる）か 'off'（飾らない） */
		setMode(m) { mode = m; checkIn = 0; },
		update(dtMs, ctx) {
			const w = ctx.weather;
			uWind.value = w.wind.strength;
			uWindDir.value.set(Math.sin(w.wind.dir), -Math.cos(w.wind.dir));
			uGlow.value = 0.35 + 0.65 * (1 - ctx.sky.capsuleDay);
			// 日付は10秒ごとに見れば十分（日付が変わったときも、静かに入れ替わる）
			checkIn -= dtMs;
			if (checkIn <= 0) {
				checkIn = 10000;
				wanted = mode === 'off' ? null : forced !== undefined ? forced : dressFor(now());
			}
			if (wanted !== shown) {
				if (shown && uShow.value > 0) {
					uShow.value = Math.max(0, uShow.value - dtMs / OUT_DIR);
				} else {
					if (shown) dressGroup.remove(groupFor(shown));
					shown = wanted;
					uShow.value = 0;
					if (shown) dressGroup.add(groupFor(shown));
					uTreeLight.value.set(TREE_LIGHT[shown] ?? '#000000');
				}
			} else if (shown && uShow.value < 1) {
				uShow.value = Math.min(1, uShow.value + dtMs / IN_DIR);
			}
		},
		setQuality(q) {
			uSwayQ.value = q.plantSway ? 1 : 0.15;
			for (const g of built.values()) {
				g.traverse(o => {
					if (o.isSprite && o.userData.fullCount > 1) o.count = q.particles < 0.5 ? Math.ceil(o.userData.fullCount * 0.5) : o.userData.fullCount;
				});
			}
		},
	};
}
