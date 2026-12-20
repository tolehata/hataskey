/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 外壁・鉄道・船を同じ頂点形式にする。面の実寸（m）を渡し、窓は画素側で描く。
import * as THREE from 'three/webgpu';
import { aerialPerspective, cityVapor } from './air.js';
import { streetLighting } from './light-field.js';
import { scalar } from '../shader-values.js';
import { Fn, sin, length, dFdx, dFdy, texture, vec2, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, hash, max, min, materialOpacity, materialReference, select, screenCoordinate, sign, mix, normalWorld, normalize, positionWorld, pow, reflect, smoothstep, step, varying, vec3 } from 'three/tsl';

export const OFFICE = 1.45;
export const HOME = 1;
export const CABIN = 0.57;
export const LAMP = -1;
export const ENGINE = -2;
export const BEACON = -3;
export const LOUNGE = -4;


// 不透明の深度テストは維持し、遠距離の細部だけを画面上の固定パターンで間引く。
// 透明描画・別パスは不要。色、窓のアトラス、遮蔽は本体と共有する。
export function coverageNoise() {
	const pixel = floor(screenCoordinate.xy);
	return fract(fract(dot(pixel, vec2(0.06711056, 0.00583715))).mul(52.982));
}

// 街区を見下ろすたびに別の巨大なシェーダーを組まず、近景・遠景と葉の切り抜きの
// 違いだけを素材から読む。距離ごとの不透明度と境界の相補関係はそのまま保つ。
const detailNoise = coverageNoise();
const detailNear = detailNoise.lessThan(materialOpacity);
const detailFar = detailNoise.greaterThanEqual(float(1).sub(materialOpacity));
const detailShape = attribute('aDetail', 'vec4');
// 葉先と付け根の角を落とし、側脈の間にわずかな鋸歯を残す。
const leafMargin = detailShape.y.mul(float(1).sub(detailShape.y)).mul(0.89).add(0.259);
const leafEdge = abs(detailShape.x.sub(0.5)).add(fract(detailShape.y.mul(15)).mul(0.023));
const leafMask = detailShape.w.greaterThan(-4095).or(leafEdge.lessThan(leafMargin));
const far = materialReference('userData.facadeFar', 'float').greaterThan(0.5);
const solid = materialReference('userData.facadeLeaves', 'float').lessThan(0.5);
const detailMask = select(far, detailFar, detailNear).and(solid.or(leafMask));

export function fadingDetail(mesh, { distant = false, foliage = false } = {}) {
	const material = mesh.material.clone();
	material.maskNode = detailMask;
	material.userData.facadeDetail = true;
	material.userData.facadeFar = Number(distant);
	material.userData.facadeLeaves = Number(foliage);
	mesh.material = material;
	return (distance, start, end) => {
		const t = THREE.MathUtils.smoothstep(distance, start, end);
		material.opacity = distant ? t : 1 - t;
		mesh.visible = material.opacity > 0;
	};
}

// 街区は多数の小口・手摺を含む。面ごとの配列拡張を避け、座標変換の精度は確定まで保つ。
function grow(buffer, length) {
	const next = new Float64Array(length);
	next.set(buffer);
	return next;
}

export class Facades {
	quadCount = 0;
	positions = new Float64Array(0);
	detail = new Float64Array(0);
	tint = new Float64Array(0);
	color = new THREE.Color();
	lastTint = null;

	reserveQuad() {
		if (this.quadCount * 12 >= this.positions.length) {
			const capacity = Math.max(32, this.quadCount * 2);
			this.positions = grow(this.positions, capacity * 12);
			this.detail = grow(this.detail, capacity * 16);
			this.tint = grow(this.tint, capacity * 12);
		}
		return this.quadCount++;
	}

	quad(a, b, c, d, tint, kind = 0, seed = 0) {
		const width = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
		const height = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
		const face = this.reserveQuad();
		const { positions, detail } = this;
		const i = face * 12;
		positions[i] = a[0];
		positions[i + 1] = a[1];
		positions[i + 2] = a[2];
		positions[i + 3] = b[0];
		positions[i + 4] = b[1];
		positions[i + 5] = b[2];
		positions[i + 6] = c[0];
		positions[i + 7] = c[1];
		positions[i + 8] = c[2];
		positions[i + 9] = d[0];
		positions[i + 10] = d[1];
		positions[i + 11] = d[2];
		// 同じ建材の連続した面では sRGB の変換を共有。可変の Color はその都度読む。
		if (typeof tint !== 'number' || this.lastTint !== tint) {
			this.color.set(tint);
			this.lastTint = tint;
		}
		const { r, g, b: blue } = this.color;
		for (let j = 0; j < 4; j++) {
			const p = i + 3 * j, k = face * 16 + 4 * j;
			detail[k] = j === 1 || j === 2 ? width : 0;
			detail[k + 1] = j < 2 ? 0 : height;
			detail[k + 2] = kind;
			detail[k + 3] = seed;
			this.tint[p] = r;
			this.tint[p + 1] = g;
			this.tint[p + 2] = blue;
		}
	}

