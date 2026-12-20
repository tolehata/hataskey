/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from '../merge-static.js';
import { createRng } from '../../logic/rng.js';
import { deckMaps, deckMaterial } from './deck-materials.js';

const TAU = 2 * Math.PI;

function repeating(data, n) {
	const map = new THREE.DataTexture(data, n, n);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.magFilter = THREE.LinearFilter;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.anisotropy = 8;
	map.needsUpdate = true;
	return map;
}

// 一枚の水底全体に細かな砂利を敷く。目地や反復の境目は作らない。
function riverBed() {
	const random = createRng(938106);
	const n = 768;
	const data = new Uint8Array(n * n * 4);
	for (let i = 0; i < data.length; i += 4) {
		const sand = 54 + random() * 41;
		data[i] = sand * 0.81;
		data[i + 1] = sand;
		data[i + 2] = sand * 0.86;
		data[i + 3] = 255;
	}
	for (let k = 0; k < 56500; k++) {
		const cx = 7 + (n - 15) * random(), cy = 7 + (n - 15) * random();
		const rx = 1.1 + 4.1 * random() ** 3, ry = rx * (0.43 + random() * 0.57);
		const angle = random() * TAU, c = Math.cos(angle), s = Math.sin(angle);
		const value = 57 + random() * 134, green = 0.82 + random() * 0.27;
		for (let y = Math.floor(cy - rx); y < cy + rx; y++) {
			for (let x = Math.floor(cx - rx); x < cx + rx; x++) {
				const u = ((x - cx) * c + (y - cy) * s) / rx;
				const v = ((y - cy) * c - (x - cx) * s) / ry;
				const radius2 = u * u + v * v;
				if (radius2 > 1) continue;
				const l = Math.min(224, value * (1.04 - 0.58 * radius2 - 0.21 * (y - cy) / rx));
				const i = 4 * (x + y * n);
				data[i] = l * green;
				data[i + 1] = l;
				data[i + 2] = l * (1.62 - 0.79 * green);
			}
		}
	}
	const bedMap = repeating(data, n);
	bedMap.wrapS = bedMap.wrapT = THREE.ClampToEdgeWrapping;
	// 砂地は縁へ緩やかにせり上がる。中心は深く沈み、青緑色になる。
	const shape = new THREE.RingGeometry(0.0001, 1.002, 108, 26).rotateX(-Math.PI / 2);
	const points = shape.attributes.position;
	const colors = new THREE.BufferAttribute(new Float32Array(points.count * 3), 3);
	const shallow = new THREE.Color(0x758474), deep = new THREE.Color(0x153d3c), tint = new THREE.Color();
	for (let i = 0; i < points.count; i++) {
		const x = points.getX(i), z = points.getZ(i);
		const r = Math.hypot(x, z);
		const shoal = Math.sin(x * 7 + z * 13) * 0.042 + Math.sin(19 * x - 3 * z) * 0.052 + Math.sin(z * 35 + x * 22) * 0.027;
		const shelf = THREE.MathUtils.smoothstep(r, 0.73, 1);
		const transparency = THREE.MathUtils.smoothstep(r + shoal + 0.116 * z, 0.36, 1);
		points.setY(i, -0.522 + 0.472 * shelf + shoal * (1 - shelf) * 0.41);
		tint.copy(deep).lerp(shallow, transparency).multiplyScalar(0.53 + 0.37 * random());
		colors.setXYZ(i, tint.r, tint.g, tint.b);
	}
	shape.setAttribute('color', colors);
	shape.computeVertexNormals();
	const bottom = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, map: bedMap, roughness: 1 }));
	return { bottom, bedMap };
}

