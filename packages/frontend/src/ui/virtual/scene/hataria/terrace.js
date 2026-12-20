/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 床と池以外の常設物。高欄や枝を形ごとにまとめ、葉の揺れと滝は頂点側で動かす。
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, normalize, output, varying, vec4, normalWorld, normalView, float, fract, hash, instanceIndex, length, mix, positionLocal, positionWorld, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { between, createRng } from '../../logic/rng.js';
import { fixtures } from './bank.js';
import { furnishings } from './residence.js';
import { createCrags, gardenMaps } from './stone.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);
const tau = Math.PI * 2;
const plaster = 0xa99c8c;
const rail = 0x594840;
const slate = 0x47474a;
const wood = 0x88634a;
const warm = 0xffbe75;

// 同じ形状で材質が違う箱は、特徴を一度だけインスタンスに書き込む。
const timber = new Set([wood,0x66513a,0x715943,0x664e3b,0x855f3d,0x543627,0x715440,0x795334,
	0x76573c,0x564a3a,0x75573d,0x865f44,0x816547,0xab9071,0x7b6047,0x765938,0x625244]);
const hardware = new Set([rail,0x514d45,0xb58955,0x393535,0x383637,0x47494a,0x463a2d,0x41382d,
	0x55483d,0x393933,0x796956,0x4e3822]);
function finishes(geometry, list, read, tints) {
	const data = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4);
	list.forEach((index, i) => {
		const e = read(index).elements, tint = tints[index];
		const vertical = Math.hypot(e[4],e[5],e[6]) > Math.max(Math.hypot(e[0],e[2]),Math.hypot(e[8],e[10]));
		data.setXYZW(i, timber.has(tint) ? 1 : 0, hardware.has(tint) ? 1 : 0, vertical ? 1 : 0,
			0.5 + 0.5 * Math.sin(17.217*e[12] + 6.31*e[13] - 3.514*e[14]));
	});
	geometry.setAttribute('aFinish', data);
}

// 磨かれた縁は空の青と窓の琥珀色を別々に映す。視点の移動に応じて反射位置が移る。
function reflection(day) {
	const eye = normalize(cameraPosition.sub(positionWorld));
	const dot = normalWorld.dot(eye);
	const r = normalWorld.mul(dot.mul(2)).sub(eye);
	const slope = r.x.mul(4.8).add(r.z.mul(3.41)).add(positionWorld.y.mul(0.22));
	const line = abs(fract(slope).sub(0.5));
	const warm = float(1).sub(smoothstep(0.009, 0.159, line)).mul(float(1).sub(smoothstep(0.08,0.49,abs(r.y))));
	const horizon = float(1).sub(smoothstep(0.031, 0.38, abs(r.y.sub(0.091))));
	const cool = vec3(0.253,0.379,0.499).mul(horizon).mul(day.mul(0.78).add(0.22));
	return cool.add(vec3(0.613,0.316,0.146).mul(warm)).mul(float(1).sub(abs(dot).mul(0.69)));
}
function finishMaterial(maps, day, bronze = false) {
	const mat = new THREE.MeshStandardNodeMaterial();
	const kind = bronze ? vec3(0,1,1) : attribute('aFinish', 'vec4');
	mat.userData.byPart = !bronze;
	const stain = bronze ? float(0.51) : kind.w;
	const p = positionWorld;
	const a = p.x.add(p.z);
	const coords = mix(vec2(p.y.add(a.mul(0.093)), a), vec2(a,p.y), kind.z);
	// 石材は粒が横に伸びすぎないようにする。木と金物だけ長手方向に磨き筋を通す。
	const grain = kind.x.max(kind.y);
	const patina = texture(maps.grain, coords.mul(vec2(grain.mul(0.406).add(0.49), float(0.52).sub(grain.mul(0.32)))).add(stain));
	const weathered = patina.a;
	const raw = patina.b.mul(0.75).add(0.682);
	const varnish = patina.g.mul(0.826).add(0.548);
	const fleck = mix(raw, varnish, kind.x).mul(stain.mul(0.208).add(0.919));
	const st = varying(uv()).setInterpolation('perspective', 'centroid').clamp(0, 1);
	const margin = abs(st.y.sub(0.5)).max(abs(st.x.sub(0.5)));
	const joint = smoothstep(0.455, 0.5, margin);
	const bevel = smoothstep(0.486, 0.5, margin);
	const edge = joint.mul(kind.y.mul(0.34).sub(0.236)).add(bevel.mul(0.26)).add(1);
	const sap = mix(vec3(0.943, 0.969, 1.008), vec3(1.096, 1.025, 0.913), weathered);
	const glaze = mix(sap, vec3(1.188, 1.023, 0.836).mul(patina.b.mul(0.248).add(0.871)), kind.x);
	mat.colorNode = glaze.mul(fleck).mul(edge);
	mat.roughnessNode = clamp(float(0.578).add(weathered.mul(0.242)).sub(kind.y.mul(0.423)).sub(kind.x.mul(0.176)).add(patina.r.mul(0.174)).sub(bevel.mul(0.062)), 0.24, 0.95);
	mat.metalnessNode = kind.y.mul(weathered.mul(0.314).add(0.48));
	mat.emissiveNode = reflection(day).mul(kind.y.mul(0.73).add(kind.x.mul(0.057))).mul(joint.add(0.28)).mul(weathered.mul(0.409).add(0.782));
	return mat;
}

function bladeMaterial(maps, day) {
	const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
	const seed = hash(instanceIndex.add(1931));
	// 横向きの細い葉がMSAAの端のサンプルだけを覆うと、画素中心は三角形の外になる。
	// 葉の内側でUVと濃淡を補間し、非MSAA時も葉先の実際の値域を守る。
	const sample = varying(vec3(uv(), attribute('color', 'vec3').r)).setInterpolation('perspective', 'centroid');
	const st = clamp(sample.xy, 0, 1);
	const tone = clamp(sample.z, 0.245, 1.36);
	// 一本ずつ主脈の曲がりと支脈の間隔を少し変える。付け根と先端は動かさない。
	const skew = seed.sub(0.5).mul(st.y).mul(float(1).sub(st.y));
	const veins = texture(maps.leaf, clamp(st.add(vec2(skew.mul(0.295), skew.mul(0.59))), 0.005, 0.995));
	const p = positionWorld;
	const pool = sin(p.x.mul(2.3).add(p.z.mul(1.71)).add(p.y.mul(3.82))).mul(0.5).add(0.5);
	const broad = seed.mul(seed).mul(0.68).add(veins.a.mul(0.51)).min(1);
	const age = mix(vec3(0.691,0.948,1.147), vec3(1.49,1.227,0.584), broad);
	const tips = st.y.mul(0.439).add(0.671);
	const indirect = pool.mul(0.487).add(0.734);
	// 先端と縁にかけて黄緑に抜け、中央の稜の両側で反射が分かれる。
	const edge = smoothstep(0.21,0.49,abs(st.x.sub(0.5)));
	const weathered = smoothstep(0.47, 0.89, veins.a).mul(edge.mul(0.69).add(0.31));
	const tissue = mix(vec3(0.89, 0.98, 0.946), vec3(1.24, 1.12, 0.574), edge.mul(veins.b).add(st.y.mul(0.31)));
	const pigment = mix(tissue, vec3(1.47, 0.81, 0.486), weathered.mul(broad));
	mat.colorNode = age.mul(veins.r).mul(tips).mul(indirect).mul(tone).mul(pigment);
	mat.roughnessNode = clamp(veins.g.mul(0.56).add(0.416).add(weathered.mul(0.113)).sub(seed.mul(0.073)), 0.48, 0.96);
	// 斜め後ろから見える薄い葉と葉先にだけ透過光を乗せる。
	const side = float(1).sub(abs(normalView.z));
	const light = side.mul(0.48).add(edge.mul(0.15)).add(0.148).mul(veins.b).mul(pool.mul(0.79).add(0.21)).mul(tips);
	const back = mix(vec3(0.092,0.061,0.012), vec3(0.167,0.199,0.043), day);
	mat.emissiveNode = back.mul(light).mul(seed.add(0.611)).add(vec3(0.001,0.0028,0.0015));
	// 照明直下でも反射が極端に強くならないよう、水面や被写界深度の処理より先に抑える。
	mat.outputNode = vec4(clamp(output.rgb, 0, 1.8), output.a);
	return mat;
}

// 同種の部材を1回で送る。個別の色と姿勢は生成時に焼き込む。
function batch(group, geometry, material, transform) {
	// 葉・茎は合わせて十万本を超える。Matrix4 と配列を一本ずつ複製せず、
	// 256 本ずつの連続領域に記録して、並べ替えるのは通し番号だけにする。
	const items = [], blocks = [], tints = [];
	const pose = new THREE.Object3D(), matrix = new THREE.Matrix4();
	const read = i => matrix.fromArray(blocks[i >>> 8], (i & 255) * 16);
	const clear = () => { items.length = blocks.length = tints.length = 0; };
	function put(x, y, z, w, h, d, tint, rx = 0, ry = 0, rz = 0) {
		pose.position.set(x, y, z);
		pose.scale.set(w, h, d);
		if (rx?.isQuaternion) pose.quaternion.copy(rx);
		else pose.rotation.set(rx, ry, rz, 'YXZ');
		pose.updateMatrix();
		if (transform) pose.matrix.premultiply(transform);
		const i = tints.length;
		if ((i & 255) === 0) blocks.push(new Float32Array(256 * 16));
		pose.matrix.toArray(blocks[i >>> 8], (i & 255) * 16);
		tints.push(tint);
		items.push(i);
	}
	put.finish = (shuffle) => {
		if (!items.length) return null;
		if (shuffle) {
			for (let i = items.length - 1; i > 0; i--) {
				const j = Math.floor(shuffle() * (i + 1));
				const entry = items[i];
				items[i] = items[j];
				items[j] = entry;
			}
		}
		// 散歩のカメラは常に街路側を向く。シャッフル後に、背後にしか映らない細かな部材を一度だけ省く。
		if (group.userData.sideView && items.length>160) {
			let live=0;
			for (const item of items) {
				const entry = read(item);
				const e = entry.elements;
				const radius = 0.24 + 1.5 * entry.getMaxScaleOnAxis();
				if (e[14]-radius < -2.1) items[live++]=item;
			}
			items.length=Math.max(1,live);
		}
		const palette = new Map();
		const build = list => {
			// 分割した葉の束は同じ形でも、それぞれ別の付け根を持つ。
			// 内外に分けたメッシュ同士で、葉の根元や素材のインスタンス属性を上書きしない。
			const separate = (shuffle && geometry.hasAttribute('aStem')) || (material.userData.byPart && geometry.hasAttribute('aFinish'));
			const shape = separate ? geometry.clone() : geometry;
			if (material.userData.byPart) finishes(shape, list, read, tints);
			const mesh = new THREE.InstancedMesh(shape, material, list.length);
			const stems = shuffle ? new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3) : null;
			if (stems) shape.setAttribute('aStem', stems);
			for (let i = 0; i < list.length; i++) {
				const index = list[i], tint = tints[index];
				const entry = read(index);
				const e = entry.elements;
				if (stems) stems.setXYZ(i, e[12], e[13], e[14]);
				let color = palette.get(tint);
				if (!color) {
					color = new THREE.Color().set(tint);
					palette.set(tint, color);
				}
				mesh.setMatrixAt(i, entry);
				mesh.setColorAt(i, color);
			}
			mesh.receiveShadow = true;
			group.add(mesh);
			return mesh;
		};
		// モバイルの側面では、画角の端にわずかに映る葉だけで花壇全体を送らずに済むよう、
		// 大きな束だけを左右と中央に分ける。表裏のカメラで同じ束を使い、並びは変えない。
		if (group.userData.mobile && !group.userData.sideView && items.length > (transform ? 1000 : 4500)) {
			const areas = [[], [], []];
			for (const item of items) {
				const e = read(item).elements;
				const limit = transform ? 5.8 : 0.72 * Math.max(0, 4.9 - e[14]);
				areas[e[12] < -limit ? 1 : e[12] > limit ? 2 : 0].push(item);
			}
			const [first, ...others] = areas.filter(a => a.length).map(build);
			if (shuffle) first.wings = others;
			clear();
			return first;
		}
		// 葉と細枝は座った時の画角から明らかに外れる部分を一度だけ分離。
		// 木陰を焼くコマと周遊時には外側も描く。全インスタンスの毎フレームの再選別は不要。
		if (!group.userData.sideView && items.length > 1000 && (shuffle || geometry.isCylinderGeometry || geometry.isPlaneGeometry)) {
			const inner = [], outer = [];
			for (const item of items) {
				const e = read(item).elements, distance = Math.max(0,5.1-e[14]);
				const slack = 0.22 + 1.36 * matrix.getMaxScaleOnAxis();
				const out = Math.abs(e[12]) > 0.935*distance+slack || e[13] > 1.6+0.66*distance+slack;
				(out ? outer : inner).push(item);
			}
			if (outer.length > 180 && inner.length) {
				const mesh = build(inner);
				const extra = build(outer);
				extra.name = 'HATARIA / perimeter';
				if (shuffle) mesh.perimeter = extra;
				clear();
				return mesh;
			}
		}
		const mesh = build(items);
		clear();
		return mesh;
	};
	return put;
}

