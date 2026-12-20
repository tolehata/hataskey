/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const brass = 0xc69a61;
const bronze = 0x604332;
const steel = 0x82969c;
const charcoal = 0x25272d;
const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

// 同じ曲面の頂点だけを共有して法線を求める。色はすべて sRGB の定数から線形に変換する。
function pattern() {
	const xyz = [], rgb = [], indices = [];
	const color = new THREE.Color();
	function cloth(cols, rows, point, wrap = false) {
		const start = xyz.length / 3;
		const width = wrap ? cols : cols + 1;
		for (let y = 0; y <= rows; y++) {
			for (let x = 0; x < width; x++) {
				const [px, py, pz, tint, shade = 1] = point(x / cols, y / rows);
				xyz.push(px, py, pz);
				color.setHex(tint).multiplyScalar(shade);
				rgb.push(color.r, color.g, color.b);
				if (y === rows || x === cols) continue;
				const i = start + y * width + x, j = start + y * width + (x + 1) % width;
				indices.push(i, j, i + width, i + width, j, j + width);
			}
		}
	}
	// 平面に沿うパイピング。線径、色は節ごとに変更できる。
	function piping(path, radius, tint, sides = 6, axis = [0, 0, 1]) {
		const normal = new THREE.Vector3(...axis);
		const points = path.map(p => new THREE.Vector3().fromArray(p));
		const frames = points.map((p, i) => {
			const tangent = new THREE.Vector3().subVectors(points[i + 1] ?? p, points[i - 1] ?? p).normalize();
			if (Math.abs(tangent.dot(normal)) > 0.991) normal.set(0, Math.abs(tangent.y) < 0.88 ? 1 : 0, Math.abs(tangent.y) < 0.88 ? 0 : 1);
			const a = new THREE.Vector3().crossVectors(tangent, normal).normalize();
			const b = new THREE.Vector3().crossVectors(tangent, a);
			normal.copy(b).negate();
			return { a, b };
		});
		cloth(sides, path.length - 1, (u, t) => {
			const i = Math.round(t * (path.length - 1));
			const { a, b } = frames[i];
			const r = path[i][3] ?? radius;
			const p = points[i].clone().addScaledVector(a, cos(u * tau) * r).addScaledVector(b, sin(u * tau) * r);
			return [p.x, p.y, p.z, path[i][4] ?? tint, 0.88 + 0.12 * cos(tau * u)];
		}, true);
	}
	function finish() {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
		geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
		geometry.setIndex(indices);
		geometry.computeVertexNormals();
		return geometry.toNonIndexed();
	}
	return { cloth, piping, finish };
}

export function umbrella(index) {
	const { cloth, piping, finish } = pattern();
	const [fabric, band, wood] = [
		[0x954253, 0xe2ba92, 0x774232], [0x354760, 0x93a7b8, 0x4b3230],
		[0x55817d, 0xdfc496, 0x94613e], [0x69675e, 0xb2ab99, 0x462b22],
	][index % 4];
	const span = tau / 8;
	for (let i = 0; i < 8; i++) {
		const angle = (i + 0.18) * span;
		// 八枚の三角布。先端は親骨を結ぶ弦まで引き込まれ、中央ほど張りが出る。
		function panel(u, t, rise = 0) {
			const arc = angle + span * u;
			const billow = sin(PI * u);
			const r = 0.006 + 0.521 * t - 0.042 * t ** 3 * billow;
			const y = 0.818 - 0.176 * t * t - 0.066 * t ** 5
				+ billow * (0.01 * sin(PI * t) + 0.024 * t ** 4) + rise;
			return [r * cos(arc), y, r * sin(arc)];
		}
		cloth(8, 8, (u, v) => {
			const t = sin(v * 1.145) / sin(1.145);
			const sheen = 0.72 + 0.19 * sin(u * PI) + 0.13 * (1 - t)
				+ 0.054 * sin(i * 21 + 3 * t) + 0.028 * cos(u * 13 + t * 4);
			return [...panel(u, t), fabric, sheen];
		});
		cloth(8, 2, (u, v) => [...panel(u, 0.974 + v * 0.026, 0.0011), v === 0.5 ? band : fabric, 0.87]);
		const axis = [-sin(angle), 0, cos(angle)];
		piping(range(8, t => panel(0, t, -0.003)), 0.0036, charcoal, 5, axis);
		piping([[0, 0.531, 0], panel(0, 0.52, -0.006)], 0.003, steel, 5, axis);
		piping([panel(0, 0.987, -0.003), [...panel(0, 1, -0.003), 0.0042], [...panel(0, 1.005, -0.006), 0.001]], 0.004, brass, 5, axis);
	}
	// 中棒・ろくろ・石突を一続きに旋削し、曲げ木のハンドルに差し込む。
	piping([
		[0, 0.044, 0, 0.006], [0, 0.498, 0, 0.006], [0, 0.5, 0, 0.012, charcoal],
		[0, 0.527, 0, 0.012, charcoal], [0, 0.53, 0, 0.017, brass], [0, 0.536, 0, 0.017, brass],
		[0, 0.54, 0, 0.006], [0, 0.805, 0, 0.006], [0, 0.814, 0, 0.019, charcoal],
		[0, 0.822, 0, 0.018, charcoal], [0, 0.824, 0, 0.006, brass], [0, 0.848, 0, 0.005, brass],
		[0, 0.85, 0, 0.0004, brass],
	], 0.006, steel, 10);
	piping([
		[0, 0.057, 0, 0.005, brass], [0, 0.055, 0, 0.014, brass], [0, 0.047, 0, 0.014, brass],
		[0, 0.043, 0, 0.013], [0, -0.033, 0, 0.0125],
		...range(12, t => [0.034 * (1 - cos(t * PI)), -0.064 - 0.034 * sin(t * PI), 0, 0.012]),
		[0.068, -0.052, 0, 0.011], [0.068, -0.048, 0, 0.009, brass], [0.068, -0.046, 0, 0.0005, brass],
	], 0.012, wood, 9);
	return finish();
}

