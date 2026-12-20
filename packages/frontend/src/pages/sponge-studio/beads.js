// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { clamp, sample, seedRandom, smooth } from './mold.js';

const front = 196,
	back = 56,
	wall = 128;
export const beadLimit = front + back + wall;

// 格子の節点を使わず、型の平面に一度だけ散らす。細かな滴の一部は大粒の近くに寄せる。
// ちぎる前後で乱数列を変えないよう、切断片の所属判定はこのあとで行う。
function scatter(m, bottom) {
	const rand = seedRandom(bottom ? 51731 : 83957),
		sites = [];
	const scale = Math.pow(m.span / 4.4, 0.15) * (bottom ? 0.79 : 1);
	const target = Math.ceil((bottom ? back : front) * Math.min(1, (m.sx * m.sy) / (0.625 * m.span * m.span)));

	function add(u, v, r) {
		if (sites.length >= target || u <= 0 || v <= 0 || u >= 1 || v >= 1 || sample(m, m.mask, u, v) < 128) return;
		for (const p of sites) {
			const dx = (p.u - u) * m.sx,
				dy = (p.v - v) * m.sy;
			if (dx * dx + dy * dy < 0.78 * (p.r + r) ** 2) return;
		}
		sites.push({ u, v, r, bottom, ...shape(rand) });
	}

	for (let i = 0; i < target * 0.8; i++) {
		const u = rand(),
			v = rand(),
			r = (0.015 + 0.07 * rand() ** 2.55) * scale;
		add(u, v, r);
		if (rand() < 0.36) {
			const count = 1 + Math.floor(rand() ** 2 * 4);
			for (let j = 0; j < count; j++) {
				const a = rand() * 2 * Math.PI,
					small = (0.008 + 0.015 * rand()) * scale;
				const dist = (r + small) * (0.96 + rand() ** 2 * 2.7);
				add(u + (dist * Math.cos(a)) / m.sx, v + (dist * Math.sin(a)) / m.sy, small);
			}
		}
	}
	return sites;
}

function shape(rand) {
	const angle = rand() * 2 * Math.PI,
		start = 0.045 + 0.43 * rand() ** 1.5;
	return {
		cos: Math.cos(angle),
		sin: Math.sin(angle),
		width: 0.71 + 0.29 * rand(),
		height: 0.48 + 0.46 * rand(),
		start,
		full: start + 0.39 + 0.21 * rand(),
	};
}

// 表裏は同じ UV を共有する一対の三角形。小さな索引で近くの候補だけを照合する。
// 重心座標を固定すれば、写真の起伏や縁の丸みも含めて実際の描画面から離れない。
function bindFaces(w, s, out) {
	const { uv, index, part, material } = s,
		n = 32,
		bins = [];
	const bin = (t) => clamp(Math.floor(t * n), 0, n - 1);
	for (const p of [...scatter(w.mold, false), ...scatter(w.mold, true)]) {
		(bins[bin(p.u) + n * bin(p.v)] ??= []).push(p);
	}
	for (let i = 0; i < s.wallStart; i += 6) {
		const a = index[i],
			b = index[i + 1],
			c = index[i + 2];
		const x = uv[2 * a],
			y = uv[2 * a + 1],
			u = uv[2 * b],
			v = uv[2 * b + 1],
			j = uv[2 * c],
			k = uv[2 * c + 1];
		const x0 = bin(Math.min(x, u, j)),
			x1 = bin(Math.max(x, u, j));
		const y0 = bin(Math.min(y, v, k)),
			y1 = bin(Math.max(y, v, k));
		for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
				const group = bins[gy * n + gx];
				if (!group) continue;
				const det = (u - x) * (k - y) - (v - y) * (j - x);
				if (Math.abs(det) < 1e-12) continue;
				for (const p of group) {
					if (p.bound) continue;
					const B = ((p.u - x) * (k - y) - (p.v - y) * (j - x)) / det;
					const C = ((u - x) * (p.v - y) - (v - y) * (p.u - x)) / det,
						A = 1 - B - C;
					if (A < 0 || B < 0 || C < 0 || w.partAt(p.u, p.v) !== part[a]) continue;
					p.bound = true;
					const clearance = A * material[3 * a + 2] + B * material[3 * b + 2] + C * material[3 * c + 2];
					p.r = Math.min(p.r, 0.78 * clearance);
					if (p.r < 0.006) continue;
					const offset = p.bottom ? index[i + 5] - a : 0;
					out.push({ ...p, a: a + offset, b: b + offset, c: c + offset, A, B, C });
				}
			}
	}
}