// 葦と遠景の葉は根・二組の縁・先端の6頂点。近景の広葉だけ中央に葉脈の折り目を足す。
function blade(reed = false, folded = false, small = false) {
	const geo = new THREE.BufferGeometry();
	const p = [], c = [], tex = [];
	const first = reed ? 0.23 : 0.33;
	const last = reed ? 0.65 : 0.66;
	// 小葉は半分が数ピクセルにしかならない。中央の最も幅広い葉脈を一本残す。
	const points = small ? [[0, 0], [-1, 0.417], [1, 0.532], [0, 1]] : [[0, 0], [-1, first], [1, first], [-1, last], [1, last], [0, 1]];
	if (folded) points.push([0, 0.48]);
	for (const [x, t] of points) {
		const width = reed ? (1 - t) * (0.42 + t * 0.79) : Math.sin(t * Math.PI) * (0.8 - t * 0.42);
		const arc = reed ? t * t * 0.65 : t * t * 0.39 - t * 0.14;
		const fold = width * (Math.abs(x) * 0.17 + x * (t - 0.25) * 0.28);
		p.push(width * x * (small ? 1.29 : 1) + t * t * 0.057, t - (reed ? 0.27 : 0.06) * t ** 3, arc + fold * (reed ? 0.093 : 0.59));
		const tone = (0.32 + t * 0.8) * (x === 0 ? 1.21 : x < 0 ? 1.04 : 0.78);
		c.push(tone, tone, tone * 0.88);
		tex.push(x * 0.5 + 0.5, t);
	}
	geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
	geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
	geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
	geo.setIndex(small ? [0, 2, 1, 1, 2, 3] : folded ? [0, 2, 6, 2, 4, 6, 4, 5, 6, 5, 3, 6, 3, 1, 6, 1, 0, 6] : [0, 2, 1, 1, 2, 3, 3, 2, 4, 3, 4, 5]);
	geo.computeVertexNormals();
	// 低分割でも両縁が丸く光を拾うように法線だけを主脈から外へ曲げる。
	const normal = geo.attributes.normal;
	const n = V();
	points.forEach(([side,t], i) => {
		n.fromBufferAttribute(normal,i);
		n.x += side * (reed ? 0.276 : small ? 0.401 : 0.498);
		n.y += (t - 0.5)*0.22;
		n.normalize();
		normal.setXYZ(i,n.x,n.y,n.z);
	});
	return geo;
}

// 花弁は星形の五輪に重ねる。裏側を含め八面だけで縁の反りと付け根の陰を作る。
function petal() {
	const g = new THREE.BufferGeometry();
	g.setAttribute('position',new THREE.Float32BufferAttribute([
		0,0.83,0, 0,-0.84,0, -1.06,0.24,0.158, 0,-0.29,-1.12, 1.04,0.11,0.157, 0,0.48,1.09,
	],3));
	g.setAttribute('color',new THREE.Float32BufferAttribute([
		1,0.914,0.78, 0.62,0.51,0.379, 1,0.96,0.932, 0.58,0.398,0.178, 1,1,0.907, 1.1,1.08,1.04,
	],3));
	g.setIndex([0,3,2,0,4,3,0,5,4,0,2,5,1,2,3,1,3,4,1,4,5,1,5,2]);
	g.computeVertexNormals();
	return g;
}

function nursery(group, time, day, glow, rng, maps, transform) {
	const R = (a, b) => between(rng, a, b);
	const pick = arr => arr[Math.floor(rng() * arr.length)];
	const woodMaterial = new THREE.MeshStandardMaterial({ map: maps.bark, bumpMap: maps.grain, bumpScale: 0.012, roughness: 0.83 });
	const bark = batch(group, new THREE.CylinderGeometry(0.77, 1, 1, 8, 1, true), woodMaterial, transform);
	const twig = batch(group, new THREE.CylinderGeometry(0.93, 1.18, 1, 3, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.92 }), transform);
	const stem = batch(group, new THREE.PlaneGeometry(2, 1), new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), transform);
	const trunks = { p: [], uv: [], tri: [], rgb: [], seams: [] };
	const buds = batch(group, petal(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.797 }), transform);
	const light = batch(group, new THREE.IcosahedronGeometry(1, 0), glow, transform);
	const leaves = bladeMaterial(maps, day);
	const seed = hash(instanceIndex);
	// positionLocal はインスタンス変換後の座標。葉柄を固定して、葉先だけを風で動かす。
	const base = attribute('aStem','vec3');
	const wave = sin(time.mul(1.34).add(base.x.mul(2.91)).add(base.z.mul(1.64))).mul(0.064)
		.add(sin(time.mul(2.17).add(seed.mul(6.28))).mul(0.048));
	const span = positionLocal.sub(base);
	const sway = wave.mul(length(span));
	const coverage = uniform(new THREE.Vector3(1,1,1));
	leaves.positionNode = base.add(span.mul(coverage)).add(vec3(sway,0,sway.mul(0.37)));
	const leaf = batch(group, blade(false, !transform && group.userData.sideView), leaves, transform);
	const leaflet = transform ? leaf : batch(group, blade(false, false, !group.userData.sideView), leaves, transform);
	const reed = batch(group, blade(true), leaves, transform);
	const q = new THREE.Quaternion(), basis = new THREE.Matrix4();
	const axis = V(), right = V(), facing = V(), front = V(0, 0, 1);
	const pairStems = group.userData.mobile && !group.userData.sideView;
	function limb(a, b, r, tint = 0x63422a) {
		const dir = axis.subVectors(b, a);
		const len = dir.length();
		dir.normalize();
		// 細い茎は幅1画素に満たない。断面の代わりに枝の向きに沿った両面の板でつなぐ。
		const branch = r > 0.024 ? bark : r > 0.0048 ? twig : stem;
		if (branch === stem) {
			right.crossVectors(dir, Math.abs(dir.z) > 0.996 ? up : front).normalize();
			facing.crossVectors(right, dir);
			q.setFromRotationMatrix(basis.makeBasis(right, dir, facing));
		} else q.setFromUnitVectors(up, dir);
		branch((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, len + r * 0.64, r, tint, q);
	}
	const greens = [0x3b623a, 0x74893d, 0x536c31, 0x456c4a, 0x7c9344, 0x456b39, 0x365d40, 0x355c34];
	const lime = [0xb5b85a, 0x9fba62, 0x698338, 0x869d3a, 0x9fb056];
	const shade = [0x244631, 0x284637, 0x345842, 0x2d593a, 0x466335, 0x2d5445];
	// 木陰の低木。茎が上へ伸び、上のほうで重みに沿って外側へしなる。
	function shrub(x, y, z, height) {
		const right = x > 0;
		const angle = rng() * tau;
		const stems = right ? 9 : 6;
		for (let j = 0; j < stems; j++) {
			const a = angle + j * 2.4;
			const h = height * R(0.56, 1.14);
			const width = h * R(0.17, right ? 0.46 : 0.7);
			const dx = Math.sin(a) * width, dz = Math.cos(a) * width;
			const tint = pick(right || rng() < 0.42 ? shade : greens);
			let prev = V(x, y - 0.04, z);
			for (let i = 1; i <= 6; i++) {
				const t = i / 6, bend = t * (0.46 + t * 0.54);
				const at = V(x + dx * bend, y + h * t * (1.21 - 0.23 * t), z + dz * bend);
				// 細い枝を二節ごとにまとめる時も、途中の葉柄は弦の上に付けて浮かせない。
				if (pairStems && i % 2) {
					const u = (i + 1) / 6, v = u * (0.46 + u * 0.54);
					at.set(x + dx * v, y + h * u * (1.21 - 0.23 * u), z + dz * v).lerp(prev, 0.5);
				} else {
					limb(prev, at, 0.0047 - t * 0.0026, 0x43532e);
					prev = at;
				}
				for (const sign of [-1, 1]) {
					const size = R(0.087, 0.147) * (1.28 - t * 0.5);
					const pitch = 1.37 - t * 0.83 + R(-0.14, 0.06);
					leaflet(at.x, at.y, at.z, size * (right ? 0.26 : 0.37), size, size, tint, pitch, a + sign * 1.04 + i * 0.47, sign * 0.29);
				}
			}
		}
	}
	function tuft(x, y, z, h, n = 13, slender = false) {
		const base = rng() > 0.79 ? lime : greens;
		const turn = rng() * tau;
		const near = z > -2.2;
		const limit = near ? 0.138 : 0.22;
		for (let j = 0; j < n; j++) {
			const a = j * 2.4 + turn, l = h * R(0.61, 1.22);
			const off = R(0, Math.min(0.036, h * 0.16));
			const bx = x + Math.sin(a) * off, bz = z + Math.cos(a) * off;
			const width = rng(), tint = pick(base), pitch = rng(), roll = R(-0.34, 0.34);
			if ((slender && j % 5 !== 0) || j % 4 === 1) {
				const length = Math.min(l, near ? 0.265 : 0.62);
				reed(bx, y - 0.018, bz, Math.min(length * 0.104, 0.009 + width * 0.018), length, length, tint,
					pitch * 0.53 - 0.12, a, roll * 0.44);
			} else {
				const length = Math.min(l * 0.88, limit * (0.58 + width * 0.42));
				const shoot = length < 0.105 ? leaflet : leaf;
				shoot(bx, y - 0.012, bz, length * (0.21 + width * 0.16), length, length, tint,
					pitch * 1.24 + 0.12, a, roll);
			}
		}
	}
	function fern(x, y, z, h) {
		for (let n = 0; n < 7; n++) {
			const a = n * 2.399, l = h * R(0.5, 1.1);
			let prev = V(x, y, z);
			const tint = pick(n % 2 ? greens : lime);
			for (let j = 1; j < 10; j++) {
				const t = j / 9, s = l * (0.23 - t * t * 0.18);
				const at = V(x + Math.sin(a) * l * t, y + l * t * (1.65 - t * 1.12), z + Math.cos(a) * l * t);
				if (pairStems && j % 2 && j < 9) {
					const u = (j + 1) / 9;
					at.y = (prev.y + y + l * u * (1.65 - u * 1.12)) * 0.5;
				} else {
					limb(prev, at, 0.0031, 0x677432);
					prev = at;
				}
				if (j > 1) for (const sign of [-1, 1]) leaflet(at.x, at.y, at.z, s * 0.31, s, s, tint, 0.52 + t * 0.83, a + sign * 1.04, sign * 0.25);
			}
		}
	}
	function bloom(x, y, z, h) {
		const at = V(x + R(-0.04, 0.04), y + h, z + R(-0.04, 0.04));
		limb(V(x, y, z), at, 0.0025, 0x688643);
		const color = pick([0xe5dec0, 0xf0b35c, 0xf4ebb9, 0xdda68c, 0xcaa3bd]);
		for (let k = 0; k < 5; k++) {
			const a = tau * k / 5;
			buds(at.x + 0.013 * Math.sin(a), at.y + 0.004, at.z + 0.013 * Math.cos(a), 0.01, 0.006, 0.019, color, -0.4, a);
		}
		buds(at.x, at.y + 0.011, at.z, 0.01, 0.009, 0.01, 0xf1a53b);
	}
	function vine(x, y, z, l) {
		let at = V(x, y, z);
		for (let j = 0; j < l * 9; j++) {
			const b = at.clone().add(V(R(-0.065, 0.065), -0.126, R(-0.031, 0.048)));
			limb(at, b, 0.005, 0x49552c);
			for (let k = 0; k < 5; k++) leaf(b.x, b.y + k * 0.026, b.z, 0.095, R(0.09, 0.185), 0.12, pick(greens), R(1.32, 2.62), k * 2.4, 0.4);
			at = b;
		}
	}
	// 石の稜線を一つずつ辿る。葉柄を交互に付け、末端の葉を小さくする。
	function ivy(path) {
		if (path.length < 2) return;
		const trail = new THREE.CatmullRomCurve3(path);
		const n = Math.max(3, Math.round(trail.getLength() * 13));
		let last = path[0];
		for (let i = 1; i <= n; i++) {
			const p = trail.getPointAt(i / n);
			limb(last, p, 0.0031, 0x536331);
			const side = i % 2 ? 1 : -1;
			const l = R(0.063, 0.129) * (1.2 - i * 0.43 / n);
			const petiole = p.clone().add(V(side * l * 0.31, -0.015, 0.024));
			limb(p, petiole, 0.0021, 0x506330);
			leaf(petiole.x, petiole.y, petiole.z, l * 0.79, l, l, pick(shade), 2.34 + R(-0.22, 0.28), side * 0.63, side * 0.61);
			last = p;
		}
	}

	// 幹の中心線に沿って断面を運び、根元は張り、曲がりと節で縦の溝がねじれる。
	function trunk(spine, scale, seed) {
		const { p, uv: tex, tri, rgb, seams } = trunks;
		const curve = new THREE.CatmullRomCurve3(spine);
		const slices = transform ? 16 : 39, ribs = transform ? 9 : 19;
		const radial = V(0, 0, 1);
		let distance = 0, prev = spine[0];
		for (let i = 0; i <= slices; i++) {
			const t = i / slices;
			const center = curve.getPoint(t), tangent = curve.getTangent(t);
			distance += center.distanceTo(prev);
			radial.projectOnPlane(tangent).normalize();
			const binormal = tangent.clone().cross(radial);
			const root = Math.exp(-t * 13);
			const knot = Math.exp(-((t - 0.518) ** 2) * 530);
			const radius = scale * (0.246 * Math.pow(0.79, t * 8) + 0.088 * root + 0.027 * knot);
			seams.push([p.length / 3, p.length / 3 + ribs]);
			for (let j = 0; j <= ribs; j++) {
				const a = j * tau / ribs + t * 0.67;
				const flute = Math.sin(5 * a + seed + t * 3) * (0.077 + root * 0.22) + Math.sin(9 * a + t * 8) * 0.047;
				const r = radius * (1 + flute + Math.cos(2 * a + seed) * 0.076);
				const v = center.clone().addScaledVector(radial, r * Math.cos(a)).addScaledVector(binormal, r * Math.sin(a));
				if (transform) v.applyMatrix4(transform);
				p.push(v.x, v.y, v.z);
				const sap = 0.5 + Math.sin(3 * a + 2 * t + seed) * 0.31 + Math.sin(7 * a + t * 6) * 0.18;
				const shade = (0.83 + 1.2 * flute + sap * 0.18) * (1 - 0.68 * root);
				rgb.push(shade * (1 - 0.18 * sap), shade * (0.91 + 0.21 * sap), shade * 0.99);
				tex.push(j / ribs + seed * 0.371, distance / 1.42 + seed * 0.247);
				if (i && j) {
					const b = p.length / 3 - 1;
					tri.push(b - ribs - 2, b - ribs - 1, b - 1, b - 1, b - ribs - 1, b);
				}
			}
			prev = center;
		}
	}
	function spray(a, b, length) {
		limb(a, b, length * 0.025);
		const palette = rng() > 0.77 ? lime : greens;
		const base = R(0, 6.2);
		for (let k = 0; k < 13; k++) {
			const p = b.clone().lerp(a, k * 0.069);
			const s = length * R(0.72, 1.35);
			// 小枝の内葉は低木と同じ二面の形を使い、外周と大きな葉にだけ二段目の反りを残す。
			const shoot = k < 2 || s > 0.142 ? leaf : leaflet;
			const exposure = 1-k/13;
			shoot(p.x, p.y, p.z, s * R(0.47, 0.69), s, s, pick(palette),
				R(0.56, 2.14) + exposure*0.14, base + k * 2.4, R(-0.49, 0.49));
		}
	}
	function tree(x, z, scale, sign, baseY = 0.1) {
		const point = (u, v, w) => V(x + u * sign * scale, baseY + v * scale, z + w * scale);
		// 主幹に沿う溝と、曲がりで広がる不揃いな支幹。
		const spine = [[0, -0.07, 0], [-0.16, 0.71, 0], [-0.09, 1.44, 0.11], [0.06, 1.96, 0.02], [0.34, 2.63, 0.18], [0.96, 3.23, 0.39], [1.77, 3.69, 0.34], [2.65, 3.9, 0.23], [3.35, 4.21, 0.38]].map(p => point(...p));
		trunk(spine, scale, x * 3.2);
		const n = scale > 0.7 ? 24 : 9;
		for (let i = 0; i < n; i++) {
			const index = 2 + Math.floor(i / n * 6);
			const a = spine[index].clone().lerp(spine[index + 1], rng());
			const theta = i * 2.4;
			const h = (index < 5 ? R(0.23, 1.49) : R(-0.34, 0.86)) * scale;
			const width = scale * R(0.58, 1.44);
			const b = a.clone().add(V(Math.cos(theta) * width, h, Math.sin(theta) * width));
			const m = a.clone().lerp(b, 0.5).add(V(0.08, -0.135, 0.01).multiplyScalar(scale));
			if (transform || scale < 0.67) {
				limb(a, m, scale * 0.044);
				limb(m, b, scale * 0.029);
			} else {
				// 古木は幹と枝の接合部に襟を作り、折れ曲がりを短い枝でつなぐ。
				const crook = a.clone().lerp(m, 0.37).add(V(0.043 * Math.cos(theta), 0.068, 0.051 * Math.sin(theta)));
				limb(a, crook, scale * 0.072, 0x705238);
				limb(crook, m, scale * 0.052, 0x735237);
				limb(m, b, scale * 0.031, 0x785439);
			}
			for (let j = 0; j < 5; j++) {
				const from = b.clone().lerp(m, j * 0.21);
				const tip = from.clone().add(V(R(-0.54, 0.54), R(-0.22, 0.57), R(-0.51, 0.51)).multiplyScalar(scale));
				limb(from, tip, scale * 0.013);
				for (let k = 0; k < 4; k++) spray(tip, tip.clone().add(V(R(-0.4, 0.4), R(-0.2, 0.23), R(-0.4, 0.4)).multiplyScalar(scale)), 0.113 * Math.sqrt(scale));
			}
		}
	}
	function finish() {
		const trunkGeo = new THREE.BufferGeometry();
		trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(trunks.p, 3));
		trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(trunks.uv, 2));
		trunkGeo.setAttribute('color', new THREE.Float32BufferAttribute(trunks.rgb, 3));
		trunkGeo.setIndex(trunks.tri);
		trunkGeo.computeVertexNormals();
		const normals = trunkGeo.attributes.normal;
		const average = V(), end = V();
		for (const [a, b] of trunks.seams) {
			average.fromBufferAttribute(normals, a).add(end.fromBufferAttribute(normals, b)).normalize();
			normals.setXYZ(a, average.x, average.y, average.z);
			normals.setXYZ(b, average.x, average.y, average.z);
		}
		const trunkMesh = new THREE.Mesh(trunkGeo, new THREE.MeshStandardMaterial({
			vertexColors: true, map: maps.bark, bumpMap: maps.grain, bumpScale: 0.012, roughness: 0.78, color: 0x967357,
		}));
		trunkMesh.name = 'HATARIA / old trees';
		group.add(trunkMesh);
		bark.finish();
		// 鏡像で画素より細くなる小枝・茎・花弁。幹と葉、実際に見る庭の細部は残す。
		for (const part of [twig, stem, buds]) {
			const mesh = part.finish();
			if (mesh) mesh.material.userData.pondDetail = true;
		}
		light.finish();
		const crown = leaf.finish(rng), count = crown.count;
		crown.name = 'HATARIA / broad leaves';
		const small = leaflet === leaf ? null : leaflet.finish(rng), sprouts = small?.count ?? 0;
		const grasses = reed.finish(rng), blades = grasses.count;
		if (small) small.name = 'HATARIA / leaflets';
		grasses.name = 'HATARIA / grass';
		const reduce = (mesh, total, fraction) => {
			mesh.count = Math.floor(total * fraction);
			if (mesh.perimeter) mesh.perimeter.count = Math.floor(mesh.perimeter.instanceColor.count * fraction);
			if (mesh.wings) for (const part of mesh.wings) part.count = Math.floor(part.instanceColor.count * fraction);
		};
		return (fraction, width = 1) => {
			reduce(crown, count, fraction);
			if (small) reduce(small, sprouts, fraction);
			reduce(grasses, blades, fraction);
			const view=THREE.MathUtils.smoothstep(width,0.34,0.83);
			const size=Math.min(1.23,1/Math.pow(fraction,0.39))*(0.833+0.167*view);
			coverage.value.set(size*THREE.MathUtils.clamp(1/width,0.93,2.34),size,size);
		};
	}
	return { tree, fern, bloom, vine, ivy, tuft, shrub, limb, light, spray, finish };
}