export function satchel(index) {
	const { cloth, piping, finish } = pattern();
	const small = index % 2 === 0;
	const [body, trim, edge] = [
		[0x95533c, 0xad6244, 0x5b2e1c], [0x464d48, 0x514433, 0x302719],
		[0x603544, 0x774354, 0x41212c], [0x394253, 0x413b38, 0x272627],
	][index % 4];
	const thread = small ? 0xe6c397 : 0xa5917b;
	const power = v => Math.sign(v) * Math.abs(v) ** (small ? 0.53 : 0.34);
	// 牛革の胴とマチ。底の近くは荷物の重さで広がり、上端だけを絞る。
	const rings = [
		[-0.042, 0.0001, 0.0001], [-0.041, 0.096, 0.073], [-0.04, 0.116, 0.089],
		[-0.032, 0.127, 0.096], [-0.021, 0.13, 0.099], [0, 0.13, 0.099],
		[0.02, 0.127, 0.098], [0.029, 0.121, 0.094], [0.034, 0.11, 0.086],
		[0.036, 0.083, 0.055], [0.037, 0.0001, 0.0001],
	];
	function contour(t, ring) {
		const [z, w, h] = rings[ring];
		const y = h * power(sin(t * tau)) - 0.0015 * Math.cos(t * 3 * tau) * w;
		const x = w * power(cos(t * tau)) * (1 - (small ? 0.08 : 0.028) * (y / 0.1 + 0.5));
		const sag = 0.0034 * sin(3 * tau * t + 0.14 * ring) * (1 - Math.abs(y / 0.11));
		return [x, y, z + sag - 0.005 * Math.max(0, y / 0.1) * (ring > 4 ? 1 : 0.3)];
	}
	cloth(32, rings.length - 1, (u, v) => {
		const p = contour(u, Math.round(v * (rings.length - 1)));
		const edgeShade = 0.83 + 0.15 * sin(v * PI);
		const flapShadow = v > 0.59 && p[1] > -0.036 ? 0.67 : 1;
		return [...p, body, (0.89 + p[1] * 1.11 + 0.043 * sin(u * 37 + v * 9)) * edgeShade * flapShadow];
	}, true);
	for (const layer of [3, 7]) piping(range(32, t => contour(t, layer)), 0.002, edge, 5);
	const flap = (u, v, offset = 0) => {
		const a = 2 * u - 1;
		const hem = small ? -0.021 + 0.049 * a ** 4 : -0.028 + 0.009 * a ** 8;
		return [a * (0.106 + v * 0.011), 0.089 + (hem - 0.089) * v - 0.01 * a ** 6 * (1 - v),
			0.041 - 0.012 * a ** 6 - 0.009 * (1 - v) ** 4 + 0.0013 * sin(a * 5.2) * sin(v * PI) + offset];
	};
	cloth(24, 6, (u, v) => [...flap(u, v), small ? trim : body, 0.94 - 0.16 * v + 0.053 * sin(u * 17 + v * 5) + 0.07 * sin(PI * u)]);
	cloth(24, 5, (u, v) => {
		const [x, y, z] = flap(u, 0);
		return [x, y + 0.011 * sin(v * PI), z * (1 - v) - 0.036 * v, trim];
	});
	piping(range(24, u => flap(u, 1)), 0.0026, edge, 5);
	for (let i = 0; i < 32; i++) cloth(1, 1, (u, v) => [...flap((i + u * 0.65 + 0.17) / 32, 0.94 + v * 0.011, 0.0008), thread]);
	for (const side of [-1, 1]) {
		piping(range(12, t => [side * (0.11 + 0.011 * cos(tau * t)), 0.07 + 0.014 * sin(tau * t), -0.008]), 0.0024, brass, 6);
		const tab = side * 0.119;
		piping([[tab, 0.046, -0.01, 0.008], [tab, 0.059, -0.01, 0.007], [tab, 0.065, -0.005, 0.004]], 0.007, edge, 6);
		piping([[tab, 0.059, -0.005, 0.0037], [tab, 0.059, 0, 0.0031]], 0.003, brass, 7, [0, 1, 0]);
	}
	for (const x of small ? [0] : [-0.073, 0.073]) {
		cloth(4, 5, (u, v) => [x + (u - 0.5) * 0.025 * (1 - 0.22 * v ** 5),
			(small ? 0.019 : 0.086) * (1 - v) - v * 0.069, 0.042 - 0.006 * v ** 6 + 0.0016 * sin(u * PI), trim, 0.68 + 0.34 * sin(u * PI)]);
		if (small) {
			piping([[x, -0.027, 0.041, 0.014, bronze], [x, -0.027, 0.046, 0.014], [x, -0.027, 0.047, 0.01],
				[x, -0.027, 0.0475, 0.008, bronze], [x, -0.027, 0.048, 0.0003]], 0.01, brass, 16, [0, 1, 0]);
		} else {
			piping(range(20, t => [x + 0.015 * power(cos(t * tau)), -0.034 + 0.01 * power(sin(t * tau)), 0.044]), 0.002, brass, 5);
			piping([[x, -0.045, 0.044], [x, -0.032, 0.046]], 0.0018, brass);
		}
	}
	return finish();
}