	// 灯具ごとのライトは増やさず、同じ面の四隅に異なる反射光を焼き込む。
	wash(a, b, c, d, hue, kind, l0, l1, l2, l3) {
		this.quad(a, b, c, d, hue, kind);
		const start = (this.quadCount - 1) * 12;
		for (let i = 0; i < 3; i++) {
			this.tint[start + i] *= l0;
			this.tint[start + i + 3] *= l1;
			this.tint[start + i + 6] *= l2;
			this.tint[start + i + 9] *= l3;
		}
	}

	// 葉の幅は先端へ細くなる。各節の実寸でなく葉全体に一続きのUVを与える。
	leafUV(base, tip) {
		const i = (this.quadCount - 1) * 16;
		for (let j = 0; j < 4; j++) {
			this.detail[i + 4 * j] = j === 0 || j === 3 ? 0 : 1;
			this.detail[i + 4 * j + 1] = j < 2 ? base : tip;
			this.detail[i + 4 * j + 3] = -4096;
		}
	}

	// 角の面取りをした棟も道路も、側面だけに窓をつける。
	block(x, y, z, w, h, depth, tint, kind = 0, seed = 0, bevel = 0) {
		const a = w * 0.5, b = depth * 0.5;
		const r = Math.min(bevel, a * 0.9, b * 0.9);
		const plan = r ? [
			[-a + r, b], [a - r, b], [a, b - r], [a, -b + r],
			[a - r, -b], [-a + r, -b], [-a, -b + r], [-a, b - r],
		] : [[-a, b], [a, b], [a, -b], [-a, -b]];
		const top = plan.map(([u, v]) => [x + u, y + h, z + v]);
		const bottom = plan.map(([u, v]) => [x + u, y, z + v]);
		for (let i = 0; i < plan.length; i++) {
			const j = (i + 1) % plan.length;
			this.quad(bottom[i], bottom[j], top[j], top[i], tint, kind, seed + i * 31);
		}
		for (let i = 1; i < plan.length - 1; i += 2) {
			this.quad(top[0], top[i], top[i + 1], top[i + 2], tint, Math.min(kind, 0));
			this.quad(bottom[0], bottom[i + 2], bottom[i + 1], bottom[i], tint, Math.min(kind, 0));
		}
	}

	// 観測ラウンジ、円筒形の塔、貯水槽。外周を分割し、それぞれに空の異なる角度を映す。
	drum(x, y, z, radius, h, tint, kind = 0, seed = 1, segments = 20) {
		const ring = Array.from({ length: segments }, (_, i) => {
			const a = Math.PI * 2 * i / segments;
			return [x + Math.sin(a) * radius, y, z + Math.cos(a) * radius];
		});
		const cap = ring.map(([u, , v]) => [u, y + h, v]);
		for (let i = 0; i < segments; i++) {
			const j = (i + 1) % segments;
			this.quad(ring[i], ring[j], cap[j], cap[i], tint, kind, seed + i * 17);
		}
		for (let i = 1; i < segments - 1; i += 2) {
			this.quad(cap[0], cap[i], cap[i + 1], cap[i + 2], tint);
			this.quad(ring[0], ring[i + 2], ring[i + 1], ring[i], tint);
		}
	}

	mesh(parent, material) {
		const geo = new THREE.BufferGeometry();
		// すべて独立した四角形。振り分けと座標変換が済んだ後、一度だけ最終サイズで確保する。
		const vertices = this.quadCount * 4;
		const Index = vertices >= 65536 ? Uint32Array : Uint16Array;
		const indices = new Index(vertices / 4 * 6);
		for (let v = 0, i = 0; v < vertices; v += 4, i += 6) {
			indices[i] = indices[i + 3] = v;
			indices[i + 1] = v + 1;
			indices[i + 2] = indices[i + 4] = v + 2;
			indices[i + 5] = v + 3;
		}
		geo.setIndex(new THREE.BufferAttribute(indices, 1));
		geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions.subarray(0, vertices * 3), 3));
		geo.setAttribute('aDetail', new THREE.Float32BufferAttribute(this.detail.subarray(0, vertices * 4), 4));
		geo.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint.subarray(0, vertices * 3), 3));
		geo.computeVertexNormals();
		const mesh = new THREE.Mesh(geo, material);
		parent.add(mesh);
		return mesh;
	}
}