// 植栽を抱く庇。前面から側面へ回り込む一続きの小口に、面取りと雨だれを入れる。
function balcony(root, transform, maps) {
	const slabs = [];
	function add(side, x, z, y, w, radius) {
		const shape = new THREE.Shape();
		shape.moveTo(radius, 0);
		shape.lineTo(w, 0);
		shape.lineTo(w, 7.2);
		shape.lineTo(0, 7.2);
		shape.lineTo(0, radius);
		shape.absarc(radius, radius, radius, Math.PI, Math.PI * 1.5, false);
		const slab = new THREE.ExtrudeGeometry(shape, {
			depth: 0.39, bevelSegments: 2, steps: 1, bevelThickness: 0.021, bevelSize: 0.021, curveSegments: 5,
		});
		const position = slab.attributes.position, uv = slab.attributes.uv;
		const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
		for (let i = 0; i < position.count; i++) {
			const a = position.getX(i), b = position.getY(i), h = position.getZ(i);
			const distance = a - b;
			const drain = Math.sin(11 * distance + y) + 0.56 * Math.sin(23 * distance + 0.73 * y);
			const damp = THREE.MathUtils.smoothstep(drain + h, 0.38, 1.59);
			const light = 0.73 + 0.21 * THREE.MathUtils.smoothstep(h, 0.03, 0.09) - 0.22 * damp;
			colors.setXYZ(i, 0.31 * light, 0.304 * light, 0.288 * light);
			uv.setXY(i, distance * 0.72, h - b * 0.42 - 0.18 * y);
		}
		slab.setAttribute('color', colors);
		slab.rotateX(-Math.PI / 2);
		slab.scale(side, 1, 1);
		slab.translate(side * x, y - 0.195, z);
		slab.applyMatrix4(transform);
		// 鏡映した棟も外側を表にして法線と片面描画を揃える。
		if (side < 0) {
			for (const attribute of Object.values(slab.attributes)) {
				const n = attribute.itemSize;
				const data = attribute.array;
				for (let i = 0; i < data.length; i += n * 3) {
					for (let j = i; j < i + n; j++) [data[j + n], data[j]] = [data[j], data[j + n]];
				}
			}
		}
		slabs.push(slab);
	}
	function finish() {
		const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, bumpMap: maps.relief, bumpScale: 0.0054 });
		const mineral = texture(maps.grain, uv().mul(vec2(0.78, 1.472)));
		const mark = abs(fract(uv().x.mul(1.36)).sub(0.5));
		const gap = smoothstep(0.491,0.499,mark);
		material.colorNode = vec3(1.06,1.024,0.989).mul(mineral.b.mul(0.806).add(0.619)).mul(float(1).sub(gap.mul(0.38)));
		material.roughnessNode = mineral.r.mul(0.339).add(0.495);
		const mesh = new THREE.Mesh(mergeGeometries(slabs), material);
		mesh.name = 'HATARIA / limestone balconies';
		mesh.receiveShadow = true;
		root.add(mesh);
		for (const slab of slabs) slab.dispose();
	}
	return { add, finish };
}

