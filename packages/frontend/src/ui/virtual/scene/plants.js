/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 天井から垂れる植物（ポトス）と、マクラメの吊り鉢のシダ、水の筋。秘密基地らしさを出す。
// つるも葉も1つの形にまとめ、頂点ごとに「根元・根元からの距離・揺れの位相」を持たせて、
// 頂点シェーダーで「風の強さ × 根元からの距離²」だけ揺らす。

import * as THREE from 'three/webgpu';
import { Fn, If, uniform, vec2, vec3, float, mix, sin, cos, time, attribute, positionLocal, smoothstep, fract, uv, step, color, instancedBufferAttribute, hash, instanceIndex, length, clamp, pow, abs, mx_noise_float } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withIndex } from './geometry-index.js';
import { createRng, between } from '../logic/rng.js';
import { setColor } from './sky.js';

const CEIL_Y = 2.8;
const EDGE_Z = -2.42;

/** つるの根元と長さ。前の縁に 18 本、左の壁ぎわに 7 本（壁の灯りの前は避ける）、右の縁に 4 本。 */
function vineRoots(rng) {
	const roots = [];
	const front = [-3.85, -3.45, -3.05, -2.65, -2.3, -1.9, -1.55, -1.15, -0.6, 0.15, 0.75, 1.25, 1.7, 2.15, 2.6, 3.0, 3.4, 3.8];
	for (const x of front) roots.push({ x: x + between(rng, -0.1, 0.1), y: CEIL_Y - 0.08, z: EDGE_Z + between(rng, -0.05, 0.08), len: between(rng, 0.6, 2.2) });
	for (const z of [-1.75, -0.3, 0.4, 1.2, 1.9, 3.2, 4.0]) roots.push({ x: -3.92, y: CEIL_Y - 0.05, z: z + between(rng, -0.12, 0.12), len: between(rng, 0.7, 1.9) });
	for (const z of [-1.0, 0.6, 1.8, 3.0]) roots.push({ x: 3.95, y: CEIL_Y - 0.05, z: z + between(rng, -0.2, 0.2), len: between(rng, 0.6, 1.6) });
	// 真ん中（火と空の間）はつるを短くして、景色をふさがない
	for (const r of roots) if (Math.abs(r.x) < 1.0 && r.z < -2) r.len = Math.min(r.len, 0.9);
	return roots;
}

function tagged(geo, root, phase, dropOf) {
	const n = geo.attributes.position.count;
	const rootArr = new Float32Array(n * 3);
	const dropArr = new Float32Array(n);
	const phaseArr = new Float32Array(n).fill(phase);
	const p = geo.attributes.position;
	for (let i = 0; i < n; i++) {
		rootArr.set([root.x, root.y, root.z], i * 3);
		dropArr[i] = dropOf(p.getX(i), p.getY(i), p.getZ(i));
	}
	geo.setAttribute('vineRoot', new THREE.BufferAttribute(rootArr, 3));
	geo.setAttribute('drop', new THREE.BufferAttribute(dropArr, 1));
	geo.setAttribute('phase', new THREE.BufferAttribute(phaseArr, 1));
	return geo;
}

/** 頂点ごとに「種類（0 茎・1 ポトス・2 シダの小葉・3 シダの葉軸）」と「葉ごとの種」を付ける */
function kindOf(g, kind, seed) {
	const n = g.attributes.position.count;
	g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
	g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(seed), 1));
	return g;
}

/** まとめるときに、どの形にもある属性だけを残す。
 * index は外さない（外すと共有していた頂点が三角形ごとに増え、頂点シェーダーが本描きと日の影で 3〜4 倍走る。2026-12-10）。
 * mergeGeometries は全部に index があるか全部ないかを求めるので、index のない形（シダの小葉）には順番どおりの index を付ける */
const KEEP = ['position', 'normal', 'uv', 'vineRoot', 'drop', 'phase', 'aKind', 'aSeed', 'shade'];
function onlyKeep(g) {
	const ng = withIndex(g);
	for (const name of Object.keys(ng.attributes)) if (!KEEP.includes(name)) ng.deleteAttribute(name);
	const n = ng.attributes.position.count;
	if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
	if (!ng.attributes.aKind) kindOf(ng, 0, -1);
	if (!ng.attributes.shade) ng.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(n).fill(-1), 1));
	return ng;
}