// 側面は輪郭の各辺に沿う帯。始点の素材座標から配置を決め、縦の分割数が変わっても
// 帯の同じ高さを使う。新しい断面は、もとの外周と穴の壁に続いて割り当てる。
function bindWalls(w, s, out) {
	const { index, uv, rest, layers, material } = s,
		m = w.mold;
	const stop = out.length + wall;
	for (const rip of [false, true]) for (let i = s.wallStart; i < index.length && out.length < stop; i += 6 * layers) {
			const start = index[i],
				end = index[i + 1],
				top = index[i + 6 * layers - 3];
			if (!!material[3 * start + 1] !== rip) continue;
			const x = uv[2 * start],
				y = uv[2 * start + 1],
				dx = uv[2 * end] - x,
				dy = uv[2 * end + 1] - y;
			const height = rest[3 * top + 2] - rest[3 * start + 2];
			const key = Math.imul(Math.round(x * 65536), 73856093) ^ Math.imul(Math.round(y * 65536), 19349663);
			const rand = seedRandom(key ^ (key >>> 16));
			if (rand() > 5.4 * height * Math.hypot(dx * m.sx, dy * m.sy)) continue;
			const f = rand(),
				t = (0.075 + 0.85 * rand()) * layers,
				l = Math.floor(t),
				g = t - l;
			const u = x + dx * f,
				v = y + dy * f;
			if (sample(m, m.mask, u, v) < 128 || w.partAt(u, v) !== s.part[start]) continue;
			const j = i + 6 * l + (f + g <= 1 ? 0 : 3);
			const [A, B, C] = f + g <= 1 ? [1 - f - g, f, g] : [1 - f, 1 - g, f + g - 1];
			const r = Math.min(0.011 + 0.046 * rand() ** 2.5, 0.13 * height);
			out.push({ a: index[j], b: index[j + 1], c: index[j + 2], A, B, C, r, ...shape(rand) });
		}
}

function interpolate(out, array, p, tmp) {
	out.fromArray(array, p.a * 3).multiplyScalar(p.A);
	out.addScaledVector(tmp.fromArray(array, p.b * 3), p.B);
	return out.addScaledVector(tmp.fromArray(array, p.c * 3), p.C);
}

export function surfaceBeads(mesh) {
	const point = new T.Vector3(),
		normal = new T.Vector3(),
		edge = new T.Vector3(),
		across = new T.Vector3();
	const tmp = new T.Vector3(),
		x = new T.Vector3(),
		y = new T.Vector3(),
		matrix = new T.Matrix4();
	let previous = null,
		sites = [];
	return function render(w, s) {
		mesh.count = 0;
		if (w.staticSurface) {
			previous = null;
			sites = [];
			return;
		}
		if (previous !== s) {
			sites = [];
			previous = s;
			bindFaces(w, s, sites);
			bindWalls(w, s, sites);
		}
		const { state, position } = s;
		for (const p of sites) {
			const { a, b, c, A, B, C } = p;
			const wet = A * state[2 * a] + B * state[2 * b] + C * state[2 * c];
			if (wet <= 0) continue;
			const press = A * state[2 * a + 1] + B * state[2 * b + 1] + C * state[2 * c + 1];
			const fill = smooth(p.start, p.full, wet * (1 + 0.77 * press));
			const r = p.r * fill * (1 + 0.13 * press);
			if (r < 0.0005) continue;
			interpolate(point, position, p, tmp);
			interpolate(normal, s.normal, p, tmp).normalize();
			edge.fromArray(position, b * 3).sub(tmp.fromArray(position, a * 3));
			across.crossVectors(normal, edge);
			if (across.lengthSq() < 1e-16) continue;
			across.normalize();
			edge.crossVectors(across, normal);
			x.copy(edge).multiplyScalar(p.cos).addScaledVector(across, p.sin).multiplyScalar(r);
			y.copy(across)
				.multiplyScalar(p.cos)
				.addScaledVector(edge, -p.sin)
				.multiplyScalar(r * p.width);
			normal.multiplyScalar(r * p.height * (0.76 + 0.24 * fill + 0.14 * press));
			mesh.setMatrixAt(mesh.count++, matrix.makeBasis(x, y, normal).setPosition(point));
		}
		mesh.instanceMatrix.needsUpdate = true;
	};
}