// 庭側へ開く二層の吹き抜け。入口から奥壁まで約 4m の見込みを残す。
function courtyard(root, glow, room, pane, shade, base, column, palette, day, maps) {
	const hall = new THREE.Group();
	hall.name = 'HATARIA / winter garden';
	root.add(hall);
	const rng = createRng(108943);
	const salon = furnishings(hall, day, maps);
	const metal = 0x514d45, bronze = 0xb58955, ash = 0xac9f89;
	const stone = finishMaterial(maps, day);
	const alloy = finishMaterial(maps, day, true);
	const block = batch(hall, new THREE.BoxGeometry(), stone);
	const lamp = batch(hall, new THREE.BoxGeometry(), glow);
	const wire = batch(hall, new THREE.CylinderGeometry(1, 1, 1, 7, 1, true), alloy);
	const orb = batch(hall, new THREE.IcosahedronGeometry(1, 0), glow);
	const disc = batch(hall, new THREE.CylinderGeometry(1, 1, 1, 21), stone);
	const leaf = batch(hall, blade(false, true), bladeMaterial(maps, day));
	const arch = batch(hall, new THREE.TorusGeometry(1, 0.053, 6, 30, Math.PI), alloy);
	const inset = batch(hall, new THREE.TorusGeometry(1, 0.008, 4, 30, Math.PI), glow);
	const ring = batch(hall, new THREE.TorusGeometry(1, 0.018, 6, 48), alloy);
	// 薄い木のルーバー、真鍮の縁。光はガラスの向こう側に一段引いて置く。
	block(0, -0.083, 7.73, 18.6, 0.304, 5.23, 0x8b7c68);
	block(0, 7.184, 8.03, 18.92, 0.154, 6.75, 0x55473c);
	for (let i = -23; i <= 23; i++) {
		block(i * 0.37, 7.032, 7.63, 0.21, 0.145, 5.75, i % 3 === 0 ? 0x664e3b : 0x715943);
		if (i % 4 === 1 || i % 4 === -1) lamp(i * 0.37 + 0.142, 7.011, 6.12, 0.038, 0.044, 2.31, 0xdf9d60);
	}
	for (const sign of [-1, 1]) {
		// 左右の回廊は二層。書棚や壁に遮られ、窓ごとに光の奥行きが変わる。
		block(sign * 5.864, 3.526, 7.85, 6.29, 0.23, 4.34, ash);
		block(sign * 5.864, 3.424, 5.817, 6.29, 0.058, 0.35, bronze);
		lamp(sign * 5.864, 3.367, 6.479, 5.932, 0.037, 0.071, 0xc48845);
		for (const level of [0.064, 3.64]) {
			const x = sign * 5.794;
			const tint = palette[(sign + 1) * 6 + (level < 2 ? 4 : 9)];
			room(x, level + 1.691, 9.867, 6.16, 3.38, 1, tint, 0, Math.PI);
			pane(x, level + 1.69, 6.24, 6.16, 3.38, 1, 0xfff3e7, 0, Math.PI);
			for (let i = 0; i < 6; i++) {
				block(sign * (2.73 + 1.16 * i), level + 1.69, 6.224, 0.053, 3.36, 0.102, 0x393535);
				if (i === 4 || (i === 2 && level > 2)) {
					for (let slat = 0; slat < 7; slat++) block(sign * (2.84 + 1.16 * i + slat * 0.149), level + 1.63,
						6.391, 0.042, 3.263, 0.149, 0x855f3d, 0, sign * 0.38);
				}
			}
			block(x, level + 2.67, 6.187, 6.16, 0.048, 0.104, metal);
			// 四室すべてを同じ書架にせず、飾り棚・小さなギャラリー・書庫に分ける。
			salon.place(sign * 4.93, level, 6.32, Math.PI, true);
			const library = (sign < 0) === (level > 2);
			const tiers = library ? 5 : 2;
			const shelfWood = level > 2 ? 0x715440 : 0x543627;
			if (!library) salon.print(0.19 * sign, 1.16, 3.349, 1.55, 1.68, sign > 0 ? 5 : 3);
			for (let i = 0; i < tiers; i++) {
				const h = 0.392 + i * 0.484;
				block(sign * 4.93, level + h, 9.399, 2.473, 0.074, 0.452, shelfWood);
				if (i === tiers - 1 || i === 2) lamp(sign * 4.93, level + h - 0.058, 9.212, 2.26, 0.028, 0.043, 0x91532b);
				let x = -1.141 + rng() * 0.105;
				const count = library ? 3 : 2;
				for (let section = 0; section < count; section++) {
					const stack = rng() < 0.32;
					const paint = [0xb37849, 0x687c72, 0x735043, 0xe2bd89, 0x496071];
					if (x > 0.834) break;
					if (stack) {
						for (let j = 0; j < 3; j++) {
							salon.panel(x + 0.154 + rng() * 0.053, h + 0.039 + j * 0.069, 2.921, 0.31, 0.064, paint[Math.floor(rng() * paint.length)]);
						}
						x += 0.427;
					} else {
						const volumes = 3 + Math.floor(rng() * 3);
						for (let j = 0; j < volumes; j++) {
							const w = 0.078 + 0.054 * rng(), height = 0.228 + 0.147 * rng();
							if (x + w > 1.197) break;
							const z = 2.912 + 0.071 * rng();
							salon.panel(x + w / 2, h + 0.037, z, w, height, paint[Math.floor(rng() * paint.length)]);
							if (rng() < 0.46) salon.panel(x + w / 2, h + height * 0.78, z - 0.003, w * 0.85, 0.023, 0xffce87);
							x += w + 0.007;
						}
					}
					x += library ? 0.181 : 0.49;
				}
			}
			const px = sign * (level > 2 ? 4.06 : 3.49);
			base(px, level, 7.172, 0.84, 1.428, 0.84, bronze);
			shade(px, level + 1.466, 7.172, 1.52, 1.7, 1.52, 0xffddad);
			// ソファ周りの仕事机、窓際の読書席と間仕切り。天井の懐に照明を隠す。
			salon.place(sign * 5.25, level + 0.006, 6.33, Math.PI, true);
			salon.lounge(level > 2 ? 2.11 : 2.571, (level > 2 ? 3 : 0) + (sign > 0 ? 1 : 0));
			salon.place(sign * 7.34, level + 0.006, 6.64, Math.PI, true);
			salon.print(sign*0.091, 1.06, 3.105, 1.39, 1.618, (sign > 0 ? 2 : 0) + (level > 2 ? 1 : 4));
			salon.box(0, 0.694, 2.619, 1.66, 0.087, 0.714, 0x967053);
			for (const k of [-1, 1]) salon.box(k * 0.708, 0, 2.62, 0.062, 0.695, 0.581, bronze);
			salon.box(0.156, 0.046, 1.93, 0.548, 0.43, 0.563, 0x705442);
			salon.box(0.156, 0.476, 1.704, 0.548, 0.478, 0.138, 0x718473, 0.79, -0.113);
			block(sign * 6.39, level + 1.62, 8.997, 0.125, 3.24, 1.746, 0x715440);
			block(x, level + 3.151, 6.931, 6.21, 0.133, 0.739, 0x795334);
			lamp(x, level + 3.112, 7.318, 6.034, 0.033, 0.041, 0xd69152);
		}
	}
	// 玄関の扇窓、銅製の二重アーチ、曲面のキャノピー。柱頭で梁とアーチを受ける。
	for (const [x, radius, h, height] of [[0, 2.62, 3.683, 2.961], [-5.416, 2.798, 3.715, 2.701], [5.416, 2.798, 3.715, 2.701]]) {
		arch(x, h, 5.217, radius, height, 4.1, ash);
		arch(x, h, 5.792, radius, height, 3.21, metal);
		inset(x, h, 5.318, radius - 0.158, height - 0.187, 1.13, 0xbf773c);
		for (let i = 1; i < 12; i++) {
			const a = Math.PI * i / 12;
			const px = x + radius * Math.cos(a), py = h + height * Math.sin(a);
			block(px, py, 5.476, 0.089, 0.101, 0.718, 0x796956);
		}
	}
	for (const x of [-8.214, -2.62, 2.62, 8.214]) {
		column(x, 0.063, 5.253, 1.64, 1.413, 1.64, ash);
		wire(x, 1.843, 5.807, 0.108, 3.644, 0.108, bronze);
		disc(x, 0.212, 5.282, 0.342, 0.308, 0.354, 0x655d52);
		disc(x, 0.387, 5.282, 0.294, 0.036, 0.304, bronze);
		block(x, 5.302, 5.649, 0.198, 3.45, 0.294, ash);
	}
	room(0, 3.53, 9.926, 5.38, 7.1, 1, 0xffefc6, 0, Math.PI);
	pane(0, 3.53, 5.843, 5.27, 7.006, 1, 0xe3f6ff, 0, Math.PI);
	for (let i = -3; i <= 3; i++) {
		block(i * 0.835, 3.53, 5.846, 0.042, 6.994, 0.11, metal);
		if (i === 0) continue;
		const x = 0.566 * i;
		block(x, 1.77, 9.777, 0.48, 3.348, 0.19, i % 2 ? 0x564a3a : 0x76573c);
		lamp(x + 0.268, 1.82, 9.781, 0.015, 3.149, 0.063, 0x99542e);
	}
	for (const y of [0.24, 2.682, 3.713]) block(0, y, 5.81, 5.175, 0.062, 0.086, bronze);
	for (const side of [-1, 1]) {
		wire(side * 0.134, 1.212, 5.72, 0.024, 0.65, 0.024, 0xd1b079);
		for (const y of [0.923, 1.501]) block(side * 0.134, y, 5.76, 0.041, 0.039, 0.12, bronze);
	}
	disc(0, 2.859, 5.846, 2.186, 0.139, 1.363, metal);
	disc(0, 2.945, 5.846, 2.244, 0.051, 1.405, bronze);
	for (let i = -4; i <= 4; i++) {
		const a = i * 0.304;
		orb(1.95 * Math.sin(a), 2.778, 5.83 - 1.214 * Math.cos(a), 0.034, 0.018, 0.034, 0xffcc87);
	}
	// 受付の丸い腰壁。連続する木羽目の陰と上下の真鍮見切り。
	salon.place(0, 0.072, 5.92, Math.PI, true);
	for (let i = -10; i <= 10; i++) {
		const x = i * 0.129, d = 2.66 - 0.494 * Math.sqrt(1 - (x / 1.396) ** 2);
		salon.panel(x, 0.114, d - 0.029, 0.108, 0.81, i % 3 === 0 ? 0x936443 : 0x805338, 0.88);
	}
	salon.box(0.57, 1.021, 2.54, 0.481, 0.314, 0.064, 0x364341, 0.84, 0.053);
	salon.box(-0.83, 1.021, 2.431, 0.391, 0.063, 0.269, 0xb89859);
	salon.print(0, 3.72, 3.882, 3.64, 2.078, 0);
	disc(0, 0.128, 8.582, 1.418, 0.099, 0.509, bronze);
	disc(0, 1.017, 8.582, 1.424, 0.033, 0.522, bronze);
	disc(0, 0.554, 8.582, 1.396, 0.982, 0.491, 0x745646);
	disc(0, 1.059, 8.582, 1.419, 0.049, 0.52, 0xc8b99d);
	// 吹き抜けに吊られた吹きガラス。異なる高さの光点が奥行きを作る。
	for (let i = 0; i < 23; i++) {
		const a = i * 0.718, r = 0.337 + 0.045 * i;
		const x = Math.sin(a) * r, z = 7.572 + Math.cos(a) * r;
		const y = 3.164 + i * 0.131 + 0.38 * Math.sin(a);
		const size = 0.057 + 0.064 * rng();
		wire(x, (y + 7.106) * 0.5, z, 0.005, 7.106 - y, 0.005, bronze);
		orb(x, y, z, size * 0.76, size * 1.27, size * 0.76, i % 4 ? 0xffbe71 : 0xffedc8);
	}
	ring(0, 4.731, 7.572, 1.616, 1.628, 1.4, bronze, Math.PI * 0.4, 0, 0);
	ring(0, 5.216, 7.572, 1.819, 1.82, 1.4, bronze, Math.PI * 0.52, 0, 0);

	// 葉群と垂れ下がる蔓は、左右のテラスと回廊で一つの描画にまとめる。
	const foliage = [
		[0x33493a, 0x41613d, 0x65874a, 0x93a85e],
		[0x234e46, 0x315540, 0x496a57, 0x779168],
		[0x46482b, 0x656833, 0x82904f, 0xadaa64],
	];
	function plant(x, y, z, size, n) {
		// 同じ鉢でも古葉は横へ、中心の若い葉は細く立つ。葉幅としなりは株単位で揃える。
		const species = Math.floor(rng() * 3);
		const swatch = foliage[species];
		const width = [0.122, 0.246, 0.072][species];
		const phase = rng() * tau;
		for (let i = 0; i < n; i++) {
			const a = phase + i * 2.399 + (rng() - 0.5) * 0.43;
			const age = (i + rng()) / n;
			const h = size * (0.986 - 0.29 * age) * (0.65 + 0.52 * rng());
			const reach = h * (species === 2 ? 1.76 : 1.09);
			const d = size * (0.06 + 0.124 * age);
			const shade = Math.max(0, Math.min(3, Math.floor(2.83 - 2.45 * age + rng())));
			leaf(x + d * Math.sin(a), y, z + d * Math.cos(a),
				h * width * (0.6 + 0.71 * rng()), h, reach, swatch[shade], 0.017 + age * 1.06, a, (rng() - 0.5) * 0.33);
		}
	}
	function vine(x, y, z, count, yaw) {
		const tone = foliage[Math.floor(rng() * 2)];
		const bend = 0.038 + rng() * 0.066;
		const phase = rng() * tau;
		for (let i = 0; i < count; i++) {
			const f = i / count;
			const len = (0.156 + rng() * 0.092) * (1 - 0.567 * f);
			const sway = bend * (Math.sin(i * 0.538 + phase) - Math.sin(phase));
			leaf(x + Math.cos(yaw) * sway, y - i * 0.066, z + Math.sin(yaw) * sway, len * 0.424, len, len,
				tone[Math.min(3, Math.floor(f * 2.36 + rng() * 1.36))], 2.262 + 0.317 * rng(), yaw + phase + i * 2.587, i % 2 ? 0.28 : -0.5);
		}
	}
	for (const sign of [-1, 1]) {
		// 列柱の間に植栽のポケットと低い灯り。
		for (const x of [3.427, 7.265]) {
			const r = x > 5 ? 0.472 : 0.368;
			disc(sign * x, 0.365, 5.14, r, 0.579, r, 0x685e52);
			disc(sign * x, 0.651, 5.14, r + 0.024, 0.056, r + 0.024, bronze);
			plant(sign * x, 0.67, 5.14, r * 2.41, 45);
		}
		for (const level of [3.526, 7.19]) {
			const cx = sign * (level < 4 ? 5.454 : 5.906);
			block(cx, level + 0.18, 5.66, 3.613, 0.28, 0.541, 0x484a43);
			block(cx, level + 0.307, 5.66, 3.673, 0.071, 0.592, 0x948576);
			for (let i = -5; i <= 5; i++) {
				const x = cx + i * 0.331 + (rng() - 0.5) * 0.13;
				plant(x, level + 0.311, 5.619, 0.236 + rng() * 0.488, 10);
				if (rng() < 0.37) vine(x, level + 0.367, 5.31, Math.floor(rng() * 12) + 6, 0);
				if (i % 4 === 0) orb(x, level + 0.461, 5.38, 0.034, 0.044, 0.034, 0xf9c686);
			}
		}
		// 庭を挟む翼棟。外へ膨らむ読書席と階をまたぐ付け柱、ガラス越しの脇の間。
		const edge = sign < 0 ? -7.2 : 8.99;
		for (let f = -1; f <= 2; f++) {
			const y = f * 3.49;
			for (let i = 0; i < 3; i++) {
				const z = -6.56 + i * 4.527 + (f % 2) * 0.856;
				const r = i === 1 && sign > 0 ? 1.37 : 1.077;
				const x = edge + sign * 0.46;
				disc(x, y + 0.051, z, r, 0.36, 1.848, 0x978f7f);
				disc(x, y - 0.148, z, r - 0.061, 0.046, 1.784, bronze);
				const axis = sign * Math.PI / 2;
				// 張り出し床に沿う曲面ガラス。側端の支柱を床から笠木まで通す。
				for (let k = -4; k < 4; k++) {
					const a = k * 0.315, b = a + 0.315;
					const x1 = x - sign * r * Math.cos(a), z1 = z + 1.821 * Math.sin(a);
					const x2 = x - sign * r * Math.cos(b), z2 = z + 1.821 * Math.sin(b);
					const phi = Math.atan2(z1 - z2, x2 - x1), width = Math.hypot(x2 - x1, z2 - z1);
					pane((x1 + x2) / 2, y + 0.699, (z1 + z2) / 2, width, 0.928, 1, 0xb5ddeb, 0, phi);
					block((x1 + x2) / 2, y + 1.163, (z1 + z2) / 2, width + 0.008, 0.038, 0.054, bronze, 0, phi);
					if (k % 2 === 0) block(x1, y + 0.687, z1, 0.032, 0.944, 0.032, metal);
				}
				for (let j = -4; j <= 4; j++) {
					const a = j * 0.262 + (rng() - 0.5) * 0.128;
					const px = x - sign * (r - 0.052) * Math.cos(a), pz = z + 1.736 * Math.sin(a);
					const tall = Math.abs(j - ((i + f + 3) % 5 - 2)) <= 1;
					plant(px, y + 0.214, pz, (tall ? 0.527 : 0.154) + 0.448 * rng(), tall ? 10 : 6);
					if (rng() < 0.32) {
						vine(px - sign * 0.093, y + 0.289, pz, 8 + Math.floor(rng() * 14), axis);
						if (tall) orb(px, y + 0.351, pz, 0.034, 0.041, 0.034, 0xf3b878);
					}
				}
				if (f >= 0) {
					column(edge + sign * 0.47, y + 0.191, z - 1.684, 0.927, 1.18, 0.931, 0x776a5d);
					disc(edge + sign * 0.733, y + 0.734, z + 0.127, 0.343, 0.062, 0.322, 0x826652);
					wire(edge + sign * 0.733, y + 0.425, z + 0.127, 0.04, 0.586, 0.04, bronze);
				}
			}
		}
	}
	salon.finish('HATARIA / interior');
	for (const part of [block, disc, arch]) part.finish();
	for (const part of [lamp, wire, orb, leaf, inset, ring]) part.finish().name = 'HATARIA / interior';
	return hall;
}