// 楕円の水際から矩形のデッキまで、池底の立ち上がりも含む一枚の床。
function buildSlab() {
	const sectors = 384;
	const rows = 14;
	const g = new THREE.BufferGeometry();
	const points = new THREE.BufferAttribute(new Float32Array((sectors + 1) * rows * 3), 3);
	const colors = new THREE.BufferAttribute(new Float32Array(points.count * 3), 3);
	const uv = new THREE.BufferAttribute(new Float32Array(points.count * 2), 2);
	const indices = [];
	for (let i = 0; i < sectors; i++) {
		for (let j = 0; j < rows - 1; j++) {
			const a = i * rows + j;
			indices.push(a, a + rows, a + 1, a + 1, a + rows, a + rows + 1);
		}
	}
	g.setAttribute('position', points);
	g.setAttribute('uv', uv);
	g.setAttribute('color', colors);
	g.setIndex(indices);
	function fit({ rx, rz, cz }) {
		const rng = createRng(16200);
		for (let i = 0; i <= sectors; i++) {
			const a = TAU * i / sectors;
			const c = Math.cos(a), s = Math.sin(a);
			const tide = 0.42 + 0.19 * Math.sin(a * 11 + Math.cos(23 * a)) + 0.145 * Math.sin(a * 31) + 0.198 * rng();
			const notch = 0.0038 * Math.sin(a * 86) + 0.0032 * Math.sin(a * 67) + 0.001 * Math.cos(a * 177);
			function at(row, x, y, z, tint, stain = 0) {
				const k = i * rows + row;
				points.setXYZ(k, x, y, z);
				uv.setXY(k, (x * 0.985 + z * 0.173) * 0.283, (z * 0.985 - x * 0.173 - y) * 0.283);
				const damp = tint * (1 - stain * tide * 0.88);
				colors.setXYZ(k, damp * (1 - stain * 0.23), damp, damp * (1 - stain * 0.38));
			}
			function ring(j, dr, y, tint, damp) {
				at(j, c * (rx + dr), y, cz + s * (rz + dr), tint, damp);
			}
			ring(0, 0, -0.09, 0.29, 0.59);
			ring(1, 0, 0.014 + notch, 0.48, 0.89);
			ring(2, 0.019 + notch, 0.043 + notch, 0.68, 0.7);
			ring(3, 0.045 + notch, 0.064 + notch, 0.78, 0.36);
			ring(4, 0.11, 0.08, 0.83, 0.17);
			ring(5, 0.23, 0.08, 0.76, 0.12);
			ring(6, 0.266 + notch * 0.33, 0.079, 0.57, 0.36);
			ring(7, 0.273, 0.0723, 0.19, 0.78);
			ring(8, 0.28, 0.078, 0.54, 0.52);
			ring(9, 0.307, 0.08, 0.69, 0.19);
			// 池の縁と、その向こうを通る散歩道で仕上げを分ける。
			const span = Math.min(7 / Math.abs(c), (s > 0 ? 6 - cz : 6.195 + cz) / Math.abs(s));
			const outerZ = Math.max(-6.195, cz + s * span);
			const innerStep = THREE.MathUtils.smoothstep(-s,0.68,1);
			ring(10, 0.47 - 0.11 * innerStep, 0.08, 0.71, 0.17);
			ring(11, 1.16 - 0.718 * innerStep, 0.08, 0.63, 0.28);
			at(12, c * span, 0.08, outerZ, 0.37);
			at(13, c * span, -0.65, outerZ - 0.008, 0.19);
		}
		points.needsUpdate = uv.needsUpdate = colors.needsUpdate = true;
		g.computeVertexNormals();
		g.computeBoundingSphere();
	}
	return { g, fit };
}

// 乾いた小葉と花片。通路の中央は掃き清め、風の弱い縁石や椅子脇に偏って溜める。
function leafLitter(group) {
	const shape = new THREE.PlaneGeometry(1, 1, 2, 5);
	const p = shape.attributes.position;
	const color = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i) * 2, t = p.getY(i) + 0.5;
		const arch = Math.pow(Math.sin(t * Math.PI), 0.81);
		const width = arch * (1.3 - t * 0.52) * (0.214 - 0.024 * (i % 2)) + 0.004;
		p.setXYZ(i, x * width + Math.sin(t * 4.7) * 0.065, 0.008 + (t - 0.4) ** 2 * 0.32 + Math.abs(x) * arch * 0.048, 0.5 - t);
		const vein = x === 0 ? 1.28 : 0.9 - 0.24 * Math.abs(x);
		color.setXYZ(i, vein * (1.06 - t * 0.33), vein * (0.94 - t * 0.39), vein * 0.72);
	}
	shape.setAttribute('color', color);
	shape.computeVertexNormals();
	const leaves = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({
		vertexColors: true, roughness: 0.77, side: THREE.DoubleSide,
	}), 200);
	const swatches = [0x684227, 0xd9a13a, 0x946726, 0x996324, 0x90843d, 0xaf6939, 0xb58f42, 0x645827];
	const dummy = new THREE.Object3D();
	const tint = new THREE.Color();
	group.add(leaves);
	return ({ rx, rz, cz }) => {
		const rng = createRng(318034);
		const piles = Array.from({ length: 25 }, (_, i) => [i < 14 ? rng() * 3.04 : rng() * TAU, 0.17 + rng() ** 2 * 0.91]);
		for (let i = 0; i < leaves.count; i++) {
			const [center, distance] = piles[i % piles.length];
			const a = center + (rng() - 0.5) * (i % 5 === 0 ? 0.44 : 0.167);
			const dr = Math.max(0.125, distance + (rng() - 0.5) * 0.41);
			const l = 0.018 + 0.089 * rng() ** 2;
			const z = cz + (rz + dr) * Math.sin(a);
			dummy.position.set((rx + dr) * Math.cos(a), z < -6.2 ? 0.172 : 0.0811, z);
			// 凪いだ入江の水際に溜まる小さな花片。石の上と同じ葉脈とカールを使う。
			if (i >= 184) {
				const t = i * 2.412;
				const r = 0.71 + (i % 7) * 0.034;
				dummy.position.set(rx * r * Math.cos(t), 0.0016, cz + rz * r * Math.sin(t));
			}
			dummy.rotation.y = a + 4.86 * rng();
			dummy.scale.set(l * (0.6 + 0.71 * rng()), l * (0.44 + 0.68 * rng()), l);
			dummy.updateMatrix();
			leaves.setMatrixAt(i, dummy.matrix);
			leaves.setColorAt(i, tint.setHex(swatches[Math.floor(rng() * swatches.length)]));
		}
		leaves.instanceMatrix.needsUpdate = leaves.instanceColor.needsUpdate = true;
		leaves.computeBoundingSphere();
	};
}

