/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 犬の鼻先は +X。距離はルートのローカル単位。路面は y=0。
import * as THREE from 'three/webgpu';

const P = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const C = hex => new THREE.Color(hex);
const tau = Math.PI * 2;
const { sin, cos, sqrt, abs, atan2 } = Math;
const clamp = x => Math.min(1, Math.max(0, x));
const smooth = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = (a, b, f) => a + (b - a) * f;
const tone = (a, b, f) => C(a).lerp(C(b), clamp(f));
const red = 0xc8672b, gold = 0xe79b50, sable = 0x6e402a, cream = 0xf2dfc0, ivory = 0xfff2da;
const gum = 0x3d201e, black = 0x211c1b;

// 密な下毛の上に細い差し毛を重ねる。明度と凹凸を分け、背筋から腹側へ毛束が流れるようにする。
function* guardHairs(random) {
	const n = 384;
	const dye = new Uint8Array(n * n * 4), height = new Uint8Array(n * n);
	const shade = new Float32Array(n * n), fiber = new Float32Array(shade.length);
	const byte = x => Math.min(255, Math.max(0, Math.round(x)));
	for (let layer = 0; layer < 2; layer++) {
		for (let i = 0; i < (layer ? 24500 : 39600); i++) {
			if (i && (i & 4095) === 0) yield;
			const x = random() * n, y = random() * n;
			const drift = 4.2 * sin(x * tau / 128) + 2.6 * sin((x + y) * tau / 96) + random() * 3 - 1.5;
			const length = Math.floor((layer ? 12 : 4) + random() * (layer ? 25 : 10));
			const light = random() * 36 - 15;
			const sway = sin(y * 7.92);
			for (let j = 0; j < length; j++) {
				const t = j / length;
				const u = x + drift * t * (0.34 + t * 0.66) + t * 0.8 * sway;
				const v = Math.floor(y - j + n) % n;
				const offset = Math.floor(u), f = u - offset;
				const k = v * n + (offset + n) % n;
				const adj = v * n + (offset + n + 1) % n;
				const lift = sin(Math.PI * t);
				const value = (light - (layer ? 16 * t * t : 0)) * lift;
				shade[k] += value * (1 - f);
				shade[adj] += value * f;
				fiber[k] += lift * (1 - f);
				fiber[adj] += lift * f;
			}
		}
	}
	for (let i = 0; i < shade.length; i++) {
		if ((i & 32767) === 0) yield;
		const k = i * 4;
		const warmth = 8 * sin((i % n) * tau / 96 + 0.21 * sin(i * tau / (n * 64)));
		const v = 205 + random() * 17 + shade[i] * 1.74;
		dye[k] = byte(v + 7);
		dye[k + 1] = byte(v + warmth * 0.5);
		dye[k + 2] = byte(v - warmth);
		dye[k + 3] = 255;
		height[i] = byte(49 + fiber[i] * 21 + random() * 12);
	}
	function tile(pixels, format) {
		const map = new THREE.DataTexture(pixels, n, n, format);
		map.magFilter = THREE.LinearFilter;
		map.minFilter = THREE.LinearMipmapLinearFilter;
		map.wrapS = map.wrapT = THREE.RepeatWrapping;
		map.generateMipmaps = true;
		map.anisotropy = 4;
		map.needsUpdate = true;
		return map;
	}
	// 凹凸のサンプルは赤成分だけを読む。
	return { map: tile(dye, THREE.RGBAFormat), relief: tile(height, THREE.RedFormat) };
}

// 体表は静的なバッファに一度だけ書く。毎フレーム動かすのは3つの材質で共有する関節だけ。
function skin(root, name, material) {
	const rest = [], colors = [], uv = [], tri = [], joints = [], weights = [];
	const soft = [], joins = [];
	function vertex(p, color, u, v, joint) {
		const i = rest.length / 3;
		rest.push(p.x, p.y, p.z);
		colors.push(color.r, color.g, color.b);
		uv.push(u, v);
		joints.push(joint.first, joint.second ?? 0, 0, 0);
		weights.push(1 - (joint.weight ?? 0), joint.weight ?? 0, 0, 0);
		return i;
	}
	function ring(n, rows, sample) {
		const base = rest.length / 3;
		for (let j = 0; j <= rows; j++) {
			joins.push([base + j * (n + 1), n]);
			for (let i = 0; i <= n; i++) {
				sample(i / n, j / rows);
				if (i && j) {
					const k = base + j * (n + 1) + i;
					tri.push(k - n - 2, k - n - 1, k - 1, k - 1, k - n - 1, k);
				}
			}
		}
	}
	function build(skeleton) {
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute(rest, 3));
		geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
		geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
		geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
		geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
		geo.setIndex(tri);
		geo.computeVertexNormals();
		const normal = P(), tmp = P(), n = geo.attributes.normal;
		for (const [start, count] of joins) {
			normal.fromBufferAttribute(n, start).add(tmp.fromBufferAttribute(n, start + count)).normalize();
			n.setXYZ(start, normal.x, normal.y, normal.z);
			n.setXYZ(start + count, normal.x, normal.y, normal.z);
		}
		for (const [index, target, weight] of soft) {
			normal.fromBufferAttribute(n, index).lerp(target, weight).normalize();
			n.setXYZ(index, normal.x, normal.y, normal.z);
		}
		const mesh = new THREE.SkinnedMesh(geo, material);
		mesh.boundingSphere = new THREE.Sphere(P(0.06, 0.33), 0.79);
		mesh.name = name;
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		mesh.bind(skeleton, new THREE.Matrix4());
		root.add(mesh);
		return mesh;
	}
	return {
		vertex, ring, build,
		soften(i, n, w) { soft.push([i, n, w]); },
		hair(i, n) {
			tri.push(i, i + 1, i + 2);
			for (let j = i; j < i + 3; j++) soft.push([j, n, 1]);
		},
	};
}