function terraces(root, glow, rng, garden, day, transform, maps) {
	const block = batch(root, new THREE.BoxGeometry(), finishMaterial(maps, day), transform);
	const lamp = batch(root, new THREE.BoxGeometry(), glow, transform);
	const curtain = new THREE.MeshBasicNodeMaterial();
	const glass = batch(root, new THREE.PlaneGeometry(), curtain, transform);
	const R = (a, b) => between(rng, a, b);
	const slabs = balcony(root, transform, maps);
	const suites = furnishings(root, day, maps);
	const turned = points => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 12);
	// 柱の縦溝と上下のブロンズのカラー。細い掘り込みは法線ごとの濃淡にする。
	const marble = new THREE.MeshStandardNodeMaterial({ roughness: 0.46, metalness: 0.25 });
	const rib = sin(uv().x.mul(tau * 18)).mul(0.5).add(0.5);
	const brass = smoothstep(0.434, 0.446, abs(uv().y.sub(0.5)));
	const stone = texture(maps.grain, uv().mul(vec2(0.75, 1.92))).b.mul(0.631).add(0.716);
	marble.colorNode = mix(vec3(1.278, 1.213, 1.089).mul(stone).mul(rib.mul(0.27).add(0.78)), vec3(1.52, 0.839, 0.362), brass);
	const uplight = pow(float(1).sub(uv().y), 3).add(smoothstep(0.59, 1, uv().y).mul(0.35));
	marble.roughnessNode = rib.mul(0.144).add(0.513).sub(brass.mul(0.271));
	marble.emissiveNode = reflection(day).mul(brass).mul(0.75).add(vec3(0.319, 0.163, 0.054).mul(uplight).mul(rib.mul(0.65).add(0.35)).mul(float(1).sub(day.mul(0.89))));
	const column = batch(root, turned([[0.142,0],[0.141,0.059],[0.103,0.119],[0.095,1.83],[0.117,2.13],[0.161,2.31],[0.253,2.48],[0.424,2.59],[0.593,2.65]]),
		marble, transform);
	// 薄い布シェード。上下の縁を暗くし、内側の光源と縦のひだを透かす。
	const silk = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
	const u = uv().x, v = uv().y;
	const rim = smoothstep(0.052, 0.254, v).mul(float(1).sub(smoothstep(0.77, 0.94, v)));
	const silkThread = texture(maps.relief, vec2(u.mul(1.68), v.mul(0.44))).a;
	const weave = sin(u.mul(tau * 16)).mul(0.082).add(silkThread.mul(0.227)).add(0.838);
	const filament = mix(vec3(1.06, 0.787, 0.623), vec3(0.842, 1.033, 1.378), hash(instanceIndex.add(29)));
	silk.colorNode = mix(vec3(0.074, 0.039, 0.014), vec3(1.72, 0.849, 0.312), rim.mul(weave)).mul(filament).mul(float(1).sub(day.mul(0.51)));
	const shade = batch(root, turned([[0.172,-0.098],[0.174,-0.092],[0.165,-0.066],[0.136,0.043],[0.118,0.102],[0.116,0.108],[0.091,0.11]]), silk, transform);
	const base = batch(root, turned([[0.144,0],[0.152,0.01],[0.146,0.038],[0.032,0.041],[0.024,0.071],[0.016,0.142],[0.012,0.97],[0.042,1]]),
		new THREE.MeshStandardMaterial({ roughness: 0.44, metalness: 0.51 }), transform);
	// 灯りは床・梁で遮られ、スタンドの後ろや天井付近の壁にだけ暖色が回る。
	const wall = new THREE.MeshBasicNodeMaterial();
	const pool = (x, y, sx, sy) => {
		const a = u.sub(x).mul(sx), b = v.sub(y).mul(sy);
		return float(1).div(a.mul(a).add(b.mul(b)).add(1));
	};
	const offset = hash(instanceIndex.add(710));
	const wash = pool(offset.mul(0.371).add(0.083), 0.64, 12, 3.9)
		.add(pool(float(0.904).sub(offset.mul(0.269)), 0.563, 14, 3.7).mul(offset.mul(0.84).add(0.47)))
		.add(pool(offset.mul(0.536).add(0.224), 0.874, 7, 8).mul(0.84));
	const shadow = smoothstep(0.05, 0.37, v).mul(float(1).sub(smoothstep(0.82, 1, v).mul(0.66)));
	const trim = texture(maps.foam, vec2(u.mul(0.53), v.mul(0.24))).g.mul(0.096).add(0.913);
	const light = wash.mul(shadow).mul(trim).mul(float(1).sub(day.mul(0.58)));
	const panels = abs(fract(u.mul(9)).sub(0.5));
	const join = float(1).sub(smoothstep(0.469, 0.499, panels).mul(0.37));
	const warmth = mix(vec3(1.11,0.769,0.625), vec3(0.762,1.193,1.726), hash(instanceIndex.add(18)));
	const grain = texture(maps.grain, vec2(u.mul(4.3), v.mul(0.26))).g.mul(0.478).add(0.697);
	wall.colorNode = vec3(0.036, 0.037, 0.038).add(vec3(0.598, 0.324, 0.152).mul(light).mul(warmth)).mul(grain).mul(join);
	const room = batch(root, new THREE.PlaneGeometry(), wall, transform);
	// 消灯した部屋は窓の奥に半分だけ閉じたカーテン。折り目、上枠の影と裾からの反射に
	// 壁の木目と同じ画像を使う。外側のガラスと手すりは点灯中の部屋と共通。
	const hem = varying(uv()).setInterpolation('perspective', 'centroid').clamp(0, 1);
	const gap = abs(hem.x.sub(offset.mul(0.69).add(0.155)));
	const seam = smoothstep(0.024, 0.105, gap.sub(hem.y.mul(0.052)).sub(offset.mul(0.231)));
	const crease = sin(gap.mul(83).add(hem.y.mul(offset.mul(6.4).add(1.36)))).mul(0.17).add(0.835);
	const fibers = texture(maps.grain, hem.yx.mul(vec2(0.237, 2.9))).g.mul(0.53).add(0.719);
	const folded = crease.mul(fibers).mul(seam).mul(shadow.mul(0.554).add(0.35));
	const spill = mix(vec3(0.054, 0.058, 0.078), vec3(0.386, 0.425, 0.475), day);
	curtain.colorNode = spill.mul(folded.mul(warmth).add(0.19));
	// 窓は室内の家具を透かし、上のほうだけ青空を薄く映す。窓面の下隅には暗い外気を残す。
	const tint = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
	const sky = smoothstep(0.17, 0.93, v);
	const street = texture(maps.foam, vec2(u.mul(0.71), v.mul(0.136))).g;
	tint.colorNode = mix(vec3(0.014, 0.029, 0.039), vec3(0.116, 0.182, 0.233), sky.mul(street)).mul(day.mul(1.69).add(0.76)).add(reflection(day).mul(0.91));
	tint.opacityNode = sky.mul(0.112).add(float(1).sub(abs(normalView.z)).mul(0.235)).add(smoothstep(0.36, 0.499, abs(u.sub(0.5))).mul(0.142)).add(0.071);
	tint.forceSinglePass = true;
	const pane = batch(root, new THREE.PlaneGeometry(), tint, transform);
	// ガラスは下端の溝に差し込み、街へ抜ける視線の高さに横桟を置かない。
	const railing = new THREE.Mesh(new THREE.PlaneGeometry(13.7, 0.89),
		new THREE.MeshBasicMaterial({ color: 0x7da9ad, transparent: true, opacity: 0.018, depthWrite: false, side: THREE.DoubleSide }));
	railing.position.set(0, 0.684, -7.86);
	root.add(railing);
	block(0, 0.203, -7.86, 13.7, 0.06, 0.084, slate);
	for (let i = -5; i <= 5; i++) {
		if (Math.abs(i) < 3) continue;
		if (i % 2) lamp(i * 1.32, 0.212, -7.815, 0.084, 0.011, 0.014, warm);
	}
	for (const side of [-1, 1]) {
		const edge = side * 6.84;
		block(edge, 0.18, -1, 0.26, 0.28, 13.9, slate);
		block(edge, 1.02, -1, 0.077, 0.054, 13.9, wood);
		lamp(edge - side * 0.13, 0.21, -1, 0.028, 0.017, 13.88, warm);
		for (let i = 0; i < 12; i++) block(edge, 0.61, -7.8 + i * 1.24, 0.037, 0.83, 0.048, rail);
		transform.makeTranslation(side > 0 ? 1.79 : 0, 0, 0);
		// 翼棟の外皮は市街地側に置く。最上階の天井は露台の床と同じ厚さ。
		block(side * 8.11, 10.47, 0.2, 1.82, 0.43, 20.8, plaster);
		for (let f = -2; f < 3; f++) {
			const y = f * 3.49;
			block(side * 8.11, y, 0.2, 1.82, 0.43, 20.8, plaster);
			block(side * 7.2, y + 1.171, 0.2, 0.068, 0.057, 20.8, rail);
			block(side * 7.317, y + 3.168, 0.2, 0.22, 0.226, 20.78, 0x75573d);
			lamp(side * 7.398, y + 3.042, 0.2, 0.034, 0.022, 20.71, 0x915121);
			pane(side * 7.206, y + 0.687, 0.2, 20.7, 0.915, 1, 0xcfe3ef, 0, -side * Math.PI * 0.5);
			for (let z = -9; z < 8; z += 2.24) {
				block(side * 7.2, y + 0.68, z, 0.032, 0.958, 0.036, rail);
				block(side * 8.7, y + 1.73, z, 0.18, 3.42, 0.14, wood);
				const yaw = -side * Math.PI * 0.5;
				const lit = rng() < 0.48;
				const suiteId = Math.round((z + 9) / 2.24) + (f + 2) * 11 + (side > 0 ? 17 : 0);
				if (lit) {
					room(side * 8.78, y + 1.72, z + 1.12, 2.11, 2.87, 1, 0xdcd8cd, 0, yaw);
					const h = 2.096 + Math.sin(z * 5.04 + f * 2.33) * 0.288;
					const hook = z + 1.12 + 0.644 * Math.cos(z*7.119 + f*3.274);
					const size = 0.783 + 0.219*Math.sin(z + f*4.563);
					shade(side * 8.357, y + h, hook, size, 1.419-size*0.47, size, 0xffeeda);
					block(side * 8.357, y + 0.5 * (h + 3.28), hook, 0.018, 3.28 - h, 0.018, rail);
					if (z < -2 || !root.userData.sideView) {
						suites.place(side * 8.054, y + 0.217, z + 1.12, yaw, true, transform);
						suites.suite(suiteId);
					}
				} else {
					const fabric = [0x8599ab, 0xc6b398, 0x98a3a4, 0x879d9a, 0xb1aba7][suiteId % 5];
					glass(side * 8.76, y + 1.72, z + 1.12, 2.09, 2.87, 1, fabric, 0, yaw);
				}
				block(side * 8.012, y + 1.73, z, 0.106, 3.13, 0.065, 0x383637);
				block(side * 8.397, y + 1.73, z, 0.723, 3.09, 0.036, 0x625244);
				block(side * 8.012, y + 2.59, z + 1.12, 0.06, 0.058, 2.21, 0x47494a);
				pane(side * 8.012, y + 1.73, z + 1.12, 2.22, 3.074, 1, 0xe4e9f3, 0, yaw);
			}
		}
		// 屋上には室内を重ねない。省いた最上段の点灯分だけ乱数を進め、庭の葉や滝の配置を維持する。
		for (let z = -9; z < 8; z += 2.24) rng();
		// 角の住戸が張り出し、手前の樹冠の奥に重なる。左右で棟の高さ、幅と方角を変える。
		const front = side < 0 ? -11.9 : -12.75;
		const end = side < 0 ? 4.34 : 8.42;
		const top = side < 0 ? 2 : 1;
		// 棟を外へ広げながら、角の窓はカメラに向けて奥へ回り込ませる。
		const yaw = side < 0 ? 0.307 : -0.51;
		const pivot = V(side * (end - 0.58), 0, front + 1.23);
		const to = V(side < 0 ? -5.05 : 8.93, 0, pivot.z);
		transform.makeRotationY(yaw);
		transform.setPosition(to.sub(pivot.applyMatrix4(transform)));
		for (let f = -2; f <= top; f++) {
			const y = f * 3.14 + (side < 0 ? 1.58 : 0.53);
			const ledge = end - R(0.37, 0.79), lip = front + R(1, 1.44);
			const width = 13 - ledge;
			const radius = side < 0 ? 0.97 : 0.739;
			slabs.add(side, ledge, lip, y, width, radius);
			// 庇の曲率に沿う細い高欄。継ぎ目が角だけに集中しないよう等角度に分割する。
			const offset = x => x > radius ? 0 : radius - Math.sqrt(Math.max(0, radius * radius - (x - radius) ** 2));
			const middle = side * (ledge + (width + radius) * 0.5);
			lamp(middle, y - 0.224, lip - 0.437, width - radius, 0.012, 0.046, 0x83552d);
			for (const [height, thick, color] of [[-0.158,0.026,0x55483d],[0.239,0.061,rail],[0.982,0.035,0x393933]]) {
				const d = height < 0 ? 0.033 : -0.048;
				block(middle, y + height, lip + d, width - radius, thick, 0.041, color);
				block(side * (ledge - d), y + height, lip - radius - 2.67, 0.041, thick, 5.34, color);
				for (let k = 0; k < 7; k++) {
					const a = Math.PI * (k + 0.5) / 14;
					block(side * (ledge + radius - (radius + d) * Math.cos(a)), y + height, lip - radius + (radius + d) * Math.sin(a),
						0.227 * (radius + d), thick, 0.041, color, 0, side * (a - Math.PI / 2));
				}
			}
			for (let i = 0; i < 9; i++) {
				const x = side * (ledge + i * width / 8);
				const lipZ = lip - offset(i * width / 8);
				block(x, y + 0.58, lipZ - 0.052, 0.028, 0.83, 0.029, rail);
				if (i < 5) block(side * (ledge + 0.041), y + 0.58, lip - radius - i * 1.13, 0.028, 0.83, 0.029, rail);
				if (rng() > 0.74 && i > 0 && i < 8) continue;
				const planterX = x + (i === 0 ? side * width / 16 : i === 8 ? -side * width / 16 : 0);
				const planterZ = lipZ - 0.296;
				block(planterX, y + 0.342, planterZ, width / 8, 0.261, 0.434, 0x434642);
				block(planterX, y + 0.469, planterZ, width / 8, 0.026, 0.448, 0x746e5f);
				for (let j = 0; j < 8; j++) garden.tuft(planterX + R(-0.049, 0.049) * width, y + 0.461, lipZ - R(0.14, 0.5), R(0.18, 0.62), 9);
				if (rng() < 0.51) {
					garden.vine(planterX, y + 0.48, lipZ - 0.025, R(0.64, 1.63));
					garden.vine(planterX + 0.087, y + 0.48, lipZ - 0.014, R(0.35, 0.84));
				}
				if (rng() < 0.28) garden.light(planterX, y + 0.612, lipZ - 0.17, 0.025, 0.023, 0.025, warm);
			}
			if (f === top) {
				garden.tree(side * (end + 1.55), front + 0.33, 0.51, -side, y + 0.24);
				continue;
			}
			column(side * (end + 0.177), y + 0.209, front + 0.118, 1, 1.032, 1, 0x726a60);
			// 奥壁と天井の灯り。手前の金属の方立を越してガラス内の奥行きを見せる。
			const inX = u => side * (end + u);
			const night = f === 0 || rng() < 0.68;
			const span = Math.min(8.22, 12.94 - end);
			pane(inX(span / 2), y + 1.56, front - 0.006, span, 2.691, 1, 0xf0f5ff);
			block(inX(span / 2), y + 2.857, front + 0.018, span, 0.134, 0.296, 0x776148);
			block(inX(span / 2), y + 0.274, front + 0.013, span, 0.118, 0.096, 0x493e34);
			block(inX(span), y + 1.562, front - 1.6, 0.084, 2.728, 3.21, 0x685344);
			column(inX(span - 0.61), y + 0.209, front + 0.112, 0.83, 1.032, 0.83, 0x877a69);
			for (const x of [0.177, span - 0.61]) {
				block(inX(x), y + 2.807, front + 0.279, 0.663, 0.129, 1.025, 0x765938);
				block(inX(x), y + 0.294, front + 0.118, 0.345, 0.158, 0.369, 0x6a5848);
			}
			// 軒の外に落ちる反射は透明なガラスの笠木と直線部分だけに留める。
			pane(middle, y + 0.608, lip - 0.053, width - radius, 0.713, 1, 0xc0deeb);
			pane(side * (ledge + 0.043), y + 0.608, lip - radius - 2.67, 5.34, 0.713, 1, 0xc0deeb, 0, -side * Math.PI * 0.5);
			pane(inX(0.031), y + 1.56, front - 1.57, 3.14, 2.691, 1, 0xe3edf5, 0, -side * Math.PI * 0.5);
			if (night) {
				// 遮光スクリーンと薄い木のルーバー。室内側の梁と天井の反射を残す。
				for (let k=0;k<13;k++) {
					const span = k * 0.066;
					const offset = Math.cos(k*1.12);
					block(inX(0.99+span),y+1.48,front-0.32+0.021*offset,0.055,2.62,0.104, k%2 ? 0x816547 : 0xab9071);
				}
				lamp(inX(1.93),y+2.66,front-0.52,3.66,0.017,0.038,0xdf9756);
				block(inX(1.93),y+2.71,front-0.51,3.66,0.064,0.144,0x865f44);
				for (let j=0;j<(f % 2 === 0 ? 3 : 2);j++) {
					const a = 0.39 + 0.278*j + (f % 2 === 0 ? 0 : 1.323);
					const l = [0.64,0.78,0.54][j] + 0.144*Math.sin(f*1.66+j);
					block(inX(a),y+2.83-l*0.5,front-1.09,0.014,l,0.014,rail);
					shade(inX(a), y+2.81-l, front-1.09, 0.45, 0.76, 0.45, 0xffedda);
				}
			}
			if (night) room(inX(span / 2), y + 1.56, front - 3.19, span, 2.98, 1, 0xffffff);
			else block(inX(span / 2), y + 1.56, front - 3.19, span, 3, 0.14, 0x45494b);
			for (let i = 0; i <= 4; i++) {
				block(inX(0.012), y + 1.58, front - 0.79 * i, 0.055, 2.83, 0.046, 0x463a2d);
			}
			block(inX(0.012), y + 2.31, front - 1.58, 0.075, 0.042, 3.16, rail);
			for (let k = 0; k <= 9; k++) {
				if (k * 0.92 < span + 0.08) block(inX(k * 0.92), y + 1.56, front, 0.046, 2.83, 0.07, 0x41382d);
				if (k > 2 && rng() < 0.45 && k * 0.92 < span + 0.08) {
					for (let i = 0; i < 6; i++) block(inX(k * 0.92 - 0.83 + i * 0.14), y + 1.55, front - 0.22, 0.081, 2.75, 0.087, 0x7b6047);
				}
			}
			block(inX(span / 2), y + 2.31, front, span, 0.042, 0.075, rail);
			// 腰窓の反対面へ本棚を寄せ、ソファの奥に見える間仕切りに。背表紙は薄い面にして描画を減らす。
			suites.place(inX(1.481), y + 0.221, front - 0.103, 0, night, transform);
			suites.lounge(1.848, f + 2);
			suites.print(0, 1.11, 2.944, 1.71, 1.075, f + (side > 0 ? 7 : 3));
			if (side < 0) {
				suites.place(inX(6.173), y + 0.223, front - 0.372, 0, night, transform);
				suites.lounge(2.51, f + 3);
				suites.print(-0.293, 1.059, 2.69, 1.283, 1.353, f + 6);
			}
			suites.place(inX(3.62), y, front, 0, night, transform);
			suites.panel(0, 0.221, 2.64, 1.584, 2.429, 0x382017);
			for (const t of [-1, 1]) suites.box(0.766 * t, 0.219, 2.43, 0.07, 2.461, 0.472, wood);
			for (let j = 0; j < 6; j++) {
				const shelfY = 0.46 + j * 0.38;
				suites.box(0, shelfY - 0.027, 2.406, 1.55, 0.054, 0.44, wood, 0.91);
				for (let i = 0; i < 9; i++) {
					const h = R(0.22, 0.34), tone = rng() < 0.32 ? 0xbd8152 : [0x50625b, 0x60362c, 0x765338][(i + j) % 3];
					const x = side * (i * 0.151 - 0.604);
					suites.panel(x, shelfY + 0.027, 2.251, 0.142, h, tone, 0.93, 0.51);
					if (i % 2) suites.panel(x, shelfY + 0.046 + h * 0.71, 2.245, 0.12, 0.022, 0xd4a766);
				}
			}
			garden.tuft(inX(0.58), y + 0.27, front - 0.452, 1.09, 24);
			if (night) {
				lamp(inX(2), y + 2.79, front - 1.59, 1.37, 0.019, 0.074, 0xe2a773);
				for (let j = 0; j < 4 && j * 1.63 + 0.62 < span; j++) {
					const x = inX(j * 1.63 + 0.62);
					block(x, y + 2.79, front - 0.28, 0.172, 0.062, 0.172, 0x4e3822);
					lamp(x, y + 2.745, front - 0.28, 0.094, 0.028, 0.094, warm);
				}
				for (let j = 0; j < 5; j++) lamp(inX(3.62), y + 0.801 + j * 0.38, front - 2.185, 1.46, 0.012, 0.018, 0x986030);
				const lamps = f % 2 === 0 ? [[2.58,1.32,0.75,1.16],[0.536,0.965,0.99,0.878]] : [[0.419,1.401,1.437,1.31]];
				for (const [x, h, z, s] of lamps) {
					base(inX(x), y + 0.217, front - z, 0.72, h, 0.72, 0x8b693e);
					shade(inX(x), y + h + 0.217, front - z, s, s, s, 0xffe9c6);
					lamp(inX(x), y + h + 0.155, front - z, 0.042, 0.13, 0.042, 0xe69c43);
				}
			}
		}
		transform.identity();
	}
	// 従来と同じ窓ごとの明暗を保ち、後続する庭の乱数列にも影響させない。
	const palette = Array.from({ length: 35 }, () => rng() < 0.3 ? 0xffe9cc : 0xabb4bf);
	suites.finish('HATARIA / living rooms');
	const hall = courtyard(root, glow, room, pane, shade, base, column, palette, day, maps);
	slabs.finish();
	column.finish();
	shade.finish();
	base.finish();
	pane.finish();
	block.finish();
	glass.finish();
	lamp.finish();
	room.finish();
	return hall;
}