// 布のわずかな沈み、背や肘の傾き、縫い目の陰をモデルに焼いて6脚で共有する。
function chairGeometry(compact) {
	const pieces = [];
	const rng = createRng(76023);
	function piping(points, tint, width = 0.0042) {
		const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), compact ? 40 : 60, width, 4, true);
		const colors = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
		const base = new THREE.Color(tint).multiplyScalar(0.64);
		for (let i = 0; i < colors.count; i++) colors.setXYZ(i, base.r, base.g, base.b);
		geo.setAttribute('color', colors);
		pieces.push(geo);
	}
	function cushion(w, h, d, round, x, y, z, pitch, roll, tint) {
		const pillow = d < 0.29;
		const seated = !pillow && z > 0;
		const arm = w < 0.3;
		// 下枠と座面の下に隠れる芯は粗く、視線に触れる座面と背の皺に頂点を残す。
		const baseOnly = !pillow && !seated && !arm;
		// 縫い目の輪郭は別形状。小画面では目の届きにくい台座と奥行きの
		// 分割を先に控え、背の横皺と座面の丸みを残す。
		const g = compact
			? new THREE.BoxGeometry(2, 2, 2, arm ? 5 : baseOnly ? 7 : 14, pillow ? 12 : baseOnly ? 3 : 6, pillow ? 4 : baseOnly ? 6 : 11)
			: new THREE.BoxGeometry(2, 2, 2, arm ? 6 : baseOnly ? 12 : 18, pillow ? 14 : baseOnly ? 5 : 8, pillow ? 6 : baseOnly ? 10 : 15);
		const pos = g.attributes.position;
		const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
		const base = new THREE.Color(tint);
		const power = pillow ? 3.25 : arm ? 3.6 : 5.4;
		const tilt = new THREE.Euler(pitch, 0, roll, 'ZXY');
		const offset = new THREE.Vector3(x, y, z);
		// 縫い代に集まる引っ張り皺。片端から斜めに入り、綿のふくらみで浅くなる。
		const tucks = Array.from({ length: 9 }, (_, j) => ({
			u: (j - 4) / 5 + (rng() - 0.5) * 0.116,
			slope: rng() * 0.54 - 0.27, depth: 0.58 + 0.52 * rng(),
			width: 0.043 + rng() * 0.049, length: 0.19 + rng() * 0.64,
		}));
		function creaseAt(along, inward) {
			let fold = 0;
			for (const tuck of tucks) {
				if (inward > tuck.length) continue;
				const r = (along - tuck.u - inward * (tuck.slope + tuck.u * 0.13)) / tuck.width;
				if (Math.abs(r) > 2.5) continue;
				const profile = Math.exp(-r * r * 1.84) - 0.37 * Math.exp(-r * r * 0.38);
				fold += profile * tuck.depth * (1 - THREE.MathUtils.smoothstep(inward, 0, tuck.length));
			}
			return fold;
		}
		function shape(u, up, v) {
			const scale = Math.pow(Math.abs(u) ** power + Math.abs(up) ** power + Math.abs(v) ** power, -1 / power);
			const a = u * scale, b = up * scale, c = v * scale;
			const seat = (1 - a * a) * (1 - c * c);
			const wrinkle = creaseAt(a, 1 - Math.abs(pillow ? b : c));
			const pleat = creaseAt(c, 1 - Math.abs(arm ? b : a));
			let px = a * w * 0.5, py = b * h * 0.5, pz = c * d * 0.5;
			if (pillow) {
				const dent = creaseAt(-b, 1 - Math.abs(a));
				pz += 0.086 * a * a - c * (0.054 * wrinkle + 0.046 * dent + 0.008 * Math.cos(b * 5 + a * 4));
				py += b * (0.044 * a * a + Math.cos(a * 5 + c) * 0.012 - wrinkle * 0.019);
				px += a * (0.034 * b * b - dent * 0.017);
			} else if (arm) {
				py += 0.096 * c * c - 0.17 * c - 0.05 * b * c - b * pleat * 0.009;
				px += Math.sign(x) * (b * 0.034 - c * c * 0.061) - a * pleat * 0.023;
			} else {
				py -= (0.031 * seat + wrinkle * 0.027 + pleat * 0.023) * Math.max(0, b);
				pz -= 0.019 * c * creaseAt(-a, 0.73 - b);
				px -= 0.017 * a * creaseAt(c, 0.82 - b);
			}
			return new THREE.Vector3(px, py, pz).applyEuler(tilt).add(offset);
		}
		const shared = new Map();
		const tex = g.attributes.uv;
		const normals = g.attributes.normal;
		for (let i = 0; i < pos.count; i++) {
			const u = pos.getX(i), v = pos.getZ(i);
			const top = pos.getY(i);
			const p = shape(u, top, v);
			const crease = Math.max(0, creaseAt(u, 1 - Math.abs(pillow ? top : v)), creaseAt(v, 1 - Math.abs(arm ? top : u)));
			const occlusion = THREE.MathUtils.smoothstep(top, -1, 0.14);
			// 座面の奥と背当ての下端は、近くの布が遮る柔らかな接触影を焼き込む。
			const back = seated ? THREE.MathUtils.smoothstep(-v, -0.32, 0.43) :
				pillow ? 1 - THREE.MathUtils.smoothstep(top, -0.88, 0.031) : 0;
			const sides = seated ? THREE.MathUtils.smoothstep(Math.abs(u), 0.68, 1) : 0;
			const occluded = (1 - 0.42 * back) * (1 - 0.38 * sides);
			const light = (0.37 + 0.52 * occlusion + 0.119 * top + 0.07 * Math.cos(4.5 * v + u)) * (1 - 0.47 * crease) * occluded;
			colors.setXYZ(i, base.r * light, base.g * light, base.b * light);
			tex.setXY(i, tex.getX(i) * (normals.getX(i) ? d : w) * 1.43, tex.getY(i) * (normals.getY(i) ? d : h) * 1.43);
			if (Math.abs(u) + Math.abs(v) + Math.abs(top) >= 2) {
				const key = [u, top, v].map(x0 => Math.round(x0 * 1000)).join(',');
				if (!shared.has(key)) shared.set(key, []);
				shared.get(key).push(i);
			}
			pos.setXYZ(i, p.x, p.y, p.z);
		}
		g.computeVertexNormals();
		// 布の裁ち目でテクスチャ座標は分けても、丸い角を通る陰影はつなげる。
		const blended = new THREE.Vector3(), temp = new THREE.Vector3();
		for (const ids of shared.values()) {
			if (ids.length === 1) continue;
			blended.setScalar(0);
			for (const id of ids) blended.add(temp.fromBufferAttribute(normals, id));
			blended.normalize();
			for (const id of ids) normals.setXYZ(id, blended.x, blended.y, blended.z);
		}
		g.setAttribute('color', colors);
		pieces.push(g);
		const seam = [];
		for (let i = 0; i < 128; i++) {
			const a = i * TAU / 128;
			const sx = Math.cos(a), sz = Math.sin(a);
			const r = Math.max(Math.abs(sx), Math.abs(sz));
			seam.push(pillow ? shape(sx / r, sz / r, 0.075) : shape(sx / r, 0.62, sz / r));
		}
		piping(seam, tint, round * 0.053);
	}
	cushion(1.04, 0.115, 0.93, 0.055, 0, 0.065, 0, 0, 0, 0x533827);
	cushion(1.19, 0.363, 1.108, 0.11, 0, 0.23, 0, 0, 0, 0xc2ad95);
	cushion(0.94, 0.193, 0.91, 0.086, 0, 0.424, 0.105, -0.064, 0, 0xe8d7be);
	cushion(1.16, 0.731, 0.27, 0.117, 0, 0.544, -0.425, -0.27, 0, 0xccb79e);
	for (const side of [-1, 1]) cushion(0.207, 0.379, 0.965, 0.088, side * 0.508, 0.452, -0.028, 0.026, side * -0.057, 0xd6c1a8);
	cushion(0.704, 0.483, 0.232, 0.11, -0.066, 0.716, -0.198, -0.385, 0.092, 0xb9b2a2);
	cushion(0.515, 0.293, 0.184, 0.08, 0.085, 0.602, 0.012, -0.383, -0.119, 0x8b7853);
	const merged = mergeGeometries(pieces);
	for (const g of pieces) g.dispose();
	return merged;
}