// RGBは外壁の酸化斑、雨だれ、骨材。Aには部屋ごとに違う奥壁と家具の影を8×8室収める。
// 同じ小さなテクスチャを、外装は実寸、室内は視差のある窓枠の座標で引く。
function facadeAtlas() {
	const size = 256;
	const data = new Uint8Array(size * size * 4);
	let state = 623113;
	const rand = () => ((state = Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
	const field = Float32Array.from({ length: size * size }, rand);
	const sample = (x, y, sx, sy) => {
		const a = Math.floor(x / sx), b = Math.floor(y / sy);
		const nx = (a + 1) % (size / sx), ny = (b + 1) % (size / sy);
		const r = x / sx - a, t = y / sy - b;
		return (1 - t) * (field[a + b * size] * (1 - r) + field[nx + b * size] * r)
			+ t * (field[a + ny * size] * (1 - r) + field[nx + ny * size] * r);
	};
	const byte = a => Math.min(255, Math.max(0, a * 255));
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const i = (x + y * size) * 4;
			data[i] = byte(0.49 * sample(x, y, 64, 64) + 0.29 * sample(x, y, 16, 16) + 0.22 * sample(x, y, 4, 4));
			data[i + 1] = byte(0.44 * sample(x, y, 2, 32) + 0.36 * sample(x, y, 4, 128) + 0.2 * sample(x, y, 1, 8));
			data[i + 2] = byte(0.47 * sample(x, y, 8, 4) + 0.31 * sample(x, y, 2, 2) + 0.22 * rand());
		}
	}
	for (let i = 0; i < 64; i++) {
		const col = (i % 8) * 32, row = Math.floor(i / 8) * 32;
		const lamp = 7 + rand() * 18, drape = rand() * 12, dark = rand();
		const screen = 5 + rand() * 17, desk = 5 + rand() * 6;
		const pillar = rand() * 38, level = 15 + rand() * 7;
		for (let y = 0; y < 32; y++) {
			for (let x = 0; x < 32; x++) {
				// 頭上の間接照明、カーテンの襞、暗い側壁と机上の端末。
				const dx = x - lamp, dy = y - 23;
				let l = 0.077 + 0.46 * y / 32 + 0.65 * Math.exp(-0.014 * (dx * dx + dy * dy * 1.39));
				if (x < drape) l *= 0.34 + 0.2 * Math.cos(x * 1.42);
				if (x > 26 + dark * 5 || y > 28) l *= 0.36;
				if (dark > 0.69 && y > level) l *= y % 3 === 0 ? 0.52 : 0.89;
				if (Math.abs(x - pillar) < 1.2) l *= 0.18;
				if (x > screen && x < screen + 8 && y > desk && y < desk + 5) l = i % 4 === 0 ? 0.49 : 0.068;
				if (y < desk && x > screen - 5) l *= 0.12;
				if (y > 23 && y < 26 && Math.abs(dx) < 4) l = 0.98;
				// 生活の影は縮小時にも残るよう、アトラスを作る段階で奥壁に重ねる。
				if (i % 5 === 1 && x > 17 && x < 29 && y < 23) {
					const book = (x * 17 + Math.floor(y / 5) * 71 + i) % 11;
					l *= y % 5 === 0 || x === 23 ? 0.061 : 0.11 + 0.072 * book;
				} else if (i % 5 === 2) {
					const u = x - screen - 1.4, v = y - desk;
					if ((u - 0.6) ** 2 + 0.71 * (v - 9) ** 2 < 4.2 || (v < 7 && u * u < 19 - 1.68 * v)) l *= 0.085;
				} else if (i % 5 === 3) {
					const u = x - 23, v = y - 11;
					if ((Math.abs(u) < 0.83 && y < 19) || (u * u + v * v < 24 && (u + 2 * v) % 4 !== 0)) l *= 0.11;
				} else if (i % 5 === 4) {
					if (Math.abs(dx) < 0.83 && y > 16) l *= 0.18;
					if (y > 13 && y < 18 && Math.abs(dx) < 3.4 - 0.46 * (y - 14)) l = 0.95;
				}
				data[((row + y) * size + col + x) * 4 + 3] = byte(l);
			}
		}
	}
	return repeatTexture(data, size);
}