function gardenBeds(root, rng, g, maps) {
	const R = (a, b) => between(rng, a, b);
	const crags = createCrags(root, maps);
	const shadedBeds = [], groves = [];
	function boulder(x, y, z, a, b, c, density = 12) {
		const rock = crags.place(x, y, z, a, b, c, R(-0.24, 0.24), density);
		if (b > 0.25 && Math.abs(x) > 3.33 && z < -1.29) shadedBeds.push(rock.summit);
		if (a > 0.36 && z < -0.52 && Math.abs(x) < 5.3) groves.push({ rock, waterfall: x < -2.4 && z < -3.54 });
		return rock.summit;
	}
	// 段々に重ねた原石の前縁から水が溢れる。中段の窪みは水が届く高さに合わせる。
	const X = -0.84 * 2.8, Z = -1.85 - 3.85 * 0.5;
	for (const [x, y, z, a, b, c, count] of [
		[-1.53, 0.26, -0.74, 1.65, 0.91, 0.85, 67],
		[-1.38, 0.95, -0.99, 0.81, 0.81, 0.54, 63],
		[-1.05, 1.41, -1.09, 0.56, 0.29, 0.4, 10],
		[-0.77, 0.64, -0.747, 0.68, 0.38, 0.41, 12],
		[-0.37, 0.35, -0.478, 0.54, 0.29, 0.32, 9],
		[-0.19, 0.23, -0.77, 0.43, 0.55, 0.36, 21],
		[-0.44, 0.65, -1.04, 0.42, 0.73, 0.63, 29],
		[-0.91, 0.34, 0.03, 0.6, 0.67, 0.51, 23],
		[-1.43, 0.73, -0.125, 0.61, 0.81, 0.51, 35],
		[-1.72, 1.2, -0.55, 0.6, 0.63, 0.54, 35],
	]) boulder(X + x, y, Z + z, a, b, c, count);
	for (const [u, y, w, s] of [[-1.22, 1.6, -1.07, 0.57], [-1.86, 1.55, -0.27, 0.65], [-0.43, 1.14, -0.96, 0.53], [-1.2, 0.97, 0.1, 0.46], [-0.91, 0.67, 0.33, 0.43], [-0.15, 0.53, -0.65, 0.28]]) {
		g.fern(X + u, y - 0.094, Z + w, s * 0.89);
		g.tuft(X + u, y - 0.073, Z + w, s * 0.74, 18);
	}
	g.tree(-4.65, -1.6, 1, 1);
	g.tree(5.25, -2, 1.08, -1);
	g.tree(-5.23, -5.5, 0.71, 1);
	g.tree(5.42, -5.62, 0.58, -1);
	for (const side of [-1, 1]) {
		for (let i = 0; i < 37; i++) {
			const z = R(-5.74, 2.2), back = z < -2.4;
			const x = side * R(back ? 3.85 : 4.54, 5.95), h = R(0.29, back ? 1.02 : 0.69);
			const root = boulder(x, 0.02, z, R(0.42, 0.84), h, R(0.58, 1.14), 15);
			for (let j = 0; j < 8; j++) {
				const p = root();
				g.tuft(p.x, p.y - 0.009, p.z, R(0.15, back ? 0.59 : 0.27), 11, j % 3 === 0);
			}
			if (rng() < 0.47) {
				const p = root();
				g.fern(p.x, p.y - 0.025, p.z, R(0.24, back ? 0.62 : 0.4));
			}
		}
	}
	// 水際の草は帯にせず、小さな群落の間に抜けを残す。
	for (const [angle, span, n, height] of [[0.18, 0.18, 11, 0.19], [0.61, 0.29, 17, 0.21], [2.21, 0.34, 22, 0.26], [2.68, 0.18, 24, 0.23], [3.91, 0.43, 19, 0.19], [4.46, 0.12, 8, 0.09], [4.97, 0.26, 12, 0.12], [5.42, 0.47, 28, 0.34], [5.9, 0.23, 17, 0.31]]) {
		for (let k = 0; k < n; k++) {
			const t = angle + span * rng(), d = R(1.015, 1.068);
			const x = Math.cos(t) * (2.8 * d), z = -1.85 + Math.sin(t) * 3.85 * d;
			const back = z < -2.32;
			const s = height * R(0.2, back ? 0.53 : 0.38);
			const p = boulder(x, 0.062, z, s * 1.62, s, s * 1.1, 5)();
			const level = Math.max(0.075, p.y - 0.008);
			g.tuft(p.x, level, p.z, s * R(1.5, back ? 3.23 : 2.65), 15, rng() < 0.68);
			if (k % 8 === 2 && s > 0.053) g.fern(p.x, level, p.z, s * R(1.41, 2.29));
			if (k % 6 === 1) for (let j = 0; j < 4; j++) g.bloom(p.x + R(-0.04, 0.04), 0.071, p.z + R(-0.04, 0.04), s * 1.6 + R(0.052, 0.12));
			if (k === 4 && angle > 3.91) {
				g.limb(V(x, 0.058, z), V(x, p.y + 0.061, z), 0.011, rail);
				g.light(x, p.y + 0.062, z, 0.016, 0.023, 0.016, 0xffca78);
			}
		}
	}
	// 椅子の背後は苔の間から茎を立ち上げる。滝の際は低く、右奥は背の高い深緑にする。
	for (const top of shadedBeds) {
		const p = top();
		const right = p.x > 0;
		if (Math.abs(p.x) < (p.z < -3.48 ? 3.4 : 4.13)) continue;
		const h = right ? R(0.72, 1.23) : R(0.36, 0.78);
		g.shrub(p.x, p.y, p.z, h);
		const second = top();
		g.tuft(second.x, second.y, second.z, h * 0.73, 22, true);
		if (!right) g.fern(second.x, second.y - 0.015, second.z, R(0.28, 0.51));
	}
	// 滝に沿う葉の塊と、手前の石段から覗く低い草。
	for (const [x, y, z, h] of [[-3.27,1.53,-4.18,0.42],[-3.63,1.37,-3.95,0.66],
		[-3.45,0.93,-3.56,0.66],[-3.82,0.77,-3.34,0.92],[-3.43,0.41,-3.1,0.52],
		[-2.79,0.52,-3.61,0.29],[3.39,0.09,-3.56,1.14],[3.12,0.09,-3.31,0.94],
		[2.48,0.11,-4.59,0.68],[2.27,0.11,-4.74,0.55],[-1.67,0.085,-5.49,0.41]]) {
		g.shrub(x, y - 0.05, z, h);
		g.fern(x,y,z,h * 0.53);
		g.tuft(x,y,z,h * 0.58,19,true);
	}
	for (const side of [-1,1]) {
		for (let i = 0; i < 8; i++) {
			const x = side * R(1.71, 2.26), z = R(2.15, 2.56);
			const h = R(0.27, 0.53) * (side === -1 ? 1.08 : 0.91);
			g.shrub(x,0.066,z,h);
			g.tuft(x,0.074,z,h,18);
		}
	}
	// 苔が垂れる稜線には蔦、濡れた石の隙間には短いシダや小さな葉を集める。
	for (const { rock, waterfall } of groves) {
		const count = waterfall ? 5 : 2;
		for (let j = 0; j < count; j++) {
			const path = rock.front(R(0.074, 0.431));
			if (path.length < 2) continue;
			const start = path[0];
			if (waterfall && Math.abs(start.x + 2.35 + start.y * 0.602) < 0.24) continue;
			if (waterfall || rng() < 0.48) g.ivy(path);
			if (!j || rng() < 0.21) g.fern(start.x, start.y - 0.038, start.z, R(0.143, waterfall ? 0.37 : 0.25));
			for (let k = 1; k < path.length; k++) {
				const p = path[k];
				g.tuft(p.x, p.y, p.z - 0.018, R(0.044, 0.123), 7);
			}
		}
	}
	// 風下の水際に葦を寄せ、葉の隙間に低い足元灯を忍ばせる。
	for (const [center,width,height,n] of [[4.19,0.24,0.386,32],[4.948,0.21,0.279,19],
		[5.59,0.36,0.521,41],[5.915,0.18,0.33,23],[2.2,0.198,0.31,18],[2.68,0.113,0.24,9]]) {
		for(let i=0;i<n;i++) {
			const t = center + R(-0.5,0.5)*width;
			const d = R(0.978,1.056);
			const x = Math.cos(t)*d*2.8, z = -1.85 + Math.sin(t)*d*3.85;
			const y = d < 1 ? -0.022 : 0.065;
			const l = R(0.31,1.16)*height;
			g.tuft(x, y, z, l, 9, true);
			if(i%6 === 1) g.bloom(x,y,z, l*0.93);
		}
	}
	for (const [x,y,z] of fixtures) {
		g.limb(V(x,0.054,z),V(x,y,z),0.011,rail);
		g.light(x,y,z,0.024,0.029,0.024,0xffbd68);
		g.limb(V(x,y+0.021,z),V(x,y+0.036,z),0.046,0x593921);
	}
	// 主枝から手前に垂れる若枝。遠い枝より葉を少し大きくし、枝先にだけ空が透ける隙間を作る。
	for(const [side,size] of [[-1,1],[1,1.08]]) {
		const x = side<0 ? -4.65 : 5.25;
		const root=V(x-side*0.96*size,0.1+3.23*size,(side<0?-1.6:-2)+0.39*size);
		const knuckle=root.clone().add(V(-side*0.98,-0.19,0.447));
		const tip=knuckle.clone().add(V(-side*0.89,0.243,0.149));
		g.limb(root,knuckle,0.058,0x593b29);
		g.limb(knuckle,tip,0.035,0x5f4231);
		for(let i=0;i<17;i++) {
			const a=i<8 ? root.clone().lerp(knuckle,i/8) : knuckle.clone().lerp(tip,(i-8)/8);
			const b=a.clone().add(V(-side*R(0.08,0.35),R(-0.288,0.113),R(-0.55,0.61)));
			g.limb(a,b,0.012,0x64432c);
			for(let j=0;j<5;j++) {
				const c=b.clone().add(V(R(-0.26,0.26),R(-0.273,0.14),R(-0.26,0.31)));
				g.spray(b,c,R(0.101,0.171));
			}
		}
		// 目線の近くの下草。中央の水面と灯りにはかからない高さにする。
		for(let i=0;i<9;i++) {
			const z=R(2.14,2.86);
			const edge=0.716*(4.94-z);
			g.shrub(side*(edge+R(-0.169,0.24)),0.041,z,0.45*z-0.762+R(-0.07,0.137));
		}
	}
	crags.finish();
}