// 膝掛けは座面の稜線を越えて垂れる。縦の折り目は裾ほど深く、織り模様は布と一緒に曲がる。
function knittedThrow(fabric) {
	const root = new THREE.Group();
	const cloth = deckMaterial(fabric, { color: 0xbaa389, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.16, 1.16), vertexColors: true, roughness: 0.95 });
	const geo = new THREE.PlaneGeometry(1, 1, 69, 53);
	const p = geo.attributes.position;
	const color = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
	const path = new THREE.CatmullRomCurve3([
		[0.111, 0.579, 0.126], [0.142, 0.539, 0.301], [0.173, 0.554, 0.435],
		[0.189, 0.538, 0.543], [0.203, 0.487, 0.591], [0.212, 0.416, 0.606],
		[0.22, 0.268, 0.604], [0.224, 0.122, 0.615],
	].map(v => new THREE.Vector3(...v)));
	const bell = x => Math.exp(-x * x);
	function thread(s, t) {
		const v = path.getPointAt(t);
		const fall = THREE.MathUtils.smoothstep(t, 0.438, 0.63);
		const pinch = s + 0.126 * (t - 0.5) + Math.sin(3 * t - 2.1 * s) * 0.061;
		const rolled = 0.027 * bell((pinch - 0.13) / 0.084);
		const ridge = 0.022 * bell((pinch - 0.64) / 0.103) - 0.011 * bell((pinch - 0.74) / 0.057);
		const lift = 0.004 + rolled + ridge + 0.006 * Math.sin(s * 13 - 3.81 * t);
		v.x += (s - 0.5) * (0.388 - 0.05 * t) + 0.009 * Math.sin(7 * t + 3 * s);
		v.y += lift * (1 - fall) + t * t * (0.078 * s - 0.037 + 0.011 * Math.sin(s * 9));
		v.z += lift * fall + 0.013 * Math.sin(5.01 * s) * (1 - fall);
		return v;
	}
	for (let i = 0; i < p.count; i++) {
		const s = geo.attributes.uv.getX(i);
		const t = 1 - geo.attributes.uv.getY(i);
		const v = thread(s, t);
		p.setXYZ(i, v.x, v.y, v.z);
		geo.attributes.uv.setXY(i, s * 0.62, t * 1.3);
		const stripe = t > 0.925 && t < 0.96 || t > 0.884 && t < 0.906;
		const value = stripe ? 0.59 : 0.96 - 0.21 * bell((s - 0.754 + 0.1 * t) / 0.056);
		color.setXYZ(i, value, value, value);
	}
	geo.setAttribute('color', color);
	geo.computeVertexNormals();
	root.add(new THREE.Mesh(geo, cloth));
	const wool = new THREE.MeshStandardMaterial({ color: 0xac9474, roughness: 1 });
	for (const s of [0, 1]) {
		const edge = Array.from({ length: 44 }, (_, i) => thread(s, i / 43));
		root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 60, 0.0036, 5), wool));
	}
	const tassels = createRng(740);
	for (let i = 0; i < 25; i++) {
		const top = thread(i / 24, 1);
		const end = top.clone().add(new THREE.Vector3((tassels() - 0.5) * 0.023, -0.041 - 0.029 * tassels(), 0.009));
		const middle = top.clone().lerp(end, 0.39);
		for (const side of [-1, 1]) {
			const cord = new THREE.CatmullRomCurve3([top, middle.clone().add(new THREE.Vector3(0.003 * side, 0, 0.002)), end.clone().add(new THREE.Vector3(0.002 * side, 0, -0.003 * side))]);
			root.add(new THREE.Mesh(new THREE.TubeGeometry(cord, 5, 0.0021, 4), wool));
		}
	}
	mergeStatic(root);
	return root;
}