// 二節の長さから前肢の肘は後ろ、後肢の膝は前に折る。
function bend(a, b, upper, lower, sign) {
	const dx = b.x - a.x, dy = b.y - a.y;
	const len = Math.hypot(dx, dy);
	const advance = (upper * upper - lower * lower + len * len) / (2 * len);
	const across = sqrt(Math.max(0, upper * upper - advance * advance)) * sign;
	return P(a.x + (dx * advance - dy * across) / len, a.y + (dy * advance + dx * across) / len, mix(a.z, b.z, 0.49));
}

// 途中で止まってもテクスチャはまだ作らない。最後の段で同じ乱数列から骨格まで仕上げる。
export function* buildDog(coatMaterial=options=>new THREE.MeshStandardMaterial(options), close=true) {
	const root = new THREE.Group();
	root.name = 'Akashiba';
	const collar = P();
	let seed = 91527;
	const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	const hair = yield* guardHairs(random);
	const fur = skin(root, 'Shiba / double coat', coatMaterial({
		map: hair.map, bumpMap: hair.relief, bumpScale: 0.00046, vertexColors: true, roughness: 0.87, side: THREE.DoubleSide,
	}));
	const gloss = skin(root, 'Shiba / eyes and nose', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.19, side: THREE.DoubleSide }));
	const detail = skin(root, 'Shiba / leather and pads', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.61, side: THREE.DoubleSide }));
	const bones = [];
	function bone() {
		const node = new THREE.Bone();
		node.matrixAutoUpdate = false;
		node.matrix.first = bones.length;
		root.add(node);
		bones.push(node);
		return node.matrix;
	}
	const hip = bone(), shoulder = bone(), neck = bone(), head = bone(), tail = bone(), plume = bone(), jaw = bone();
	const ears = [bone(), bone()], eyes = [bone(), bone()], gaze = [bone(), bone()];
	const tongue = bone(), medallion = bone();
	function blend(a, b, t) {
		if (t <= 0) return a;
		if (t >= 1) return b;
		return { first: a.first, second: b.first, weight: t };
	}
	// 断面は中心と上下・左右の半径で指定し、曲線補間で滑らかにつなぐ。
	function sweep(batch, knots, sides, steps, joint, color, fluff = 0, seam = null) {
		if (!close) {
			sides = Math.max(6, Math.round(sides * 0.39) * 2);
			steps = Math.max(1, Math.round(steps * 0.69));
		}
		const centers = knots.map(([x, y, z]) => P(x, y, z));
		const path = new THREE.CatmullRomCurve3(centers, false, 'catmullrom', 0.46);
		const profile = new THREE.CatmullRomCurve3(knots.map(k => P(k[3], k[4], k[5] ?? 0)), false, 'catmullrom', 0.42);
		const rows = (knots.length - 1) * steps;
		let axis, at, radius, tangent, lateral, matrix;
		const hairs = [];
		batch.ring(sides, rows, (u, t) => {
			if (u === 0) {
				at = path.getPoint(t);
				tangent = path.getTangent(t);
				radius = profile.getPoint(t);
				if (knots[0].length > 5) tangent.set(cos(radius.z), sin(radius.z), 0);
				axis = P(-tangent.y, tangent.x, 0).normalize();
				lateral = tangent.clone().cross(axis);
				matrix = typeof joint === 'function' ? joint(t, at) : joint;
			}
			const a = u * tau, up = cos(a), side = sin(a);
			const point = at.clone().addScaledVector(axis, up * Math.max(0.00006, radius.x)).addScaledVector(lateral, side * Math.max(0.00006, radius.y));
			const shade = typeof color === 'function' ? color(t, up, side, point) : C(color);
			if (batch === fur) {
				const ripple = 0.025 * sin(16 * a + 14 * t) + 0.036 * sin(4 * a + 11 * t);
				shade.multiplyScalar(1 + ripple + 0.045 * (random() - 0.5));
			}
			const index = batch.vertex(point, shade, u * 2 + 0.025 * sin(17 * t + 3 * a), t * 1.6, matrix);
			const normal = axis.clone().multiplyScalar(up).addScaledVector(lateral, side);
			if (seam) seam(t, point, index, normal);
			const flow = typeof fluff === 'function' ? fluff(t, up, point) : fluff;
			const length = abs(flow);
			if (length && u < 1 && t > 0.04 && t < 0.98) {
				const strand = normal.clone().cross(tangent);
				// 短毛は地肌の繊維マップに任せ、輪郭から出る毛だけを細く寝かせる。
				const n = length > 0.012 ? (close ? 4 : 3) : length > 0.008 ? 2 : (length > 0.0045 ? 1 : 0);
				for (let k = 0; k < n; k++) {
					const fine = k % 3 !== 0;
					const len = length * (fine ? 0.84 + random() * 0.7 : 0.79 + random() * 0.22);
					const across = strand.clone().multiplyScalar(length * (fine ? 0.022 : 0.061) * (random() + 0.68));
					if (flow < 0) across.negate();
					const start = point.clone().addScaledVector(normal, -0.00154)
						.addScaledVector(strand, (random() - 0.5) * Math.min(0.018, length * 1.11))
						.addScaledVector(tangent, (random() - 0.5) * length * 0.61);
					const tip = start.clone().addScaledVector(tangent, flow < 0 ? len : -len).addScaledVector(normal, len * (0.21 + random() * 0.267));
					tip.y -= 0.21 * len;
					tip.addScaledVector(strand, (random() - 0.5) * len * 0.32);
					const tuft = normal.clone().addScaledVector(tangent, -0.088).addScaledVector(strand, 0.33 * (random() - 0.5)).normalize();
					hairs.push([start, tip, across, shade, matrix, tuft]);
				}
			}
		});
		for (const [p, tip, offset, tint, m, normal] of hairs) {
			const u = random(), v = random();
			const index = batch.vertex(p.clone().sub(offset), tint, u, v, m);
			batch.vertex(p.clone().add(offset), tint, u + 0.013, v, m);
			const fleck = random();
			const endColor = fleck < 0.18 && tint.g < 0.52 ? tint.clone().lerp(C(sable), 0.31)
				: tint.clone().multiplyScalar(0.93 + fleck * 0.25);
			batch.vertex(tip, endColor, u + 0.006, v + 0.053, m);
			batch.hair(index, normal);
		}
	}

	function oval(batch, joint, tint, x, y, z, rx, ry, rz, pitch = 0, yaw = 0, n = 10) {
		const rot = new THREE.Euler(0, yaw, pitch, 'YXZ');
		batch.ring(n, Math.max(4, Math.floor(n * 0.6)), (u, t) => {
			const a = tau * u, b = Math.PI * (t - 0.5);
			const q = P(rx * sin(b), ry * cos(b) * cos(a), rz * cos(b) * sin(a)).applyEuler(rot);
			q.x += x; q.y += y; q.z += z;
			batch.vertex(q, C(tint), u, t, joint);
		});
	}
	// 瞼・口角・ひげなど体軸とは異なる方向へ曲がる細部。
	function line(batch, joint, points, radius, color, steps = 8, sides = 5) {
		const path = new THREE.CatmullRomCurve3(points);
		let center, axis, other;
		batch.ring(sides, steps, (u, t) => {
			if (!u) {
				const tangent = path.getTangent(t);
				center = path.getPoint(t);
				axis ??= abs(tangent.y) < 0.9 ? P(0, 1) : P(1, 0);
				axis.projectOnPlane(tangent).normalize();
				other = tangent.cross(axis);
			}
			const r = radius * (0.169 + 0.831 * sin(Math.PI * t) ** 0.61);
			const point = center.clone().addScaledVector(axis, r * cos(tau * u)).addScaledVector(other, r * sin(tau * u));
			batch.vertex(point, C(color), u, t, joint);
		});
	}

	function eye(i, s) {
		const center = P(0.405, 0.516, s * 0.056);
		const normal = P(0.77, 0.18, s * 0.62).normalize();
		const side = P(-0.625, 0.177, s * 0.766).projectOnPlane(normal).normalize();
		const up = side.clone().cross(normal).multiplyScalar(s).normalize();
		const point = (x, y, depth) => center.clone().addScaledVector(normal, depth).addScaledVector(side, x).addScaledVector(up, y);
		const outline = (x, top) => (top ? 0.0111 : -0.0096) * (1 - x * x) ** 0.73;
		// 角膜は目頭と目尻で薄くし、眼窩と一続きになる暗いふちを残す。
		gloss.ring(24, 7, (u, t) => {
			const radius = 1 - t;
			const x = cos(tau * u);
			const y = -s * sin(tau * u) * (1 - x * x) ** 0.23;
			const p = point(0.021 * x * radius, 0.0107 * y * radius, 0.0121 - radius * radius * 0.0097);
			const iris = smooth((t - 0.09) * 5.73) * (1 - smooth((t - 0.49) * 5.47));
			const color = tone(0x160e0c, 0x714426, iris * (0.57 - 0.36 * y));
			const v = gloss.vertex(p, color, u, t, gaze[i]);
			gloss.soften(v, normal.clone().addScaledVector(side, x * radius * 0.71).addScaledVector(up, y * radius).normalize(), 1);
		});
		for (const top of [false, true]) {
			const rim = [], crease = [];
			for (let j = -5; j <= 5; j++) {
				const x = j / 5, y = outline(x, top);
				rim.push(point(0.0222 * x, y, 0.0046 - 0.004 * x * x));
				crease.push(point(0.026 * x, y * 1.36, 0.002 - 0.006 * x * x));
			}
			line(detail, eyes[i], rim, top ? 0.0027 : 0.00165, top ? 0x281712 : 0x4c2619, 12);
			line(fur, eyes[i], crease, top ? 0.0055 : 0.003, top ? 0x934323 : 0xbd652d, 12);
		}
		const light = point(-0.003, 0.0037, 0.0115);
		oval(gloss, gaze[i], 0xfff3db, light.x, light.y, light.z, 0.0018, 0.0019, 0.0019, 0, 0, 8);
	}

	// 首へ断面の向きを徐々に倒し、背・胸から襟足まで切れ目のない一枚にする。
	sweep(fur, [
		[-0.318, 0.314, 0, 0.004, 0.005, 0.04], [-0.294, 0.321, 0, 0.064, 0.065, 0.046],
		[-0.235, 0.325, 0, 0.096, 0.096, 0.05], [-0.174, 0.327, 0, 0.102, 0.102, 0.012],
		[-0.084, 0.336, 0, 0.083, 0.082, -0.02], [0.002, 0.314, 0, 0.105, 0.101, -0.046],
		[0.078, 0.309, 0, 0.118, 0.108, 0.028], [0.125, 0.314, 0, 0.122, 0.114, 0.095],
		[0.162, 0.337, 0, 0.12, 0.115, 0.29], [0.192, 0.382, 0, 0.111, 0.112, 0.498],
		[0.212, 0.417, 0, 0.102, 0.105, 0.69], [0.226, 0.443, 0, 0.098, 0.102, 0.758],
		[0.272, 0.472, 0, 0.088, 0.086, 0.66], [0.318, 0.488, 0, 0.049, 0.051, 0.48],
	], 40, 3, (t, p) => {
		if (t < 0.55) return blend(hip, shoulder, smooth((p.x + 0.21) / 0.33));
		if (t < 0.824) return blend(shoulder, neck, smooth((t - 0.556) / 0.26));
		return blend(neck, head, smooth((t - 0.824) / 0.165));
	}, (t, up, side) => {
		const guard = smooth((up - 0.16 + 0.115 * sin(12 * t + side)) * 1.28);
		const top = tone(red, sable, guard * (0.44 + 0.25 * cos(17 * t + side)));
		const breast = smooth((t - 0.51) * 5.2);
		const edge = -0.37 - 0.062 * sin(t * 21) + breast * (0.49 + 0.078 * sin(15 * t + side));
		const under = smooth((edge - up) * 2.83 + 0.32);
		const low = 1 - smooth((up + 0.97) / 0.51);
		const crease = Math.exp(-(((t - 0.579) * 19) ** 2)) * 0.15 * (1 - up * up);
		return top.lerp(C(gold), smooth(0.31 - up)).lerp(C(cream), under).multiplyScalar(1 - crease - low * (1 - breast) * 0.17);
	}, (t, up) => t > 0.55 && up < 0.05 ? 0.023 : 0.013 + 0.0035 * sin(9 * t) ** 2);
	// 巻尾。背中に沿って内側へ返り、先端近くで片側へ逃がす。
	sweep(fur, [
		[-0.23, 0.372, 0, 0.026, 0.027], [-0.285, 0.418, 0.011, 0.034, 0.037],
		[-0.308, 0.489, 0.018, 0.044, 0.044], [-0.286, 0.536, 0.017, 0.049, 0.051],
		[-0.218, 0.561, -0.012, 0.054, 0.054], [-0.155, 0.529, -0.054, 0.044, 0.045],
		[-0.143, 0.49, -0.076, 0.038, 0.038], [-0.178, 0.459, -0.092, 0.033, 0.033],
		[-0.22, 0.457, -0.099, 0.024, 0.022], [-0.251, 0.469, -0.096, 0.006, 0.005],
	], 22, 4, t => t < 0.53 ? blend(hip, tail, smooth(t * 3.4)) : blend(tail, plume, smooth((t - 0.53) * 2.3)), (t, up, side) => {
		const tip = smooth((t - 0.78) * 4.3);
		const base = tone(red, sable, 0.25 * smooth(up + 0.14));
		return base.lerp(C(cream), smooth((-up + 0.15 * side + 0.08 * sin(14 * t) + 0.17) * 1.54 + tip));
	}, t => -0.014 - 0.014 * sin(t * Math.PI) ** 2);

	// 柴らしい頬からストップ、鼻梁まで。目の下の裏白は口元に向かって上がる。
	sweep(fur, [
		[0.191, 0.5, 0, 0.004, 0.007], [0.226, 0.498, 0, 0.077, 0.076],
		[0.282, 0.5, 0, 0.101, 0.117], [0.333, 0.497, 0, 0.102, 0.117],
		[0.374, 0.489, 0, 0.086, 0.091], [0.403, 0.478, 0, 0.056, 0.065],
		[0.435, 0.471, 0, 0.042, 0.055], [0.475, 0.474, 0, 0.032, 0.039], [0.5, 0.478, 0, 0.022, 0.027],
	], 36, 4, head, (t, up, side, p) => {
		const white = 0.481 + 0.005 * sin(21 * t) - 0.024 * smooth((p.x - 0.36) / 0.047) + 0.022 * smooth((p.x - 0.405) / 0.05);
		const orbit = Math.exp(-(((p.x - 0.395) / 0.038) ** 2 + ((p.y - 0.518) / 0.021) ** 2 + ((abs(p.z) - 0.057) / 0.032) ** 2));
		const tint = tone(red, gold, smooth((t - 0.1) * 1.4)).lerp(C(0x6b371b), orbit * 0.81);
		return tint.lerp(C(ivory), smooth((white - p.y) * 41 + 0.54));
	}, (t, up) => t < 0.46 && up < 0.07 ? 0.014 : 0.005);
	sweep(fur, [
		[0.33, 0.445, 0, 0.035, 0.071], [0.388, 0.429, 0, 0.026, 0.056],
		[0.438, 0.425, 0, 0.017, 0.046], [0.475, 0.43, 0, 0.011, 0.032], [0.49, 0.439, 0, 0.003, 0.022],
	], 18, 3, jaw, cream, (t, up) => up < -0.15 && t < 0.72 ? 0.0095 : 0);
	oval(detail, jaw, gum, 0.435, 0.44, 0, 0.06, 0.0064, 0.046, 0.017, 0, 14);
	// 嚙み合わせの奥と舌。呼吸に合わせ下顎よりわずかに遅れて舌先が動く。
	sweep(detail, [
		[0.363, 0.446, 0, 0.007, 0.051], [0.411, 0.441, 0, 0.008, 0.052],
		[0.45, 0.441, 0, 0.009, 0.042], [0.479, 0.442, 0, 0.008, 0.028],
	], 14, 3, blend(head, jaw, 0.44), 0x301611);
	sweep(gloss, [
		[0.417, 0.442, 0, 0.003, 0.021], [0.452, 0.442, 0, 0.005, 0.021],
		[0.474, 0.442, 0, 0.005, 0.019], [0.489, 0.44, 0, 0.004, 0.014],
		[0.494, 0.437, 0, 0.001, 0.003],
	], 14, 3, tongue, (t, up, side) => tone(0x85342d, 0xe78675, t * (0.73 + 0.24 * up) - 0.12 * smooth((0.12 - abs(side)) * 12)));
	sweep(gloss, [
		[0.486, 0.481, 0, 0.013, 0.019], [0.5, 0.483, 0, 0.018, 0.032],
		[0.513, 0.481, 0, 0.018, 0.033], [0.523, 0.479, 0, 0.014, 0.027],
		[0.526, 0.475, 0, 0.006, 0.011], [0.5264, 0.475, 0, 0.0001, 0.0001],
	], 20, 3, head, (t, up) => tone(0x141111, 0x413736, smooth(up * 0.65 + 0.14)));
	line(detail, head, [P(0.523, 0.476), P(0.502, 0.463), P(0.496, 0.452), P(0.495, 0.444)], 0.0012, 0x76442e);
	for (const sign of [-1, 1]) {
		const ear = ears[sign === 1 ? 1 : 0];
		const s = z => sign * z;
		sweep(fur, [
			[0.285, 0.543, s(0.064), 0.043, 0.055], [0.277, 0.58, s(0.076), 0.037, 0.053],
			[0.278, 0.611, s(0.083), 0.026, 0.041], [0.288, 0.637, s(0.084), 0.017, 0.026],
			[0.301, 0.655, s(0.083), 0.011, 0.011], [0.311, 0.657, s(0.081), 0.002, 0.002],
		], 24, 3, t => blend(head, ear, smooth(t * 2.7)), (t, up) => tone(red, sable, t * 0.8).lerp(C(0x643d31), smooth((-up - 0.26) * 2.5)), 0.008);
		// 耳の内側の薄い縁と奥まった耳毛。
		sweep(fur, [
			[0.315, 0.568, s(0.071), 0.004, 0.034], [0.31, 0.596, s(0.079), 0.005, 0.033],
			[0.304, 0.622, s(0.081), 0.004, 0.026], [0.302, 0.649, s(0.084), 0.002, 0.004],
		], 16, 4, ear, (t, up, side) => tone(0x713f34, 0xe9b581, smooth((abs(side) - 0.53) * 2.53 + 0.17 * t)), -0.006);
		oval(fur, head, cream, 0.438, 0.455, s(0.023), 0.061, 0.022, 0.032, 0.078, 0, 18);
		oval(detail, head, 0x090706, 0.524, 0.481, s(0.016), 0.0038, 0.0056, 0.009, 0, s(-0.39), 10);
		line(detail, head, [P(0.526, 0.479, s(0.016)), P(0.521, 0.479, s(0.026)), P(0.513, 0.478, s(0.033))], 0.0019, 0x0b0807);
		line(detail, head, [
			P(0.368, 0.447, s(0.071)), P(0.391, 0.437, s(0.06)), P(0.412, 0.435, s(0.048)),
			P(0.457, 0.434, s(0.04)), P(0.492, 0.441, s(0.022)), P(0.496, 0.442, 0),
		], 0.0026, 0x39211d, 14);
		for (let k = 0; k < 5; k++) {
			const x = 0.43 + k * 0.009, y = 0.449 + (k % 2) * 0.006;
			const z = s(0.055 - 0.0064 * (k / 4) ** 2);
			oval(detail, head, 0x94684d, x, y, z, 0.0013, 0.0012, 0.0013, 0, 0, 6);
			line(detail, head, [P(x, y, z), P(x + 0.007, y + 0.003, z + s(0.03)), P(x + k * 0.005 - 0.017, y - 0.011 + k * 0.003, z + s(0.047 + 0.01 * random()))], 0.00036, 0x8f806d, 5, 3);
		}
		eye(sign === 1 ? 1 : 0, sign);
		oval(fur, head, 0xd68a4a, 0.391, 0.545, s(0.053), 0.012, 0.009, 0.022, -0.38, s(-0.49), 14);
		for (let j = 0; j < 95; j++) {
			const u = random() * 2 - 1;
			const r = sqrt(1 - u * u);
			const a = P(0.402 - 0.009 * u, 0.544 + (random() - 0.5) * 0.01 * r, s(0.053 + u * 0.018));
			const end = a.clone().add(P(-0.003, 0.005 + 0.005 * random(), s(0.008)));
			const i = fur.vertex(a, C(0xf6ce91), 0, 0, head);
			fur.vertex(a.clone().add(P(0, 0, 0.002)), C(0xe4b375), 0.03, 0, head);
			fur.vertex(end, C(0xf5d59e), 0.018, 0.08, head);
			fur.hair(i, P(0.75, 0.48, s(0.45)).normalize());
		}
	}
	// 首輪は頭を回す関節より下に巻く。毛足を押さえる縁と革の厚み。
	sweep(detail, [
		[0.199, 0.405, 0, 0.105, 0.106, 0.694], [0.201, 0.407, 0, 0.119, 0.122, 0.694],
		[0.204, 0.41, 0, 0.12, 0.122, 0.694], [0.218, 0.422, 0, 0.119, 0.121, 0.694],
		[0.22, 0.424, 0, 0.117, 0.118, 0.694], [0.222, 0.426, 0, 0.104, 0.105, 0.694],
	], 36, 2, neck, (t, up) => tone(0x5d2a1f, 0xb4492b, smooth(t * 4.4) * smooth((1 - t) * 4.4) * (0.79 + up * 0.17)));
	oval(gloss, neck, 0xc19148, 0.134, 0.507, 0, 0.012, 0.011, 0.01);
	oval(gloss, neck, 0xdab46d, 0.286, 0.321, 0, 0.007, 0.009, 0.007);
	oval(detail, medallion, 0xc9944d, 0.288, 0.301, 0, 0.005, 0.019, 0.017, -0.18, 0, 14);
	for (const sign of [-1, 1]) {
		oval(gloss, neck, 0xd5ad68, 0.206, 0.42, sign * 0.122, 0.005, 0.005, 0.003, 0, 0, 8);
		oval(gloss, neck, 0xbd9650, 0.225, 0.4, sign * 0.12, 0.004, 0.004, 0.003, 0, 0, 8);
	}

	const legs = [], pawPoints = [];
	for (const front of [true, false]) for (const side of [-1, 1]) {
		const thigh = bone(), shank = bone(), pastern = bone(), foot = bone();
		const anchor = front ? shoulder : hip;
		pawPoints.push(P());
		const leg = { ground: pawPoints.at(-1), front, side, thigh, shank, pastern, foot, anchor };
		const joint = P(front ? 0.154 : -0.203, front ? 0.366 : 0.36, side * (front ? 0.061 : 0.032));
		const paw = P(front ? 0.181 : -0.217, 0.027, side * 0.067);
		const heel = P(paw.x - (front ? 0.018 : 0.046), front ? 0.082 : 0.114, paw.z);
		const upper = front ? 0.131 : 0.142, lower = front ? 0.157 : 0.152;
		const sign = front ? -1 : 1;
		const knee = bend(joint, heel, upper, lower, sign);
		if (!front) knee.z = side * 0.041;
		legs.push({ ...leg, joint, knee, heel, paw, upper, lower, sign });
		const at = (a, b, t, w, d) => [mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t), w, d];
		// 大腿は前へ張り、飛節から先を長く取る。前肢は肩の筋から手根まで細くつなぐ。
		sweep(fur, [
			[joint.x, joint.y + 0.035, joint.z, 0.005, 0.006],
			at(joint, knee, 0.12, front ? 0.055 : 0.036, front ? 0.055 : 0.021),
			at(joint, knee, 0.5, front ? 0.05 : 0.058, front ? 0.051 : 0.029),
			at(joint, knee, 0.81, front ? 0.039 : 0.054, front ? 0.035 : 0.039),
			at(knee, heel, 0, front ? 0.033 : 0.041, front ? 0.029 : 0.036),
			at(knee, heel, 0.31, front ? 0.028 : 0.041, front ? 0.026 : 0.031),
			at(knee, heel, 0.7, 0.021, 0.021),
			at(knee, heel, 0.94, 0.019, 0.02),
			at(heel, paw, 0, 0.0215, 0.021),
			at(heel, paw, 0.46, 0.019, 0.018),
			at(heel, paw, 0.91, 0.022, 0.02),
			at(heel, paw, 1, 0.017, 0.018),
		], 16, 2, t => {
			const k = t * 11;
			if (k < 3) return blend(anchor, thigh, smooth(k / (front ? 2.46 : 2.85)));
			if (k < 5) return blend(thigh, shank, smooth((k - 3) / 2));
			if (k < 9) return blend(shank, pastern, smooth((k - 7) / 2));
			return blend(pastern, foot, smooth(k - 10));
		}, (t, up, stripe, p) => {
			const ivoryLine = (front ? 0.524 : 0.555) + 0.065 * (up + side * stripe);
			const coat = tone(red, gold, smooth(t * 1.58));
			if (front) coat.lerp(C(cream), smooth((up - 0.24) * 1.65) * (1 - smooth(t * 2.8)));
			else {
				// 腿は腹の裏白から尻へ続く赤に移る。曲げたときの脚の内側は少し陰る。
				const flank = smooth((p.y - 0.209) * 7.6);
				const light = smooth((-up - 0.15) * 1.78) * smooth((0.345 - p.y) * 13);
				const edge = smooth((0.259 - p.y) * 41 + 0.47) * (1 - smooth((t - 0.3) * 5.1));
				coat.lerp(C(sable), 0.19 * flank).lerp(C(cream), Math.max(light * 0.53, edge * 0.87))
					.multiplyScalar(0.88 + 0.12 * flank - 0.17 * smooth(-side * stripe));
			}
			return coat.lerp(C(cream), smooth((t - ivoryLine) * 7 + 0.5));
		}, t => !front && t < 0.2 ? 0 : t < 0.36 ? -0.0145 : t < 0.57 ? -0.007 : 0, (t, p, index, normal) => {
			if (t > 0.54) return;
			const outward = P((p.x - joint.x) * 0.39, (p.y - 0.307) * 0.74, p.z).normalize();
			normal.lerp(outward, 1 - smooth((t - 0.16) / 0.33)).normalize();
			fur.soften(index, normal, 1 - smooth((t - 0.285) / 0.23));
		});
		oval(fur, foot, cream, paw.x + 0.01, 0.025, paw.z, 0.041, 0.024, 0.029, -0.073, 0, 12);
		oval(detail, foot, 0x392d26, paw.x + 0.001, 0.006, paw.z, 0.023, 0.006, 0.022, 0, 0, 8);
		for (const k of [-1.5, -0.5, 0.5, 1.5]) {
			const x = paw.x + 0.044 - abs(k) * 0.006;
			const z = paw.z + k * 0.014;
			oval(fur, foot, k < 1 ? ivory : cream, x, 0.017, z, 0.017, 0.015, 0.01, -0.17, 0, 8);
			oval(detail, foot, black, x, 0.005, z, 0.011, 0.005, 0.008, 0, 0, 6);
			oval(detail, foot, 0x705340, x + 0.016, 0.011, z, 0.006, 0.0034, 0.0041, -0.36, 0, 6);
		}
	}

	const skeleton = new THREE.Skeleton(bones);
	const layers = [fur.build(skeleton), gloss.build(skeleton), detail.build(skeleton)];
	const euler = new THREE.Euler();
	const tmp = P(), shift = P();
	function pivot(matrix, from, to, roll, yaw, pitch) {
		matrix.makeRotationFromEuler(euler.set(roll, yaw, pitch, 'YXZ'));
		tmp.copy(from).applyMatrix4(matrix);
		matrix.setPosition(shift.copy(to).sub(tmp));
	}
	function segment(matrix, a, b, c, d) {
		const angle = atan2(d.y - c.y, d.x - c.x) - atan2(b.y - a.y, b.x - a.x);
		pivot(matrix, a, c, 0, 0, angle);
	}
	const hipCenter = P(-0.203, 0.342), chestCenter = P(0.141, 0.332);
	const tailRoot = P(-0.23, 0.382), tailTip = P(-0.207, 0.541, -0.036);
	const mouthHinge = P(0.358, 0.453), nape = P(0.265, 0.462), neckBase = P(0.163, 0.356);
	const tag = P(0.132, 0.513);
	const eyeCenter = [P(0.405, 0.516, -0.059), P(0.405, 0.516, 0.059)];
	const eyeShift = P(), move = P();
	const tagBase = P(0.286, 0.321), tongueBase = P(0.448, 0.431);
	const pulse = (t, a, b, c, d) => smooth((t - a) / (b - a)) * smooth((d - t) / (d - c));
	let disposed = false;
	function update(timeSec, distanceMeters, speedMetersPerSec, visit) {
		if (disposed) return;
		const t = timeSec;
		const active = smooth(abs(speedMetersPerSec) / 0.32);
		const trot = smooth((abs(speedMetersPerSec) - 0.93) / 0.58);
		const stride = 0.515;
		const phase = distanceMeters / stride;
		const beat = phase * tau;
		const bob = (0.0056 + trot * 0.004) * sin(beat * 2 + 0.35) * active;
		const sway = 0.008 * sin(beat) * active;
		const breath = 0.0018 * sin(3.48 * t);
		pivot(hip, hipCenter, P(hipCenter.x, hipCenter.y + bob + breath * 0.45, sway), sway * 3.2, -sway * 3.9, -0.009 * sin(beat) * active);
		pivot(shoulder, chestCenter, P(chestCenter.x, chestCenter.y + bob * 0.8 + breath, -sway * 0.56), -sway * 2.7, sway * 2.9, 0.009 * cos(beat) * active);
		// 耳、視線、首の順に飼い主の側へ振り向く。動きを止める時間も歩調は変えない。
		const cycle = t % 9.7;
		const owner = cos(root.rotation.y) > 0 ? 1 : -1;
		const attention = pulse(cycle, 6.61, 7.08, 7.48, 8.21);
		const glance = pulse(cycle, 6.41, 6.83, 7.42, 8.04);
		const interested = pulse(cycle, 6.23, 6.49, 7.3, 7.82);
		const smell = Math.max(pulse(cycle, 4.21, 4.66, 4.94, 5.51),
			(1 - active) * pulse(cycle, 0.47, 1.28, 2.42, 3.11) * 1.72);
		const look = owner * (attention * 1.58 - pulse(cycle, 5.48, 5.96, 6.19, 6.69) * 0.23) + 0.056 * sin(t * 1.84);
		const sniff = 0.032 * sin(t * 2.06) + 0.018 * sin(beat * 2 - 0.87) * active -
			smell * (0.312 + 0.047 * sin(t * 13.6)) + attention * (0.627 + 0.032 * cos(t * 6.62));
		const pant = active * (1 - smell * 0.76) * (1 - glance * 0.97) * (0.71 + 0.23 * sin(10.1 * t) + 0.06 * sin(t * 14));
		pivot(neck, neckBase, neckBase, 0.027 * look, look * 0.39, sniff * 0.44);
		neck.premultiply(shoulder);
		pivot(head, nape, nape, -0.112 * look, look * 0.61, sniff * 0.56);
		head.premultiply(neck);
		pivot(jaw, mouthHinge, mouthHinge, 0, 0, -0.012 - 0.181 * pant);
		jaw.premultiply(head);
		move.copy(tongueBase);
		move.x += 0.018 * pant;
		move.y += 0.005 * pant;
		pivot(tongue, tongueBase, move, 0.014 * sin(8 * t), 0, -0.051 * pant);
		tongue.premultiply(jaw);
		pivot(medallion, tagBase, tagBase, sin(beat - 0.38) * 0.094 * active, 0, -sniff * 0.36 + bob * 14);
		medallion.premultiply(neck);
		const blink = Math.max(pulse(cycle, 4.043, 4.096, 4.131, 4.24), pulse(cycle, 6.27, 6.329, 6.35, 6.44), pulse(cycle, 8.19, 8.24, 8.26, 8.39));
		for (let i = 0; i < 2; i++) {
			const s = i * 2 - 1, earBase = P(0.285, 0.563, s * 0.07);
			const flick = sin(2.28 * t + s * 0.75) ** 25 + interested * (s === owner ? 0.32 : 1.18);
			pivot(ears[i], earBase, earBase, s * (0.034 + 0.172 * flick), owner * 0.29 * interested, 0.137 * flick + bob * 2);
			ears[i].premultiply(head);
			eyes[i].makeScale(1, 1 - 0.943 * blink, 1).setPosition(0, eyeCenter[i].y * blink * 0.943, 0);
			eyes[i].premultiply(head);
			eyeShift.set(0, 0.0015 * (glance - attention), -owner * 0.0021 * (glance - attention));
			gaze[i].makeTranslation(eyeShift.x, eyeShift.y, eyeShift.z).premultiply(eyes[i]);
		}
		const wag = 0.11 * sin(t * 5.1 + beat * 0.26) + 0.37 * sin(11.2 * t) * interested;
		pivot(tail, tailRoot, tailRoot, wag, 0.11 * cos(t * 4.73), 0.034 * cos(beat * 2) * active + 0.023 * sin(t * 3));
		tail.premultiply(hip);
		pivot(plume, tailTip, tailTip, 0.16 * cos(t * 5.5) - wag * 0.32, 0.088 * sin(t * 4.1), sin(t * 7.2) * 0.064);
		plume.premultiply(tail);
		collar.copy(tag).applyMatrix4(neck);
		for (const leg of legs) {
			const { front, side, joint, heel, paw } = leg;
			// 接地中は移動距離をそのまま引く。浮遊中は始終の速度を一致させて足を前へ返す。
			const offset = (side > 0 ? 0.5 : 0) + (front ? 0 : mix(0.181, 0.486, trot));
			const u = phase + offset - Math.floor(phase + offset);
			const stance = mix(0.573, 0.464, trot);
			const swing = clamp((u - stance) / (1 - stance));
			const flight = sin(Math.PI * swing);
			const placement = visit?.foot(front, side, paw);
			const advance = placement ? placement.x - paw.x : (stance * 0.5 - u + smooth(swing)) * stride * active;
			const lifted = (front ? 0.062 : 0.053) * (placement?.lift ?? flight * flight * active);
			const angle = placement ? placement.pitch * 0.34 : -sin(tau * swing) * flight * 0.47 * active;
			const next = P(paw.x + advance, paw.y + lifted, placement?.z ?? paw.z + side * 0.006 * flight * active);
			const ankle = P(next.x + heel.x - paw.x - 0.023 * flight * active, next.y + heel.y - paw.y, next.z);
			const start = joint.clone().applyMatrix4(leg.anchor);
			// 肩甲骨は胸郭の上を滑る。遠くへ踏み出したときに肘の可動域を越えないようにする。
			start.x += advance * (front ? 0.49 : 0.21);
			const reach = leg.upper + leg.lower - 0.001;
			start.y = Math.min(start.y, ankle.y + sqrt(Math.max(0, reach * reach - (start.x - ankle.x) ** 2)));
			const middle = bend(start, ankle, leg.upper, leg.lower, leg.sign);
			if (!front) {
				// 膝を畳んだときは腿も腹の内側へ入る。外に膨れて胴に丸い境界を作らない。
				const tuck = 0.019 * smooth((middle.y - 0.236) / 0.056);
				middle.z = mix(start.z, ankle.z, 0.26) - side * tuck;
				start.z -= side * tuck;
			}
			segment(leg.thigh, joint, leg.knee, start, middle);
			segment(leg.shank, leg.knee, heel, middle, ankle);
			segment(leg.pastern, heel, paw, ankle, next);
			pivot(leg.foot, paw, next, 0, placement?.yaw ?? 0, angle);
			leg.ground.set(paw.x + 0.018, 0, paw.z).applyMatrix4(leg.foot);
		}
		for (const node of bones) node.matrixWorldNeedsUpdate = true;
	}
	update(0, 0, 0);
	return {
		root, collar, pawPoints, update,
		dispose() {
			if (disposed) return;
			disposed = true;
			root.removeFromParent();
			for (const mesh of layers) {
				mesh.geometry.dispose();
				mesh.material.dispose();
			}
			skeleton.dispose();
			hair.map.dispose();
			hair.relief.dispose();
			root.clear();
		},
	};
}