// 256² 1枚で木の年輪・石の骨材・葉脈・凹みを共用する。縮小時はミップで均す。
// 木は板長に沿って緩く曲げた木目と節、葉は主脈からの分岐と左右の陰影を焼く。
function surfaceAtlas() {
	const size = 256, tau = 2 * Math.PI;
	const data = new Uint8Array(size * size * 4);
	let seed = 71;
	const random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
	const byte = n => Math.max(0, Math.min(255, Math.round(n * 255)));
	const pores = Float32Array.from({ length: 128 * 128 }, random);
	for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
		const u = i / size, v = j / size, k = (i + j * size) * 4;
		const knot = Math.exp(-((u - 0.372) ** 2 * 192 + (v - 0.62) ** 2 * 62));
		const grain = v * 22 + Math.sin(tau * (u + v * 3)) * 0.16 + 1.8 * knot;
		const fibres = Math.sin(tau * grain) * 0.15 + Math.sin(tau * grain * 4) * 0.07;
		const grit = pores[(j >> 1) * 128 + (i >> 1)];
		const dist = Math.abs(u - 0.5);
		const veins = v * 11 - dist * 3.6 + dist * dist * 2;
		const ridge = Math.max(0, 1 - Math.abs(veins - Math.round(veins)) * 13);
		const vein = 0.48 + (u > 0.5 ? -0.098 : 0.072) + 0.29 * ridge * (1 - dist) + 0.22 * random() - dist * 0.52;
		data[k] = byte(0.46 + fibres + random() * 0.15 - knot * 0.24);
		data[k + 1] = byte(0.28 * grit + 0.59 * random() + 0.14 * Math.sin(tau * (u + v * 2)) + 0.07);
		data[k + 2] = byte(dist < 0.017 * (1 - v) + 0.005 ? 0.98 : vein);
		data[k + 3] = byte(grit < 0.034 ? 0.08 : 0.61 + 0.24 * random());
	}
	return repeatTexture(data, size);
}