// 足元の輪郭に沿う濃い接地影と、その外側へ長くにじむ弱い影を重ねる。
function contactMaterial(round) {
	const n = 128;
	const data = new Uint8Array(n * n * 4);
	for (let i = 0; i < n * n; i++) {
		const x = ((i % n) + 0.5) / n * 2 - 1;
		const y = (Math.floor(i / n) + 0.5) / n * 2 - 1;
		const r = round ? Math.hypot(x, y) : (x ** 4 + y ** 4) ** 0.25;
		const core = 1 - THREE.MathUtils.smoothstep(r, 0.45, 0.625);
		const falloff = 1 - THREE.MathUtils.smoothstep(r, 0.48, 0.946);
		const value = Math.round((0.62 * core + 0.38 * falloff) * 255);
		data.fill(value, i * 4, i * 4 + 4);
	}
	const alpha = new THREE.DataTexture(data, n, n);
	alpha.magFilter = alpha.minFilter = THREE.LinearFilter;
	alpha.needsUpdate = true;
	return new THREE.MeshBasicMaterial({
		color: 0x0c0805, transparent: true, opacity: 0.98, depthWrite: false,
		alphaMap: alpha, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
	});
}

export function createDeck(scene, compact = false, prepared = null, lights = null) {
	const group = new THREE.Group();
	scene.add(group);
	const tiles = deckMaps('tiles', prepared);
	const fabric = deckMaps('fabric', prepared);
	const metal = deckMaps('metal', prepared);
	const stoneware = deckMaps('stoneware', prepared);
	const stone = deckMaterial(tiles, { normalScale: new THREE.Vector2(0.84, 0.84), color: 0xb4aa9b, vertexColors: true });
	const slab = buildSlab();
	group.add(new THREE.Mesh(slab.g, stone));
	const path = new THREE.Mesh(new THREE.BoxGeometry(14,0.22,1.83), deckMaterial(tiles, { roughness: 0.91, color: 0x897968 }));
	// 通路の石材はデッキと同じ実寸の目地に合わせる。
	const uv = path.geometry.attributes.uv;
	const position = path.geometry.attributes.position;
	for(let i=0;i<uv.count;i++){
		const x=position.getX(i), z=position.getZ(i);
		uv.setXY(i,x*0.29+0.16,(z-position.getY(i))*0.29+0.33);
	}
	path.position.set(0,0.061,-7.105);
	group.add(path);
	const fitLeaves = leafLitter(group);
	const { bottom, bedMap } = riverBed();
	group.add(bottom);
	const rng = createRng(72578);
	const gravel = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.98 }), 935);
	const dummy = new THREE.Object3D();
	for (let i = 0; i < gravel.count; i++) {
		const a = rng() * TAU;
		const r = 0.982 - rng() ** 2.55 * 0.96;
		const size = 0.012 + rng() ** 3 * 0.068;
		const shelf = THREE.MathUtils.smoothstep(r, 0.73, 1);
		dummy.position.set(Math.sin(a) * r, -0.511 + 0.474 * shelf + (rng() - 0.5) * 0.026, Math.cos(a) * r);
		dummy.scale.set(size * 0.31, size * 0.43, size * 0.176);
		dummy.rotation.set(0, a, 0);
		dummy.updateMatrix();
		gravel.setMatrixAt(i, dummy.matrix);
		gravel.setColorAt(i, new THREE.Color().setHSL(0.064 + 0.38 * rng(), 0.156, 0.016 + 0.131 * rng() ** 2));
	}
	gravel.name = 'HATARIA / river gravel';
	group.add(gravel);

	const upholstery = [0xfff6e9, 0xf5fbff, 0xb2bfc7, 0xede1c9, 0xe8c5b1, 0xb3ccc4].map(c => new THREE.Color(c));
	const seats = new THREE.InstancedMesh(chairGeometry(compact), deckMaterial(fabric, { vertexColors: true, roughness: 0.95, sheen: 0.23, sheenColor: 0xe9d4ad, sheenRoughness: 0.86 }, true), 6);
	const chairs = new THREE.Group();
	scene.add(chairs);
	seats.name = 'HATARIA / seats';
	chairs.add(seats);
	const blanket = knittedThrow(fabric);
	chairs.add(blanket);
	const anchors = Array.from({ length: 6 }, () => new THREE.Vector3());
	const chairContact = contactMaterial(false);
	const tableContact = contactMaterial(true);
	const shadow = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.23, 2.02).rotateX(-Math.PI / 2), chairContact, 6);
	shadow.renderOrder = 1;
	group.add(shadow);
	const lantern = new THREE.MeshBasicMaterial({ color: 0xffcf8f, vertexColors: true });
	const lampBase = deckMaterial(metal, { color: 0x765b40, metalness: 0.52, roughness: 0.55 });
	const bronze = deckMaterial(metal, { color: 0xd19d59, metalness: 0.7, roughness: 0.44 });
	const plinth = deckMaterial(stoneware, { color: 0x8d7e6c, roughness: 0.87 });
	const glass = new THREE.MeshStandardMaterial({ color: 0xffddae, emissive: 0x4e2f0e, roughness: 0.18, metalness: 0.18, transparent: true, opacity: 0.19, depthWrite: false });
	const lamps = [-1, 1].map(side => {
		const stand = new THREE.Group();
		chairs.add(stand);
		const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.035, 1.035).rotateX(-Math.PI / 2), tableContact);
		contact.renderOrder = 1;
		group.add(contact);
		function disc(r, h, y, mat, base = r, x = 0, z = 0) {
			const segments = r < 0.012 ? 8 : r < 0.05 ? 18 : 44;
			const item = new THREE.Mesh(new THREE.CylinderGeometry(r, base, h, segments), mat);
			item.position.set(x, y, z);
			stand.add(item);
		}
		// 石の天板の丸面、真鍮の細い象嵌、厚みのある灯具の袴。
		function turn(profile, mat) {
			const curve = profile.map(([r, h]) => new THREE.Vector2(r, h));
			const shell = new THREE.LatheGeometry(curve, mat === plinth ? 56 : 32);
			if (mat === lantern) {
				const position = shell.attributes.position;
				const color = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
				for (let i = 0; i < position.count; i++) {
					const height = position.getY(i);
					const core = Math.exp(-((height - 0.613) ** 2) * 394);
					const rib = Math.cos(16 * Math.atan2(position.getX(i), position.getZ(i)));
					const gain = 0.33 + core * (0.73 + 0.047 * rib);
					color.setXYZ(i, gain, gain * (0.56 + 0.52 * core), gain * (0.27 + 0.74 * core));
				}
				shell.setAttribute('color', color);
			}
			stand.add(new THREE.Mesh(shell, mat));
		}
		turn([[0.236, 0.004], [0.245, 0.014], [0.251, 0.036], [0.259, 0.388], [0.258, 0.406], [0.249, 0.421]], plinth);
		disc(0.25, 0.011, 0.426, lampBase);
		disc(0.254, 0.0032, 0.429, bronze);
		turn([[0.244, 0.429], [0.258, 0.432], [0.265, 0.44], [0.266, 0.451], [0.262, 0.46], [0.254, 0.4635]], plinth);
		disc(0.254, 0.005, 0.461, plinth);
		turn([[0.115, 0.463], [0.118, 0.466], [0.118, 0.472], [0.108, 0.476], [0.103, 0.484], [0.045, 0.485]], lampBase);
		disc(0.101, 0.004, 0.485, bronze);
		disc(0.064, 0.01, 0.491, lampBase);
		turn([[0.032, 0.493], [0.037, 0.509], [0.039, 0.541], [0.039, 0.567], [0.041, 0.602],
			[0.042, 0.628], [0.04, 0.65], [0.034, 0.67]], lantern);
		disc(0.078, 0.188, 0.581, glass);
		for (let i = 0; i < 4; i++) {
			const a = TAU * (i + 0.33) / 4;
			disc(0.0051, 0.201, 0.585, lampBase, 0.0059, Math.sin(a) * 0.086, Math.cos(a) * 0.086);
		}
		disc(0.08, 0.004, 0.501, bronze);
		disc(0.079, 0.004, 0.658, lampBase);
		disc(0.084, 0.008, 0.669, bronze);
		turn([[0.077, 0.667], [0.114, 0.671], [0.12, 0.675], [0.12, 0.679], [0.091, 0.688], [0.053, 0.708], [0.049, 0.716], [0.026, 0.717]], lampBase);
		disc(0.047, 0.004, 0.716, bronze);
		disc(0.021, 0.014, 0.726, lampBase, 0.034);
		const handle = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0027, 8, 32), bronze);
		handle.position.y = 0.753;
		stand.add(handle);
		// 小さな革表紙の手帳。圧縮した紙の小口を表紙よりわずかに奥へ引く。
		for (const [level, w, h, d, mat] of [
			[0.466, 0.098, 0.004, 0.154, lampBase], [0.476, 0.093, 0.016, 0.147, plinth],
			[0.486, 0.098, 0.004, 0.154, lampBase], [0.4884, 0.016, 0.001, 0.004, bronze],
		]) {
			const book = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, 0.0018), mat);
			book.position.set(-side * 0.161, level, 0.02);
			book.rotation.y = side * 0.34;
			stand.add(book);
		}
		const light = new THREE.PointLight(0xffb363, 1, 3.07);
		light.position.y = 0.597;
		(lights ?? stand).add(light);
		mergeStatic(stand);
		return { stand, side, light, contact };
	});
	let previousMask = -1, previousRadius = -1;
	function update(ctx, layout, people) {
		const { rx, rz, cz } = layout;
		const mask = people.reduce((bits, p, i) => p ? bits | (1 << i) : bits, 3);
		const night = 1 - ctx.sky.capsuleDay;
		const rain = ctx.weather.kind.startsWith('rain') ? ctx.weather.intensity : 0;
		stone.roughness = 0.97 - 0.19 * rain - 0.095 * night;
		lantern.color.setHex(0xffc575).multiplyScalar(0.68 + night * 3.56);
		for (const { light, stand, side, contact } of lamps) {
			stand.position.set(side * (rx + 0.037), 0.075, side === 1 ? 0.514 : 0.441);
			contact.position.set(stand.position.x, 0.081, stand.position.z);
			if (lights) light.position.set(stand.position.x, stand.position.y + 0.597, stand.position.z);
			light.intensity = 1.36 * night;
		}
		if (mask === previousMask && rx === previousRadius) return;
		previousRadius = rx;
		previousMask = mask;
		slab.fit(layout);
		fitLeaves(layout);
		bottom.position.set(0, 0, cz);
		bottom.scale.set(rx, 1, rz);
		gravel.scale.set(rx, 1, rz);
		gravel.position.z = cz;
		let count = 0;
		for (let i = 0; i < 6; i++) {
			if (!(mask & (1 << i))) continue;
			const side = i % 2 ? 1 : -1;
			const row = i >> 1;
			const z = [-0.84, -2.49, -4.45][row] + side * 0.106;
			const edge = rx * Math.sqrt(1 - ((z - cz) / rz) ** 2);
			const x = side * (edge + 0.57 + row * 0.075);
			dummy.position.set(x, 0.073, z);
			dummy.rotation.set(0, -side * (1.098 - row * 0.36) + 0.038, 0);
			dummy.scale.setScalar(rx < 1.55 ? 0.86 : 1);
			dummy.updateMatrix();
			if (i === 0) {
				blanket.position.copy(dummy.position);
				blanket.quaternion.copy(dummy.quaternion);
				blanket.scale.copy(dummy.scale);
			}
			seats.setMatrixAt(count, dummy.matrix);
			seats.setColorAt(count, upholstery[i]);
			dummy.position.y = 0.081;
			dummy.updateMatrix();
			shadow.setMatrixAt(count, dummy.matrix);
			anchors[i].set(x * (row === 0 ? 0.83 : 0.92), 1.13 + row * 0.17, z);
			count++;
		}
		seats.instanceColor.needsUpdate = true;
		for (const mesh of [seats, shadow]) {
			mesh.count = count;
			mesh.instanceMatrix.needsUpdate = true;
			mesh.computeBoundingSphere();
		}
	}
	return {
		group, chairs,
		setCompact(next) {
			if (compact === next) return;
			const previous = seats.geometry;
			seats.geometry = chairGeometry(next);
			seats.computeBoundingSphere();
			compact = next;
			previous.dispose();
		},
		reflecting(active) {
			seats.visible = !active;
			blanket.visible = !active;
		},
		update,
		anchor: (i, target) => target.copy(anchors[i]),
		dispose() {
			for (const maps of [tiles, fabric, metal, stoneware]) {
				for (const tex of Object.values(maps)) tex.dispose();
			}
			if (lights) for (const { light } of lamps) lights.remove(light);
			bedMap.dispose();
			chairContact.alphaMap.dispose();
			tableContact.alphaMap.dispose();
			const materials = new Set();
			for (const root of [group, chairs]) {
				root.removeFromParent();
				root.traverse(obj => {
					if (!obj.isMesh) return;
					if (obj.isInstancedMesh) obj.dispose();
					obj.geometry.dispose();
					materials.add(obj.material);
				});
			}
			for (const material of materials) material.dispose();
		},
	};
}