function cascade(root, time, day, rng, maps) {
	// 発生点と着地点。岩棚で一度幅を広げ、速い流れと脇の細流に分かれる。
	const stages = [
		[-1.044, 1.687, -0.823, -0.677, 0.936, -0.394, 0.59],
		[-0.68, 0.988, -0.446, -0.353, 0.562, -0.216, 0.51],
		[-0.366, 0.625, -0.243, 0, -0.027, 0.006, 0.49],
	];
	const p = [], tex = [], idx = [], flowData = [];
	const R = (a, b) => between(rng, a, b);
	// 流速の異なる細流を加えた広い水膜。落下中に流れが加速し、断面が細くなる。
	for (const [x, y, z, outX, outY, outZ, width] of stages) {
		const drop = y - outY;
		const flight = Math.sqrt(drop / 4.905);
		for (let j = 0; j < 7; j++) {
			const fine = j >= 3;
			const seed = rng();
			const dx = width * ([-0.185, 0.178, 0.039, -0.425, 0.421, -0.327, 0.283][j] + R(-0.04, 0.04));
			const spread = width * (fine ? R(0.055, 0.137) : [0.585, 0.427, 0.388][j]);
			const dz = -dx * 0.276 + R(-0.036, 0.047);
			const drift = R(-0.08, 0.063), bow = j === 2 ? 0.045 : R(0.074, 0.169);
			const steps = fine ? 12 : 22, tracks = fine ? 3 : 10;
			const speed = R(0.94, 1.04) / flight;
			const lip = R(-0.006, 0.019);
			for (let i = 0; i <= steps; i++) {
				const t = i / steps;
				const arc = 4 * t * (1 - t);
				const widthAt = spread * (1.13 / Math.sqrt(1 + t * 1.78) + t ** 7 * 0.22);
				for (let k = 0; k <= tracks; k++) {
					const u = k / tracks;
					const run = dx * (1 - t * 0.26) + drift * t;
					const ridge = Math.sin(seed * 18 + u * 12.3);
					const fold = 0.036 * Math.sin(7.6 * u + seed * 28) + 0.012 * ridge;
					const across = widthAt * (u - 0.5) * (1 + arc * ridge * 0.13);
					const splash = (fine ? 0.017 : 0.006) * Math.sin(t * 16 + seed * 51) * t;
					p.push(x + (outX - x) * t + run + across + arc * (fold + 0.029) + splash,
						y - drop * (0.962 * t * t + 0.038 * t) + (lip - 0.056 * across) * (1 - t),
						z + (outZ - z) * t + dz * (1 - t * 0.5) + bow * arc + fold * (arc + 0.31) - across * 0.239);
					tex.push(u, t);
					flowData.push(seed, speed, spread / width);
					if (i && k) {
						const b = p.length / 3 - 1;
						idx.push(b - tracks - 2, b - tracks - 1, b, b - tracks - 2, b, b - 1);
					}
				}
			}
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
	geometry.setAttribute('torrent', new THREE.Float32BufferAttribute(flowData, 3));
	geometry.setIndex(idx);
	geometry.computeVertexNormals();
	const flow = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
	const stream = attribute('torrent', 'vec3');
	const seed = stream.x, down = uv().y, speed = stream.y, span = stream.z;
	// v は水滴が棚から離れてからの経過時間に比例する。下に行くほど速く、落ち口で白濁する。
	const pulse = down.sub(time.mul(speed));
	// 泡の筋だけでなく水膜そのものに上から流れてくる皺を付ける。
	const u = uv().x;
	const phase = pulse.mul(15.73).add(seed.mul(32)).add(u.mul(7.36));
	const flutter = sin(phase).add(sin(phase.mul(1.89)).mul(0.54)).mul(down.mul(0.016).add(0.001));
	flow.positionNode = positionLocal.add(vec3(flutter, flutter.mul(0.62), sin(phase.mul(1.41)).mul(0.009)));
	const breadth = u.mul(span).add(seed);
	const surge = texture(maps.foam, vec2(breadth.mul(0.78).add(down.mul(0.074)), pulse.mul(0.47).add(seed)));
	const shear = u.add(surge.r.sub(0.5).mul(down.mul(0.65).add(0.13)));
	const foam = texture(maps.foam, vec2(shear.mul(span).mul(1.26).add(seed), pulse.mul(0.91).sub(seed)));
	const edge = float(1).sub(smoothstep(0.314, 0.497, abs(shear.sub(0.5))));
	const film = surge.g.mul(0.72).add(foam.r.mul(0.45)).add(span.mul(0.29)).sub(down.mul(0.236));
	const holes = smoothstep(0.201, 0.537, film);
	const impact = smoothstep(0.713, 1, down);
	const air = smoothstep(0.39, 0.91, surge.r.mul(0.38).add(foam.g.mul(0.64)).add(foam.b.mul(0.24)).add(impact.mul(0.16)));
	const caustic = pow(foam.a.mul(0.71).add(surge.a.mul(0.29)), 3).mul(air);
	const glint = caustic.mul(0.54).add(pow(air, 5).mul(foam.b).mul(0.61));
	const milk = air.mul(0.088).add(glint).add(impact.mul(foam.b).mul(0.31));
	flow.colorNode = mix(vec3(0.011, 0.026, 0.029), vec3(0.061, 0.12, 0.124), day)
		.add(mix(vec3(0.69, 0.85, 0.96), vec3(1.35, 1.43, 1.42), day).mul(milk));
	flow.opacityNode = edge.mul(holes).mul(air.mul(0.34).add(surge.g.mul(0.24)).add(0.32));
	flow.forceSinglePass = true;
	const mesh = new THREE.Mesh(geometry, flow);
	mesh.name = 'HATARIA / cascades';
	mesh.renderOrder = 3;
	root.add(mesh);

	// 三つの落ち口に、押し広げられながら消えていく気泡の輪を作る。
	// 一枚のメッシュにまとめて、静止した球状の泡を重ねずに境界をぼかす。
	const pool = [], surfaceUV = [], rings = [];
	for (const [, , , x, y, z, w] of stages) {
		const low = y < 0;
		for (let j = 0; j <= 6; j++) {
			const r = (j + 0.007) / 6.007;
			for (let k = 0; k <= 30; k++) {
				const angle = k * tau / 30;
				const offset = r * (1 + Math.sin(angle * 3.0 + x) * 0.11 + Math.sin(angle * 7.0 + z * 4) * 0.072);
				const dx = offset * Math.cos(angle) * w * (low ? 0.86 : 0.625);
				const dz = offset * Math.sin(angle) * w * (low ? 0.55 : 0.31) - dx * 0.22;
				const rise = (1 - r) ** 2 * R(0.018, 0.084);
				pool.push(x + dx + 0.046 * r, (low ? 0.008 : y + 0.047) + rise, z + dz + 0.039 * r);
				surfaceUV.push(offset * Math.cos(angle), offset * Math.sin(angle));
				const id = pool.length / 3 - 1;
				if (j && k) rings.push(id - 32, id - 31, id - 1, id - 1, id - 31, id);
			}
		}
	}
	const froth = new THREE.BufferGeometry();
	froth.setAttribute('position', new THREE.Float32BufferAttribute(pool, 3));
	froth.setAttribute('uv', new THREE.Float32BufferAttribute(surfaceUV, 2));
	froth.setIndex(rings);
	froth.computeVertexNormals();
	const foamLight = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
	const radius = length(uv());
	const eddy = texture(maps.foam, uv().mul(0.49).add(time.mul(0.091)));
	const whorl = texture(maps.foam, uv().mul(0.78).sub(vec2(0.046, 0.161).mul(time)).add(eddy.r.mul(0.183)));
	const outer = radius.add(eddy.g.sub(0.5).mul(0.35));
	const crest = sin(outer.mul(21).sub(time.mul(6.7))).mul(0.091);
	const rim = float(1).sub(smoothstep(0.04, 0.91, radius));
	const bubbles = smoothstep(0.44, 0.812, whorl.a.mul(0.37).add(whorl.b.mul(0.62)).add(crest).add(rim.mul(0.326)));
	foamLight.colorNode = mix(vec3(0.23, 0.31, 0.352), vec3(0.74, 0.83, 0.85), day).mul(eddy.r.add(0.46));
	foamLight.opacityNode = float(1).sub(smoothstep(0.5, 0.94, radius)).mul(bubbles.mul(0.84).add(rim.mul(0.13)));
	foamLight.forceSinglePass = true;
	const waterline = new THREE.Mesh(froth, foamLight);
	waterline.renderOrder = 4;
	waterline.name = 'HATARIA / whitewater';
	root.add(waterline);

	const drops = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	const pick = hash(instanceIndex), fraction = hash(instanceIndex.add(91));
	// 弾道の高さと滞空時間を同じ初速度から求める。打ち上がった粒は頂点で静止し再加速する。
	const duration = hash(instanceIndex.add(9)).mul(0.219).add(0.107);
	const t = fract(time.div(duration).add(hash(instanceIndex.add(63))));
	const size = pick.mul(0.0063).add(0.0031);
	const shelf = smoothstep(0.47, 0.48, fraction), upper = smoothstep(0.75, 0.76, fraction);
	const flight = t.mul(duration);
	const bx = pick.sub(0.5).mul(0.39);
	drops.positionNode = positionLocal.mul(size).add(vec3(
		bx.add(flight.mul(sin(pick.mul(32))).mul(0.77)).sub(shelf.mul(0.343)).sub(upper.mul(0.32)),
		flight.mul(duration.sub(flight)).mul(4.905).add(0.011).add(shelf.mul(0.57)).add(upper.mul(0.39)),
		flight.mul(hash(instanceIndex.add(81))).mul(0.94).sub(shelf.mul(0.228)).sub(upper.mul(0.173)).sub(bx.mul(0.22)),
	));
	drops.colorNode = vec3(0.48, 0.61, 0.68).mul(day.mul(0.58).add(0.83));
	drops.opacityNode = float(1).sub(smoothstep(0.68, 1, t)).mul(0.57);
	const mist = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), drops, 162);
	mist.renderOrder = 5;
	root.add(mist);
	return mist;
}