function repeatTexture(data, size) {
	const map = new THREE.DataTexture(data, size, size);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.magFilter = THREE.LinearFilter;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

export function facadeMaterial(u, orbital = false) {
	const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
	const atlas = orbital ? null : facadeAtlas();
	const surface = orbital ? null : surfaceAtlas();
	if (atlas) mat.addEventListener('dispose', () => { atlas.dispose(); surface.dispose(); });
	mat.colorNode = Fn(() => {
		// 細い桟や灯具の端は葉と同様、被覆されたサンプルの内側で補間する。
		const info = varying(attribute('aDetail', 'vec4')).setInterpolation('perspective', 'centroid');
		const tint = clamp(varying(attribute('aTint', 'vec3')).setInterpolation('perspective', 'centroid'), 0, 2.85);
		const kind = info.z;
		// 透視補間でわずかにずれたビル番号が同じ部屋の中で違う乱数にならないよう丸める。
		const seed = scalar(floor(info.w.add(0.5)));
		const isGlass = step(0.1, kind);
		const office = step(1.2, kind);
		const P = positionWorld, N = normalWorld;
		const V = normalize(cameraPosition.sub(P));
		const reflection = reflect(V.negate(), N);
		const sun = clamp(dot(N, u.sun), 0, 1);
		const upper = smoothstep(-85, 40, P.y);
		const overhang = mix(0.45, 1, upper);
		const shadow = orbital ? float(1) : float(1).sub(u.shade.mul(0.66).mul(float(1).sub(smoothstep(95, 335, abs(P.x.sub(u.shipX))))));
		const lightField = orbital ? {sun:float(1),sky:float(1)} : streetLighting(P,N,u);
		const direct = sun.mul(float(1).sub(u.cloud)).mul(shadow).mul(lightField.sun);
		const twilight = mix(vec3(1.3, 0.61, 0.31), vec3(1.14, 1.08, 1), smoothstep(0, 0.35, u.sun.y));
		const ambient = mix(vec3(0.156, 0.177, 0.217), vec3(0.64, 0.74, 0.91), u.day);
		// 斜光を受ける側壁。西側の高層階から順に、窓枠と外壁に日が差す。
		const heightMask = smoothstep(0.006, 0.24, P.y.div(max(32, P.z.negate())));
		const sunsetLight = u.sunset.mul(heightMask).mul(shadow).mul(lightField.sun);
		const rake = smoothstep(0.15,0.84,N.x).mul(sunsetLight);
		const light = ambient.mul(N.y.mul(0.32).add(0.83)).mul(lightField.sky).mul(float(1).sub(u.sunset.mul(0.22)))
			.add(twilight.mul(direct).mul(u.day)).add(u.flash).add(vec3(2.73,0.923,0.195).mul(rake));
		const base = tint.mul(light).mul(overhang);

		// 窓ごと、列ごと、階ごとで別に乱数を取る。遠景では桟の高周波を平均化。
		const window = (cell, halfWidth) => {
			const f = max(fwidth(cell), 0.001);
			const dist = abs(fract(cell).sub(0.5));
			return mix(clamp(halfWidth.sub(dist).div(f).add(0.5), 0, 1), halfWidth.mul(2), smoothstep(0.35, 0.95, f));
		};
		const patina = scalar(hash(seed.add(17)));
		// 隣り合う面で途切れないよう、階高と開口の型は共通の外装色から取る。
		// 鉄道や車両の小窓には建築用の倍率を掛けない。
		const building = step(0.7, kind);
		const profile = scalar(hash(floor(dot(tint, vec3(239, 61, 173)).add(0.317))));
		const ribbon = smoothstep(0.61, 0.76, profile).mul(building);
		const pier = float(1).sub(smoothstep(0.13, 0.32, profile)).mul(building);
		const bay = mix(mix(1.17, 1.59, patina).mul(0.84), mix(1.12, 2.51, profile), building);
		const col = scalar(info.x.div(bay));
		const row = scalar(info.y.div(mix(1.82, 2.14, office).mul(mix(0.73, 1, building)).mul(pier.mul(0.42).add(1))));
		const floorId = scalar(seed.mul(2017).add(floor(row).mul(263)));
		const id = scalar(floorId.add(floor(col)));
		const fx = max(fwidth(col), 0.001), fy = max(fwidth(row), 0.001);
		const footprint = max(fx, fy);
		const near = scalar(float(1).sub(smoothstep(0.099, 0.355, footprint)));
		const distant = smoothstep(0.65, 1.75, footprint);
		const x = fract(col), y = fract(row);
		// ひと続きの部屋やオフィスは2〜4枚のガラスを共用する。階ごとに退勤時刻が異なる。
		const suiteId = scalar(floorId.add(floor(col.div(floor(patina.mul(3)).add(1))).mul(733)).add(107));
		const occupancy = scalar(hash(suiteId));
		const panoramic = smoothstep(0.73, 0.85, occupancy);
		const width = mix(mix(mix(0.219, 0.31, office), 0.408, panoramic), 0.479, ribbon);
		const height = mix(mix(mix(0.152, 0.25, hash(floorId.add(492))), mix(0.148, 0.265, patina), panoramic), 0.354, pier);
		const pane = window(col, width).mul(window(row, height)).mul(isGlass);

		// 外壁パネルの目地と雨筋。面材、柱、階ごとに少しずつ褪色の向きを変える。
		const column = hash(seed.mul(413).add(floor(col)));
		const floorTone = hash(floorId.add(1561));
		const fabric = hash(id.add(3471));
		const joint = (v, pixel) => clamp(float(0.013).sub(abs(fract(v.add(0.5)).sub(0.5))).div(pixel).add(0.5), 0, 1);
		const recess = joint(x, fx).add(joint(y, fy)).mul(near).mul(0.34);
		const streak = column.mul(0.18).add(floorTone.mul(0.07)).add(fabric.mul(0.09)).add(0.82);
		const finish = mix(vec3(0.68, 0.91, 1.17), vec3(1.46, 1.06, 0.73), patina);
		// 庇の下、縦の構造材、階の境目と縁に落ちる影。全面が発光しないように塔の面ごとに受光量を変える。
		const shadowBand = smoothstep(0.74, 1, y).mul(0.39).add(float(1).sub(smoothstep(0, 0.11, y)).mul(0.19));
		const rib = smoothstep(0.27, 0.47, abs(fract(col.mul(mix(0.25, 1, pier))).sub(0.5))).mul(pier.mul(0.33).add(0.21));
		const face = N.x.mul(-0.21).add(N.z.mul(0.11)).add(0.89);
		const ash = base.mul(finish).mul(streak.sub(recess)).mul(face);
		const floorShade = float(1).sub(shadowBand.add(rib).mul(isGlass).mul(float(1).sub(distant)));
		let body = ash.mul(floorShade);
		let emissionScale = float(1);
		if (atlas) {
			const plane = mix(info.xy,P.xz,smoothstep(0.38,0.92,abs(N.y)));
			const grit = texture(atlas, plane.mul(vec2(0.059, 0.041)).add(vec2(patina, hash(seed.add(731)))));
			const bronze = mix(vec3(0.82, 0.85, 0.89), vec3(1.26, 1.01, 0.77), smoothstep(0.28, 0.79, grit.r));
			// 昼の拡散光では表面の微細な凹凸を埋める。縦目地や庇の下の陰はそのまま残す。
			const stains = mix(smoothstep(0.16, 0.77, grit.g).mul(0.73).add(grit.b.mul(0.72)).add(0.23), 1, u.day.mul(0.47));
			const worn = smoothstep(0.52, 0.89, grit.b).mul(grit.g).mul(0.061).mul(lightField.sky);
			const skyBounce = mix(vec3(0.062, 0.089, 0.12), u.horizon, u.day);
			// 屋根のパネル目地はワールド座標で連続させる。
			const seam = plane.mul(vec2(0.573,0.859));
			const gap = joint(seam.x,max(0.002,fwidth(seam.x))).add(joint(seam.y,max(0.002,fwidth(seam.y))));
			const close = float(1).sub(smoothstep(19,76,length(cameraPosition.sub(P))));
			// 低い太陽と街の色を反射する天窓。金属の継ぎ目ごとに研磨方向が異なる。
			const top = smoothstep(0.38,0.58,N.y);
			const cells = plane.mul(vec2(0.41,0.23));
			const panelId = hash(dot(floor(cells),vec2(47,4357)).add(70811));
			const seamLight = joint(cells.x,max(0.001,fwidth(cells.x))).add(joint(cells.y,max(0.001,fwidth(cells.y))));
			const slope = float(1).sub(smoothstep(0.76,0.98,N.y));
			const silver = mix(vec3(0.026,0.064,0.097),vec3(0.176,0.27,0.36),u.day)
				.mul(panelId.mul(0.63).add(0.75)).mul(float(1).sub(clamp(seamLight.mul(0.61),0,0.94)));
			const reflectedSky = silver.mul(slope.mul(0.93).add(0.23)).mul(top).mul(lightField.sky)
				.mul(grit.b.mul(0.42).add(0.78)).mul(float(1).sub(smoothstep(220,410,length(cameraPosition.sub(P)))));
			const brushed = mix(1,grit.g.mul(0.24).add(0.88).sub(gap.mul(0.24)),close);
			const edge = vec3(0.074,0.096,0.16).mul(pow(float(1).sub(clamp(dot(N,V),0,1)),3)).mul(grit.b);
			body = body.mul(bronze).mul(stains).mul(brushed).add(skyBounce.mul(worn).mul(overhang))
				.add(edge.mul(overhang).mul(lightField.sky)).add(reflectedSky);
			// 板と石の粒の実寸を保つ。表面のざらつきは近くでだけ陰と反射に効かせる。
			const leaf = float(1).sub(step(-4095, seed));
			const timber = smoothstep(0.013, 0.162, tint.r.sub(tint.b)).mul(float(1).sub(isGlass));
			const stone = float(1).sub(timber);
			const sampleUV = mix(plane.mul(vec2(0.84, 1.37)), plane.mul(vec2(0.31, 0.73)), timber);
			const coat = texture(surface, mix(sampleUV, info.xy, leaf));
			const grain = mix(coat.g, coat.r, timber).sub(0.5);
			const tooth = coat.a.sub(0.73).mul(stone);
			const depthTint = mix(vec3(0.86, 0.905, 1.04), vec3(1.11, 1.034, 0.88), grit.r);
			const rough = grain.mul(0.81).add(tooth.mul(0.71)).mul(close);
			const edgeTone = smoothstep(0.065, 0.43, min(info.x, info.y)).mul(0.16).add(0.84);
			const soft = body.mul(depthTint).mul(rough.add(mix(1, edgeTone, close)));
			const reflectionBand = smoothstep(0.28, 0.63, reflection.y.add(grain.mul(0.14)));
			const metal = stone.mul(close).mul(lightField.sky).mul(float(1).sub(isGlass));
			const spec = vec3(0.103, 0.118, 0.134).mul(reflectionBand).mul(metal).mul(coat.a);
			body = soft.add(spec);
			// 透過する逆光は葉先に寄せる。空に面した葉ほど青く、葉裏は黄緑にする。
			const green = smoothstep(0.004, 0.035, tint.g.sub(max(tint.r, tint.b))).mul(float(1).sub(isGlass));
			const foliage = max(leaf, green);
			const through = max(0, dot(N, u.sun).negate()).mul(u.day).mul(lightField.sun);
			const vein = mix(grit.b, coat.b, leaf);
			const leafTint = mix(vec3(0.49, 0.72, 0.86), vec3(1.11, 0.99, 0.69), vein);
			const backlight = vec3(1.12, 0.84, 0.24).mul(through).mul(0.78);
			const leaves = tint.mul(light.mul(0.94).add(backlight).add(vec3(0.26, 0.29, 0.186)))
				.mul(leafTint).mul(vein.mul(0.86).add(0.69));
			body = mix(body, leaves, foliage);
			emissionScale = mix(rough.mul(0.58).add(1), 0.11, foliage);
		}

		// 見込む角度に応じて片側の窓枠を奥にずらす。格子やブラインドは縮小時に消す。
		const lateral = N.x.mul(V.z).sub(N.z.mul(V.x));
		const offset = lateral.mul(0.064);
		const inside = x.add(offset).sub(0.5);
		const jamb = smoothstep(-0.065, 0.021, width.sub(abs(inside)));
		const sill = smoothstep(-0.038, 0.054, height.sub(abs(y.sub(V.y.mul(0.055)).sub(0.5))));
		const mullion = clamp(float(0.016).sub(abs(x.sub(0.5))).div(fx).add(0.5), 0, 1);
		const transom = clamp(float(0.011).sub(abs(y.sub(0.68))).div(fy).add(0.5), 0, 1).mul(pier);
		const bars = max(mullion.mul(float(1).sub(pier)), transom);
		const frame = mix(1, jamb.mul(sill).mul(float(1).sub(bars.mul(0.85))), near);

		const temperature = hash(suiteId.add(928)).mul(0.87).add(hash(id.add(34)).mul(0.13));
		const glow = mix(mix(vec3(1.58, 0.56, 0.154), vec3(1.46, 1.23, 0.835), smoothstep(0.27, 0.78, temperature)),
			vec3(0.57, 1.009, 1.42), smoothstep(0.72, 0.908, temperature.add(office.mul(0.061))));
		const curtain = smoothstep(0.02, 0.18, abs(inside).sub(fabric.mul(0.27)));
		const rolled = smoothstep(0, 0.056, y.sub(fabric.mul(0.46).add(0.29)));
		const slats = float(1).sub(smoothstep(0.012, 0.054, fy)).mul(fract(y.mul(13))).mul(0.35);
		const shade = mix(curtain.mul(0.57), rolled.mul(slats.add(0.34)), step(0.56, temperature));
		let diffuse = mix(0.81, float(1).sub(shade).mul(y.mul(0.51).add(0.79)), near);
		let spill = vec3(0);
		if (atlas) {
			const cell = vec2(floor(hash(id.add(625)).mul(8)), floor(hash(suiteId.add(185)).mul(8)));
			// 窓を原点にした室内の箱と視線の最初の交点を求める。横を通ると奥壁から
			// 袖壁へ、見下ろすと床へ切り替わる。室内の参照は従来と同じ1回。
			const origin = clamp(vec2(x, y).sub(0.5).div(vec2(width, height)), -0.999, 0.999);
			const ray = vec2(lateral, V.y.negate()).mul(vec2(1.24, 1.58)).div(max(0.065, dot(N, V)));
			const edge = vec2(1).sub(sign(ray).mul(origin)).div(max(abs(ray), vec2(0.0001)));
			const depth = min(1, min(edge.x, edge.y));
			const hit = origin.add(ray.mul(depth));
			const wall = smoothstep(0.94, 1, depth);
			const behind = hit.mul(0.425).add(0.5);
			const ratio = vec2(col, row).mul(vec2(0.166, 0.199));
			const fixtures = texture(atlas, cell.add(behind).mul(0.125)).grad(dFdx(ratio), dFdy(ratio));
			const plane = mix(0.43, mix(0.22, 0.91, step(0, ray.y)), step(edge.y, edge.x));
			const indirect = plane.mul(depth.mul(0.59).add(0.41));
			const interior = mix(indirect, mix(0.235, 1.77, fixtures.a), wall);
			diffuse = diffuse.mul(mix(0.9, interior, near));
			// 明るい窓のすぐ下には室内の反射が残る。
			const wash = smoothstep(0.02, 0.36, y).mul(float(1).sub(smoothstep(0.36, 0.72, y)));
			spill = glow.mul(wash).mul(isGlass).mul(u.lights).mul(0.056);
		}
		const occupied = smoothstep(0.41, 0.68, occupancy.mul(0.64).add(hash(id).mul(0.36)));
		const floorLight = smoothstep(0.105, mix(0.35, 0.55, office), floorTone);
		const roomLight = mix(0.06, 1.18, hash(suiteId.add(86)));
		const brightSuite = smoothstep(0.857,0.996,hash(suiteId.add(2617)));
		const brightness = roomLight.mul(fabric.mul(0.81).add(0.36)).mul(occupied).mul(floorLight)
			.mul(brightSuite.mul(1.33).add(1)).mul(mix(0.86,1.35,patina));
		const litWindow = glow.mul(mix(brightness.mul(diffuse), 0.078, distant));
		body = body.add(spill.mul(brightness));

		const mirror = mix(u.horizon, u.zenith, smoothstep(-0.25, 0.48, reflection.y));
		const glint = pow(max(dot(reflection, u.sun), 0), 180).mul(direct).mul(u.day).mul(3);
		const grazing = float(1).sub(clamp(dot(N, V), 0, 1));
		const sheen = grazing.mul(grazing).mul(0.45).add(column.mul(0.22)).add(0.27);
		const tintGlass = mix(vec3(0.68, 0.84, 1), vec3(1.09, 0.84, 0.66), patina);
		const bounce = smoothstep(0.34,0.92,N.z).mul(column).mul(fabric).mul(sunsetLight).mul(0.31);
		const envBand = smoothstep(-0.12,0.69,reflection.y);
		const litSky = mix(0.44,1.27,envBand).mul(lightField.sky);
		const sunReflection = pow(max(0,dot(reflection,u.sun)),286).mul(lightField.sun).mul(float(1).sub(u.cloud));
		const glass = mirror.mul(litSky).mul(sheen).mul(tintGlass).mul(overhang).mul(float(1).sub(u.sunset.mul(0.58)))
			.add(twilight.mul(glint.add(sunReflection.mul(u.day).mul(6.9)))).add(vec3(1.42,0.56,0.191).mul(rake.mul(0.82).add(bounce)));
		const zone = floor(P.x.div(77)).add(floor(P.z.div(110)).mul(11)).add(400);
		const wave = smoothstep(-0.12, 0.09, u.switchOn.sub(hash(abs(zone))));
		const lamps = mix(u.lights, wave.mul(0.82), u.switchAmount);
		const led = float(1).sub(step(-0.5, kind));
		const strength = mix(1.26, lamps.mul(0.68), step(-1.5, kind));
		const emit = mix(mix(lamps.mul(0.72), 3.56, step(-3.5, kind)), strength, step(-2.5, kind));
		const behindGlass = float(1).sub(step(-3.5,kind));
		const suite = mix(vec3(0.89,0.91,0.95),vec3(1.11,0.842,0.58),smoothstep(0.5,0.87,tint.r));
		const blind = float(1).sub(smoothstep(0.039,0.07,fy)).mul(fract(info.y.mul(9.2))).mul(0.23);
		const fade = mix(0.48,0.99,smoothstep(0.013,0.84,info.y)).sub(blind);
		const emission = tint.mul(emit).mul(led).mul(emissionScale).mul(mix(vec3(1),suite.mul(fade),behindGlass));
		const room = glass.add(body.mul(0.21)).add(litWindow.mul(lamps.mul(1.62).add(u.day.mul(0.119))));
		// 不規則な機械階、建物の稜線を拾う袖壁。遠くでも窓一枚ごとの明滅だけが残らないようにする。
		const tier = fract(row.add(floor(patina.mul(5))).div(floor(patina.mul(14)).add(7)));
		const band = float(1).sub(smoothstep(0.048,0.062,tier)).mul(smoothstep(4.2,11,info.y));
		const trim = smoothstep(0.83,0.951,patina).mul(isGlass).mul(float(1).sub(distant));
		const inlay = float(1).sub(smoothstep(0.045,0.174,abs(fract(col.mul(0.182)).sub(0.17))));
		const neon = mix(vec3(0.12,0.546,0.91),vec3(1,0.455,0.14),profile);
		const spine = neon.mul(inlay).mul(trim).mul(0.48).mul(lamps).mul(float(1).sub(smoothstep(0.54,0.96,fy)));
		const facade = mix(body, mix(body.mul(0.37), room, frame), pane.mul(float(1).sub(band.mul(0.92))))
			.add(emission).add(spine).add(neon.mul(0.116).mul(lamps).mul(band).mul(trim));
		if (orbital) {
			// 輸送船の機腹に重なる細い外板と、係留区画の整備灯。
			const seams = smoothstep(0.435, 0.498, abs(fract(info.x.mul(0.165)).sub(0.5)));
			const panel = hash(floor(info.x.mul(0.15)).add(floor(info.y.mul(0.32)).mul(760)));
			const row = smoothstep(0.35, 0.5, abs(fract(info.y.mul(0.54)).sub(0.5)));
			const lit = smoothstep(0.87, 1, panel).mul(row).mul(seams);
			const steel = facade.mul(panel.mul(0.55).add(0.67)).mul(float(1).sub(seams.mul(0.45)));
			return mix(steel.add(vec3(1.74, 0.92, 0.36).mul(lit)), u.horizon, float(0.16).add(u.cloud.mul(0.5)));
		}
		const vapor = cityVapor(u);
		const range=length(cameraPosition.sub(P));
		const falloff = float(1).sub(u.orbit).mul(smoothstep(19,115,range));
		const rim = mix(vec3(0.033,0.065,0.095),vec3(0.21,0.128,0.077),patina)
			.mul(pow(grazing,2)).mul(floorShade).mul(isGlass).mul(0.45);
		const spillFloor = glow.mul(lamps).mul(brightness).mul(smoothstep(0.05,0.475,y)).mul(float(1).sub(smoothstep(0.466,0.913,y)));
		const bounceLight = rim.add(spillFloor.mul(isGlass).mul(0.106)).mul(falloff);
		// 深い街路では店舗や乗降場から上向きに光が返る。
		const arcade = float(1).sub(smoothstep(-70,-43,P.y));
		// 市場で4本ごとに並ぶ青い街灯。雲が流れても反射の位置と色は動かさない。
		const gap = abs(fract(P.x.sub(42.75).div(46).add(0.5)).sub(0.5));
		const throwLight = mix(vec3(0.17,0.61,0.92),vec3(1,0.415,0.106),smoothstep(0.016,0.284,gap));
		const spray = pow(max(0,sin(P.x.mul(0.49).add(P.z.mul(0.72)).add(patina.mul(2.1)))),2.2);
		const shopLight = throwLight.mul(arcade).mul(u.lights).mul(tint.add(0.038)).mul(spray.mul(0.7).add(0.18));
		return aerialPerspective(u, facade.add(bounceLight).add(shopLight), V, range, lightField.sky, vapor);
	})();
	return mat;
}