/** ポトスの葉。付け根がくぼんだハート形で、真ん中の筋に沿って少し谷折りになり、先が反る。uv は x が筋からの左右（-1〜1）、y が付け根から先（0〜1） */
function pothosLeaf() {
	const L = 0.1;
	const W = 0.042;
	const rows = 9;
	const cols = 6;
	const pos = [];
	const uvs = [];
	for (let i = 0; i <= rows; i++) {
		const v = i / rows;
		const w = W * Math.pow(Math.sin(Math.PI * (v * 0.85 + 0.15)), 0.7) * (1 - 0.2 * v);
		for (let j = 0; j <= cols; j++) {
			const u = (j / cols) * 2 - 1;
			const x = u * w;
			// 付け根のくぼみ：真ん中ほど上へ引き込む
			const y = v * L + L * 0.1 * (1 - Math.abs(u)) * Math.pow(1 - v, 6) - L * 0.1 * Math.pow(1 - v, 6);
			const z = -Math.abs(u) * w * 0.28 - v * v * 0.014;
			pos.push(x, y, z);
			uvs.push(u, v);
		}
	}
	const idx = [];
	for (let i = 0; i < rows; i++) {
		for (let j = 0; j < cols; j++) {
			const a = i * (cols + 1) + j;
			const b = a + cols + 1;
			idx.push(a, b, a + 1, a + 1, b, b + 1);
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	g.setIndex(idx);
	g.computeVertexNormals();
	// 葉柄のぶん、少し茎から離す
	g.translate(0, 0.012, 0);
	return g;
}

export function createPlants(scene, quality) {
	const rng = createRng(1225);
	const uWind = uniform(0.2);
	const uWindDir = uniform(new THREE.Vector2(0, 1));
	const uSway = uniform(quality.plantSway ? 1 : 0.15);
	const uWet = uniform(0);

	// 天井の縁のプランター（つるの出どころ）
	const trough = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.16, 0.26), new THREE.MeshStandardNodeMaterial({ color: '#2a2724', roughness: 0.8 }));
	trough.position.set(0, CEIL_Y - 0.08, EDGE_Z);
	scene.add(trough);

	const roots = vineRoots(rng);
	const stems = [];
	const leaves = [];
	const pothos = pothosLeaf();

	for (const r of roots) {
		const phase = rng() * Math.PI * 2;
		// 茎：少し曲がりながら垂れる細い管
		const pts = [];
		const segs = 8;
		for (let i = 0; i <= segs; i++) {
			const t = i / segs;
			pts.push(new THREE.Vector3(r.x + Math.sin(t * 3 + phase) * 0.05 * t, r.y - t * r.len, r.z + Math.cos(t * 2 + phase) * 0.04 * t));
		}
		const curve = new THREE.CatmullRomCurve3(pts);
		const tube = new THREE.TubeGeometry(curve, 12, 0.0045, 4, false);
		stems.push(kindOf(tagged(tube, r, phase, (x, y) => r.y - y), 0, -1));
		// ポトスの葉：節ごとに互い違いに付き、根元ほど大きく、先ほど小さい。葉は外と下を向いて垂れる
		const count = Math.max(4, Math.round(r.len / 0.06));
		for (let i = 0; i < count; i++) {
			const t = (i + 0.3 + rng() * 0.4) / count;
			const at = curve.getPoint(t);
			const g = pothos.clone();
			const s = between(rng, 0.9, 1.2) * (1.25 - 0.6 * t);
			g.scale(s, s, s);
			// 葉先が下と外を向くように回す（茎の左右へ交互に）
			const side = i % 2 ? 1 : -1;
			g.rotateX(Math.PI + between(rng, -0.35, 0.35)); // 先を下へ
			g.rotateZ(side * between(rng, 0.35, 0.8));
			// 表が部屋の内側（見る人の側）を向くように。前の縁は手前、左右の壁ぎわは部屋の真ん中へ
			const baseYaw = r.x < -3.8 ? -Math.PI / 2 : r.x > 3.8 ? Math.PI / 2 : Math.PI;
			g.rotateY(baseYaw + side * between(rng, 0.35, 0.85) + between(rng, -0.35, 0.35));
			g.translate(at.x + side * 0.012, at.y, at.z + 0.01);
			const seed = rng();
			kindOf(g, 1, seed);
			leaves.push(tagged(g, r, phase, () => r.y - at.y));
		}
	}
	for (const g of stems) g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(-1), 1));
	for (const g of leaves) g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(0.5), 1));

	// ── マクラメの吊り鉢と、シダ（ネフロレピス）。前に3つ、右の奥に1つ ──
	const ropeParts = [];
	const bowlParts = [];
	const fernParts = [];
	for (const [hx, hz, bowlY, seedN] of [[-2.95, -1.78, 1.92, 3], [2.32, -2.0, 1.98, 7], [-1.6, -1.98, 2.02, 11], [3.45, 2.15, 1.95, 5]]) {
		const hook = { x: hx, y: CEIL_Y - 0.02, z: hz };
		const phase = rng() * Math.PI * 2;
		const dropOf = (x, y) => hook.y - y;
		const R = 0.15;
		// 天井の輪
		const ring = new THREE.TorusGeometry(0.03, 0.005, 6, 16);
		ring.translate(hx, hook.y - 0.04, hz);
		ropeParts.push(tagged(ring, hook, phase, dropOf));
		// 4本の紐：輪から下り、途中の結び目を経て鉢の縁へ。縁から下はひし形の網になり、底で束ねて房に
		const knotY = bowlY + 0.38;
		const rimY = bowlY + 0.07;
		const bottomY = bowlY - 0.13;
		const top = new THREE.Vector3(hx, hook.y - 0.07, hz);
		for (let k = 0; k < 4; k++) {
			const a = (k / 4) * Math.PI * 2 + 0.4;
			const a2 = a + Math.PI / 4;
			const rim = new THREE.Vector3(hx + Math.cos(a) * R, rimY, hz + Math.sin(a) * R);
			const knot = new THREE.Vector3(hx + Math.cos(a) * 0.035, knotY, hz + Math.sin(a) * 0.035);
			const mid1 = new THREE.Vector3(hx + Math.cos(a - Math.PI / 4) * R * 0.95, bowlY - 0.03, hz + Math.sin(a - Math.PI / 4) * R * 0.95);
			const mid2 = new THREE.Vector3(hx + Math.cos(a2) * R * 0.95, bowlY - 0.03, hz + Math.sin(a2) * R * 0.95);
			const bottom = new THREE.Vector3(hx, bottomY, hz);
			for (const path of [[top, knot, rim, mid1, bottom], [top, knot.clone().add(new THREE.Vector3(0.006, 0, 0.006)), rim.clone().add(new THREE.Vector3(0.008, 0, 0)), mid2, bottom]]) {
				const curve = new THREE.CatmullRomCurve3(path, false, 'chordal');
				ropeParts.push(tagged(new THREE.TubeGeometry(curve, 28, 0.0035, 4, false), hook, phase, dropOf));
			}
			const bead = new THREE.SphereGeometry(0.011, 8, 6);
			bead.translate(knot.x, knot.y, knot.z);
			ropeParts.push(tagged(bead, hook, phase, dropOf));
		}
		// 底の結び目と房
		const gather = new THREE.SphereGeometry(0.022, 10, 8);
		gather.scale(1, 1.3, 1);
		gather.translate(hx, bottomY, hz);
		ropeParts.push(tagged(gather, hook, phase, dropOf));
		for (let k = 0; k < 14; k++) {
			const a = (k / 14) * Math.PI * 2;
			const len = between(rng, 0.18, 0.26);
			const strand = new THREE.CatmullRomCurve3([
				new THREE.Vector3(hx, bottomY - 0.01, hz),
				new THREE.Vector3(hx + Math.cos(a) * 0.012, bottomY - len * 0.5, hz + Math.sin(a) * 0.012),
				new THREE.Vector3(hx + Math.cos(a) * 0.02, bottomY - len, hz + Math.sin(a) * 0.02),
			]);
			ropeParts.push(tagged(new THREE.TubeGeometry(strand, 6, 0.0022, 3, false), hook, phase, dropOf));
		}
		// 鉢：砂色の陶器
		const bowl = new THREE.LatheGeometry([[0, -0.1], [0.07, -0.1], [0.12, -0.07], [0.145, 0.0], [0.15, 0.07], [0.142, 0.075], [0.135, 0.06], [0, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
		bowl.translate(hx, bowlY, hz);
		bowlParts.push(tagged(bowl, hook, phase, dropOf));

		// シダ：鉢から放射状に出た葉軸が弧を描いて垂れ、左右に小葉が並ぶ
		const frng = createRng(seedN * 97 + 13);
		const fronds = 26;
		for (let f = 0; f < fronds; f++) {
			const a = (f / fronds) * Math.PI * 2 + between(frng, -0.15, 0.15);
			const L = between(frng, 0.42, 0.72);
			const lift = between(frng, 0.08, 0.26);
			const o = new THREE.Vector3(hx + Math.cos(a) * 0.04, bowlY + 0.06, hz + Math.sin(a) * 0.04);
			const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
			const p1 = o.clone().addScaledVector(out, L * 0.25).add(new THREE.Vector3(0, lift, 0));
			const p2 = o.clone().addScaledVector(out, L * 0.55).add(new THREE.Vector3(0, lift * 0.6, 0));
			const p3 = o.clone().addScaledVector(out, L * 0.72).add(new THREE.Vector3(0, -L * 0.25, 0));
			const p4 = o.clone().addScaledVector(out, L * 0.8).add(new THREE.Vector3(0, -L * 0.62, 0));
			const curve = new THREE.CatmullRomCurve3([o, p1, p2, p3, p4]);
			const rachis = new THREE.TubeGeometry(curve, 16, 0.0018, 3, false);
			fernParts.push(kindOf(tagged(rachis, hook, phase, dropOf), 3, -1));
			const pinnae = 34;
			const fseed = frng();
			for (let i = 1; i < pinnae; i++) {
				const t = i / pinnae;
				const at = curve.getPointAt(t);
				const tan = curve.getTangentAt(t);
				const sideV = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
				const len = 0.052 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.7 + 0.008;
				for (const sgn of [1, -1]) {
					// 小葉：細長い葉。先が少し葉先側へ向き、少し下へ垂れる
					const dir = sideV.clone().multiplyScalar(sgn).addScaledVector(tan, 0.35).add(new THREE.Vector3(0, -0.15, 0)).normalize();
					const w = len * 0.32;
					const nrm = new THREE.Vector3().crossVectors(dir, tan).normalize().multiplyScalar(w);
					const tip = at.clone().addScaledVector(dir, len);
					const m1 = at.clone().addScaledVector(dir, len * 0.45).add(nrm);
					const m2 = at.clone().addScaledVector(dir, len * 0.45).sub(nrm);
					const g = new THREE.BufferGeometry();
					g.setAttribute('position', new THREE.Float32BufferAttribute([at.x, at.y, at.z, m1.x, m1.y, m1.z, tip.x, tip.y, tip.z, at.x, at.y, at.z, tip.x, tip.y, tip.z, m2.x, m2.y, m2.z], 3));
					g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0.45, 0, 1, 0, 0, 0, 1, -1, 0.45], 2));
					g.computeVertexNormals();
					fernParts.push(kindOf(tagged(g, hook, phase, dropOf), 2, fseed + t * 0.1));
				}
			}
		}
	}
	for (const g of fernParts) g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(0.5), 1));

	// 揺れ：風の向きへ寄りながら、根元から遠いほど大きく揺れる
	const sway = Fn(() => {
		const drop = attribute('drop', 'float');
		const ph = attribute('phase', 'float');
		const d2 = drop.mul(drop);
		const t = time;
		const gust = sin(t.mul(0.37).add(ph)).mul(0.5).add(0.5);
		const k = uWind.mul(uSway).mul(gust.mul(0.6).add(0.4));
		const ox = sin(t.mul(1.25).add(ph)).mul(0.05).add(uWindDir.x.mul(0.06)).mul(d2).mul(k);
		const oz = cos(t.mul(0.93).add(ph.mul(1.7))).mul(0.035).add(uWindDir.y.mul(0.05)).mul(d2).mul(k);
		// 風がないときも、ほんのわずかに揺らす
		const idle = sin(t.mul(0.6).add(ph)).mul(0.006).mul(drop);
		return positionLocal.add(vec3(ox.add(idle), ox.mul(oz).abs().mul(-0.3), oz));
	});

	// 葉の色：ポトスは艶のある緑に黄色い斑、シダは明るい黄緑。茎は緑がかった茶
	const plantMat = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.5, sheen: 0.25, sheenColor: new THREE.Color('#cfe8a8') });
	plantMat.positionNode = sway();
	// 葉の種類ごとに、その種類の色だけを計算する（ほかの種類の計算、特にポトスの斑のノイズをしない）。
	// 1 枚の葉の中は同じ種類なので、分かれ道は揃って進み、見た目は全部計算して選ぶのと同じ
	plantMat.colorNode = Fn(() => {
		const kind = attribute('aKind', 'float');
		const seed = attribute('aSeed', 'float');
		const q = uv();
		const col = color('#4d5f2c').toVar(); // 茎
		If(kind.greaterThanEqual(0.5).and(kind.lessThanEqual(2.5)), () => {
			If(kind.greaterThanEqual(1.5), () => {
				// シダ：葉軸のまわりが少し濃く、先へ行くほど明るい
				col.assign(mix(color('#3f7a2a'), color('#7db04a'), seed.fract()).mul(mix(0.85, 1.12, q.y)));
			}).Else(() => {
				// ポトス：葉ごとに緑の濃さを変え、葉脈に沿った金色の斑を流す
				const green = mix(color('#24561f'), color('#3f7a2c'), seed);
				const streak = mx_noise_float(vec3(q.x.mul(2.2).add(q.y.mul(1.3)), q.y.mul(7.0), seed.mul(31.0))).mul(0.5).add(0.5);
				const vari = smoothstep(0.58, 0.82, streak).mul(smoothstep(0.25, 0.75, fract(seed.mul(7.3))));
				const midrib = smoothstep(0.06, 0.0, abs(q.x)).mul(step(0.08, q.y)).mul(0.35);
				const veins = smoothstep(0.08, 0.0, abs(fract(q.y.mul(5.0).sub(abs(q.x).mul(1.6))).sub(0.5))).mul(abs(q.x)).mul(0.12);
				col.assign(mix(green, color('#d6cf6e'), vari).add(midrib.add(veins).mul(color('#b8d27a'))));
			});
		});
		return col;
	})();
	plantMat.roughnessNode = mix(mix(float(0.42), float(0.7), step(1.5, attribute('aKind', 'float'))), float(0.22), uWet);
	const plants = new THREE.Mesh(mergeGeometries([...stems, ...leaves, ...fernParts].map(g => onlyKeep(g))), plantMat);
	plants.frustumCulled = false;
	plants.castShadow = true;
	scene.add(plants);

	// 紐と鉢も同じ揺れで動く（吊り鉢は振り子のようにゆっくり）
	const ropeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
	ropeMat.positionNode = sway();
	ropeMat.colorNode = Fn(() => {
		const twist = sin(uv().x.mul(Math.PI * 8).add(uv().y.mul(220))).mul(0.5).add(0.5);
		return mix(color('#cbbd9f'), color('#efe6d2'), twist);
	})();
	const rope = new THREE.Mesh(mergeGeometries(ropeParts.map(g => onlyKeep(g))), ropeMat);
	rope.frustumCulled = false;
	rope.castShadow = true;
	scene.add(rope);
	const bowlMat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.55, clearcoat: 0.25 });
	bowlMat.positionNode = sway();
	bowlMat.colorNode = Fn(() => {
		const n = mx_noise_float(positionLocal.mul(40)).mul(0.5).add(0.5);
		return mix(color('#cfc4b2'), color('#e6ddcd'), n);
	})();
	const bowls = new THREE.Mesh(mergeGeometries(bowlParts.map(g => onlyKeep(g))), bowlMat);
	bowls.frustumCulled = false;
	bowls.castShadow = true;
	scene.add(bowls);

	// 水の筋：縁から垂れる細い水。光の粒が下へ流れる。雨のときは 12 本まで増やす
	const MAX_STREAKS = 12;
	const streakGeos = [];
	const streakXs = [];
	for (let i = 0; i < MAX_STREAKS; i++) {
		const x = i < 5 ? [-2.8, -1.1, 0.4, 1.9, 3.1][i] + between(rng, -0.2, 0.2) : between(rng, -3.8, 3.8);
		const len = between(rng, 0.25, 0.7);
		const g = new THREE.PlaneGeometry(0.012, len);
		g.translate(x, CEIL_Y - 0.16 - len / 2, EDGE_Z - 0.12);
		const n = g.attributes.position.count;
		g.setAttribute('streak', new THREE.BufferAttribute(new Float32Array(n).fill(i), 1));
		streakGeos.push(g);
		streakXs.push({ x, bottom: CEIL_Y - 0.16 - len });
	}
	const uStreaks = uniform(5);
	const uSkyHorizon = uniform(new THREE.Color());
	const waterMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
	waterMat.colorNode = mix(uSkyHorizon, vec3(1, 1, 1), 0.55);
	waterMat.opacityNode = Fn(() => {
		const idx = attribute('streak', 'float');
		const on = step(idx.add(0.5), uStreaks);
		const flow = pow(fract(uv().y.mul(3).add(time.mul(1.6)).add(idx.mul(0.37))), 6);
		const edge = smoothstep(0.0, 0.5, uv().x).mul(smoothstep(1.0, 0.5, uv().x));
		return on.mul(edge).mul(flow.mul(0.6).add(0.18));
	})();
	const water = new THREE.Mesh(mergeGeometries(streakGeos), waterMat);
	water.frustumCulled = false;
	water.renderOrder = 6;
	scene.add(water);

	// 滴：筋の先から落ちる。時刻から位置を決めるので状態を持たない
	const dropPos = new Float32Array(MAX_STREAKS * 3);
	streakXs.forEach((s, i) => dropPos.set([s.x, s.bottom, EDGE_Z - 0.12], i * 3));
	const dropMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
	const base = instancedBufferAttribute(new THREE.InstancedBufferAttribute(dropPos, 3));
	const seed = hash(instanceIndex);
	const period = mix(1.4, 3.0, seed);
	const ph = fract(time.div(period).add(seed));
	const fallT = ph.mul(period).min(1.1);
	dropMat.positionNode = base.sub(vec3(0, fallT.mul(fallT).mul(4.9), 0));
	dropMat.scaleNode = vec2(0.012, 0.03);
	dropMat.colorNode = mix(uSkyHorizon, vec3(1, 1, 1), 0.6);
	dropMat.opacityNode = Fn(() => {
		const d = length(uv().sub(0.5)).mul(2);
		const alive = step(ph.mul(period), 1.1);
		const on = step(float(instanceIndex).add(0.5), uStreaks);
		return clamp(float(1).sub(d), 0, 1).mul(alive).mul(on).mul(0.8);
	})();
	const drops = new THREE.Sprite(dropMat);
	drops.count = MAX_STREAKS;
	drops.frustumCulled = false;
	drops.renderOrder = 7;
	scene.add(drops);

	return {
		update(dtMs, ctx) {
			const w = ctx.weather;
			uWind.value = w.wind.strength;
			uWindDir.value.set(Math.sin(w.wind.dir), -Math.cos(w.wind.dir));
			const rain = w.kind === 'rainLight' ? w.intensity * 0.6 : w.kind === 'rainHeavy' ? w.intensity : 0;
			uStreaks.value = 5 + rain * (MAX_STREAKS - 5);
			uWet.value += (rain - uWet.value) * Math.min(1, dtMs / 4000);
			setColor(uSkyHorizon, ctx.sky.skyHorizon);
		},
		setQuality(q) {
			uSway.value = q.plantSway ? 1 : 0.15;
		},
	};
}