export function createTerrace({ scene, quality, reduceMotion, layout, closeup = false, mobile = false }) {
	const group = new THREE.Group();
	group.name = 'HATARIA terrace';
	scene.add(group);
	const time = uniform(0);
	const plantTime = uniform(0);
	const day = uniform(0);
	const glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
	const rng = createRng(415028);
	const transform = new THREE.Matrix4();
	const maps = gardenMaps();
	group.userData.sideView=closeup;
	group.userData.mobile = mobile;
	const garden = nursery(group, plantTime, day, glow, rng, maps, transform);
	const hall = terraces(group, glow, rng, garden, day, transform, maps);
	const facade = garden.finish();
	const near = new THREE.Group();
	group.add(near);
	near.userData.sideView=closeup;
	near.userData.mobile = mobile;
	const beds = nursery(near, plantTime, day, glow, rng, maps);
	gardenBeds(near, rng, beds, maps);
	const foliage = beds.finish();
	const fall = new THREE.Group();
	fall.name = 'HATARIA waterfall';
	near.add(fall);
	fall.position.set(-0.84 * 2.8, 0, -1.85 - 3.85 * 0.5);
	const mist = cascade(fall, time, day, rng, maps);
	function align({ rx, cz, rz }) {
		near.scale.set(rx / 2.8, 1, rz / 3.85);
		near.position.z = cz + 1.85 * near.scale.z;
	}
	align(layout);
	const outer = [];
	group.traverse(obj => { if (obj.name === 'HATARIA / perimeter') outer.push(obj); });
	function leaves(active) {
		// 小画面で重なって一枚に見える小葉は束ごとに面積を補い、風の位相と並びを維持する。
		// 表示中に葉を足したり抜いたりしない。寄りの視点と高画質は元の密度。
		const compact = mobile && !closeup && quality.pixelRatio < 0.9;
		const base = quality.pixelRatio <= 0.65 ? 0.4 : quality.pixelRatio < 0.9 ? (compact ? 0.59 : 0.7) : 1;
		const fraction = quality.particlesPlants == null ? base : THREE.MathUtils.clamp(quality.particlesPlants, 0.2, 1);
		facade(active ? fraction * 0.28 : fraction);
		foliage(active ? fraction * 0.18 : fraction, near.scale.x);
	}
	let disposed = false;
	return {
		group, hall,
		// 波で潰れる細部を省く。水面用の低解像度バッファにだけ適用。
		reflecting(active) {
			leaves(active);
			mist.visible = !active && !reduceMotion;
		},
		update(_dtMs, ctx, next = layout, trim = false) {
			align(next);
			// 振り返りで見える範囲の細部だけを送る。共用階の外壁は市街地側で維持する。
			hall.visible = !closeup && !trim;
			for (const obj of outer) obj.visible = !trim;
			day.value = ctx.sky.capsuleDay;
			reduceMotion = ctx.reduceMotion ?? reduceMotion;
			time.value = reduceMotion ? 0 : ctx.timeSec;
			if (quality.plantSway && !reduceMotion) plantTime.value = ctx.timeSec;
			glow.color.setScalar(0.23 + ctx.sky.cityLights * 2.12);
			mist.visible = !reduceMotion;
			mist.count = Math.floor(162 * Math.min(1, quality.particles));
			leaves(false);
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			scene.remove(group);
			maps.dispose();
			group.traverse(obj => {
				if (!obj.isMesh) return;
				if (obj.isInstancedMesh) obj.dispose();
				obj.geometry.dispose();
				obj.material.dispose();
			});
		},
	};
}