export function book(index) {
	const { cloth, piping, finish } = pattern();
	const cover = [0x4c5c71, 0x925744, 0x345952, 0x7d4154][index % 4];
	const paper = 0xfff2d7;
	const ink = 0x716657;
	// 背は X 軸。左右のページは少し異なる枚数で、のどから小口へ扇状に開く。
	for (const side of [-1, 1]) {
		function sheet(u, v, layer, lift = 0) {
			const height = 0.017 * u + 0.013 * sin(PI * u ** 0.64) + 0.004 * u * (side * v + v * v);
			const thickness = 0.011 + 0.002 * side;
			return [v * 0.078, height + layer * thickness + lift, side * (0.002 + u * (0.105 - 0.003 * layer))];
		}
		cloth(14, 6, (u, v) => [...sheet(u, v * 2 - 1, 1), paper, 1 - 0.48 * (1 - u) ** 12]);
		cloth(14, 6, (u, v) => [...sheet(u * 1.025, v * 2.05 - 1.025, 0, -0.001), cover]);
		for (const end of [-1, 1]) {
			cloth(14, 6, (u, v) => [...sheet(u, end, v), paper, 0.73 + 0.11 * cos(6 * PI * v)]);
			cloth(14, 1, (u, v) => [...sheet(u * 1.025, 1.025 * end, 0, 0.0015 * v - 0.001), cover]);
		}
		cloth(6, 10, (u, v) => [...sheet(1, u * 2 - 1, v), paper, 0.79 + 0.12 * cos(10 * PI * v)]);
		cloth(6, 1, (u, v) => [...sheet(1.025, u * 2.05 - 1.025, 0, 0.0015 * v - 0.001), cover]);
		// 縦組の活字。行末、段落、余白に変化をつける。
		for (let col = 0; col < 14; col++) {
			const u = 0.155 + col * 0.052;
			const rows = col === 8 || col === 2 ? 3 : 5;
			for (let row = 0; row < rows; row++) {
				const phase = sin(14 * col + 7 * row + side * 11);
				cloth(1, 2, (a, b) => [...sheet(u + a * 0.019, 0.76 - row * 0.3 - b * (0.26 + 0.028 * phase), 1, 0.0004), ink, 0.88 + 0.17 * phase]);
			}
		}
	}
	piping([[-0.08, 0.004, 0], [0.08, 0.004, 0]], 0.006, cover, 12);
	return finish();
}
