// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { PhotoError, clamp, indexAt, lerp, sample, sampleRelief, seedRandom } from './mold.js';

function surfaceGrid(m) {
	return {
		nx: Math.max(8, Math.round((144 * m.sx) / m.span)),
		ny: Math.max(8, Math.round((144 * m.sy) / m.span)),
	};
}

// 物理格子で周辺を拾えても、描画格子の中心はすべて透明になることがある。
// 1点でも残れば周囲と結ぶ三角形ができる。成形の段階では頂点を組み立てない。
export function hasSurface(m) {
	const { nx, ny } = surfaceGrid(m);
	for (let y = 0; y < ny; y++) {
		for (let x = 0; x < nx; x++) {
			if (sample(m, m.mask, (x + 0.5) / nx, (y + 0.5) / ny) >= 128) return true;
		}
	}
	return false;
}

// 型の輪郭と裂け目に沿って三角形を分割する。切れ端が三つ集まる点でも
// それぞれ独立した輪郭を作り、表裏と断面を同じ頂点でつなぐ。
function footprint(w) {
	const m = w.mold;
	const { nx, ny } = surfaceGrid(m);
	const verts = [],
		faces = [],
		edges = [],
		ids = new Map(),
		grid = [];
	for (let y = -1; y <= ny; y++) for (let x = -1; x <= nx; x++) {
			const u = (x + 0.5) / nx,
				v = (y + 0.5) / ny;
			const part = x < 0 || y < 0 || x >= nx || y >= ny || sample(m, m.mask, u, v) < 128 ? -1 : w.partAt(u, v);
			grid.push({ x: x * 6, y: y * 6, part });
		}

	function point(x, y, inside, rip = false) {
		const p = inside.part;
		const key = ((p + 1) * 1024 + y + 8) * 1024 + x + 8;
		let i = ids.get(key);
		if (i === undefined) {
			i = verts.length;
			ids.set(key, i);
			verts.push({
				u: (x / 6 + 0.5) / nx,
				v: (y / 6 + 0.5) / ny,
				s: (inside.x / 6 + 0.5) / nx,
				t: (inside.y / 6 + 0.5) / ny,
				part: p,
				prev: -1,
				next: -1,
				rip,
				dist: 100,
			});
		}
		return i;
	}

	const corner = (a) => point(a.x, a.y, a);
	const mid = (a, b) => point((a.x + b.x) / 2, (a.y + b.y) / 2, a, b.part !== -1);

	function rim(i, j) {
		verts[i].next = j;
		verts[j].prev = i;
		verts[i].dist = verts[j].dist = 0;
		edges.push(i, j);
	}

	function triangle(a, b, c) {
		if (a.part === b.part && b.part === c.part) {
			if (a.part !== -1) faces.push(corner(a), corner(b), corner(c));
			return;
		}
		for (let k = 0; k < 3; k++) {
			if (a.part !== -1 && a.part !== c.part) {
				const i = corner(a),
					j = mid(a, c);
				if (a.part === b.part) {
					const q = mid(b, c);
					faces.push(i, corner(b), q, i, q, j);
					rim(q, j);
				} else {
					const q = mid(a, b);
					if (b.part === c.part) {
						faces.push(i, q, j);
						rim(q, j);
					} else {
						const h = point((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, a, true);
						faces.push(i, q, h, i, h, j);
						rim(q, h);
						rim(h, j);
					}
				}
			}
			const tmp = a;
			a = b;
			b = c;
			c = tmp;
		}
	}

	const stride = nx + 2;
	for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
			const i = y * stride + x;
			triangle(grid[i], grid[i + stride], grid[i + 1]);
			triangle(grid[i + 1], grid[i + stride], grid[i + stride + 1]);
		}
	// 輪郭に沿って隣同士だけで滑らかにする。穴をまたがない。
	for (let k = 0; k < 5; k++) {
		for (let i = 0; i < edges.length; i += 2) {
			const a = verts[edges[i]],
				b = verts[a.prev],
				c = verts[a.next];
			const f = a.rip ? 0.09 : 0.24;
			a.x = a.u + f * (b.u + c.u - 2 * a.u);
			a.y = a.v + f * (b.v + c.v - 2 * a.v);
		}
		for (let i = 0; i < edges.length; i += 2) {
			const a = verts[edges[i]];
			a.u = a.x;
			a.v = a.y;
		}
	}
	// 縁は写真の画素より数画素外まで張り出すことがある。元の三角形の内側
	// から半画素ずつ進み、穴を越える手前の座標を厚み専用に一度だけ求める。
	for (let i = 0; i < edges.length; i += 2) {
		const a = verts[edges[i]],
			s = a.s,
			t = a.t;
		const steps = Math.max(1, Math.ceil(2 * Math.max(Math.abs(a.u - s) * m.width, Math.abs(a.v - t) * m.height)));
		for (let k = 0; k <= steps; k++) {
			const u = lerp(s, a.u, k / steps),
				v = lerp(t, a.v, k / steps);
			// α127の細い隙間は周囲との補間で埋まるため、元画素も必ず調べる。
			const p = indexAt(m, u, v),
				x = p % m.width,
				y = Math.floor(p / m.width);
			if (m.mask[p] < 128 || sample(m, m.mask, u, v) < 128) break;
			// 補間の4画素中、対角だけで接する2点はつなげない。
			const dx = Math.sign(u * m.width - x - 0.5),
				dy = Math.sign(v * m.height - y - 0.5);
			if (
				x + dx >= 0 &&
				x + dx < m.width &&
				y + dy >= 0 &&
				y + dy < m.height &&
				m.mask[p + dx] < 128 &&
				m.mask[p + dy * m.width] < 128 &&
				m.mask[p + dx + dy * m.width] >= 128
			) {
				if (k === 0) {
					a.s = (x + 0.5) / m.width;
					a.t = (y + 0.5) / m.height;
				}
				break;
			}
			a.s = u;
			a.t = v;
		}
	}
	// 変形前の縁までの距離を面に沿って測り、縁から少しずつ丸める。
	for (let pass = 0; pass < 5; pass++) for (let i = 0; i < faces.length; i += 3) {
			for (let j = 0; j < 3; j++) {
				const a = verts[faces[i + j]],
					b = verts[faces[i + ((j + 1) % 3)]];
				if (a.dist === b.dist || Math.min(a.dist, b.dist) > 0.11) continue;
				const d = Math.hypot((a.u - b.u) * m.sx, (a.v - b.v) * m.sy);
				a.dist = Math.min(a.dist, b.dist + d);
				b.dist = Math.min(b.dist, a.dist + d);
			}
		}
	return { verts, faces, edges };
}

// 物理格子の局所アフィン変換を当てはめ、裏返しても縁の先まで外挿する。
// 切れ端の格子が一列しかない場合に備えて対角成分に微小量を足す。
function bind(w, a, ids, weights, waterWeights) {
	const u = a.u * w.nx - 0.5,
		v = a.v * w.ny - 0.5;
	const candidates = [];
	let total = 0,
		x = 0,
		y = 0;

	function add(c) {
		if (!c || c.part !== a.part) return;
		const dx = c.i - u,
			dy = c.j - v,
			r = dx * dx + dy * dy;
		if (r >= 4.5) return;
		const f = (1 - r / 4.5) ** 5;
		candidates.push({ c, f, dx, dy });
		total += f;
		x += f * dx;
		y += f * dy;
	}

	for (let j = Math.ceil(v - 2.13); j <= v + 2.13; j++) for (let i = Math.ceil(u - 2.13); i <= u + 2.13; i++) add(w.cell(i, j));
	a.first = ids.length;
	if (total < 1e-7) {
		ids.push(w.at(a.u, a.v, a.part));
		weights.push(1);
		waterWeights.push(1);
	} else {
		x /= total;
		y /= total;
		let xx = 0.014,
			xy = 0,
			yy = 0.014;
		for (const b of candidates) {
			b.dx -= x;
			b.dy -= y;
			b.f /= total;
			xx += b.f * b.dx * b.dx;
			xy += b.f * b.dx * b.dy;
			yy += b.f * b.dy * b.dy;
		}
		const det = xx * yy - xy * xy,
			kx = (x * yy - y * xy) / det,
			ky = (y * xx - x * xy) / det;
		for (const b of candidates) {
			ids.push(b.c.id);
			weights.push(b.f * (1 - kx * b.dx - ky * b.dy));
			waterWeights.push(b.f);
		}
	}
	a.last = ids.length;
}

// 面積に応じて隣接面の法線を足す。描画と指の判定に同じ法線を渡す。
function normals(p, triangles, out) {
	out.fill(0);
	for (let i = 0; i < triangles.length; i += 3) {
		const a = 3 * triangles[i],
			b = 3 * triangles[i + 1],
			c = 3 * triangles[i + 2];
		const x = p[b] - p[a],
			y = p[b + 1] - p[a + 1],
			z = p[b + 2] - p[a + 2];
		const u = p[c] - p[a],
			v = p[c + 1] - p[a + 1],
			w = p[c + 2] - p[a + 2];
		const nx = y * w - z * v,
			ny = z * u - x * w,
			nz = x * v - y * u;
		out[a] += nx;
		out[a + 1] += ny;
		out[a + 2] += nz;
		out[b] += nx;
		out[b + 1] += ny;
		out[b + 2] += nz;
		out[c] += nx;
		out[c + 1] += ny;
		out[c + 2] += nz;
	}
	for (let i = 0; i < out.length; i += 3) {
		const x = out[i],
			y = out[i + 1],
			z = out[i + 2];
		const f = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
		out[i] = x * f;
		out[i + 1] = y * f;
		out[i + 2] = z * f;
	}
	return out;
}

export function makeSurface(w) {
	const { verts, faces, edges } = footprint(w),
		m = w.mold;
	if (faces.length === 0) throw new PhotoError('photoTooThin');
	// 分割や細かな穴で輪郭が長くなった時は、壁の縦方向の分割数を抑える。
	const layers = clamp(2 * Math.floor(98000 / edges.length), 4, 24);
	const n = verts.length,
		count = 2 * n + (edges.length / 2) * (layers - 1);
	const uv = new Float32Array(count * 2),
		part = new Uint32Array(count);
	const rest = new Float32Array(count * 3),
		position = new Float32Array(count * 3),
		state = new Float32Array(count * 2);
	const material = new Float32Array(count * 3),
		index = [],
		ids = [],
		weights = [],
		waterWeights = [];
	let next = 2 * n;
	const at = (i, k) => (k === 0 ? i + n : k === layers ? i : verts[i].side + k - 1);
	for (let i = 0; i < n; i++) {
		const a = verts[i];
		bind(w, a, ids, weights, waterWeights);
		if (a.next !== -1) {
			a.side = next;
			next += layers - 1;
		}
		a.refHeight = 0;
		for (let j = a.first; j < a.last; j++) a.refHeight += weights[j] * w.cols[ids[j]].h;
		shape(i);
	}

	function shape(i) {
		const a = verts[i];
		const height = m.thickness * clamp(sampleRelief(m, a.s, a.t), 0.24, 2.2);
		if (a.height === height) return;
		a.height = height;
		a.delta = (height - a.refHeight) / Math.max(0.18, a.refHeight);
		// 同じ場所なら、分割で頂点の列挙順が変わっても同じ粗さにする。
		const seed = Math.imul(Math.round(a.u * 65536), 73856093) ^ Math.imul(Math.round(a.v * 65536), 19349663);
		const rng = seedRandom(seed);
		const radius = Math.min(a.rip ? 0.025 : 0.085, height * 0.18);
		const bevel = radius - Math.sqrt(radius * radius - Math.max(0, radius - a.dist) ** 2);
		const x = (a.u - 0.5) * m.sx,
			y = (0.5 - a.v) * m.sy;
		for (let k = 0; k <= layers; k += a.side ? 1 : layers) {
			const j = at(i, k),
				t = k / layers;
			const rough = a.rip ? 0.039 : 0.007;
			const bulge = Math.sin(t * Math.PI) * 0.008;
			const jitter = a.side ? rough : 0;
			const h = lerp(0.55 * bevel, height - bevel, t) + (rng() - 0.5) * (a.rip ? 0.036 : 0.008);
			rest[j * 3] = x + (rng() - 0.5) * jitter + bulge * x;
			rest[j * 3 + 1] = y + (rng() - 0.5) * jitter + bulge * y;
			rest[j * 3 + 2] = h;
			material[j * 3] = h / height;
			material[j * 3 + 1] = a.rip ? 1 : 0;
			material[j * 3 + 2] = Math.min(a.dist, 0.11);
			uv[j * 2] = a.u;
			uv[j * 2 + 1] = a.v;
			part[j] = a.part;
		}
	}

	for (let i = 0; i < faces.length; i += 3) {
		const a = faces[i],
			b = faces[i + 1],
			c = faces[i + 2];
		index.push(a, b, c, n + c, n + b, n + a);
	}
	for (let i = 0; i < edges.length; i += 2) for (let k = 0; k < layers; k++) {
			const a = edges[i],
				b = edges[i + 1];
			index.push(at(a, k), at(b, k), at(a, k + 1), at(a, k + 1), at(b, k), at(b, k + 1));
		}
	const triangles = new Uint32Array(index),
		normal = new Float32Array(count * 3);
	const axis = normals(rest, triangles, new Float32Array(count * 3));
	const projection = new Float64Array(9),
		deltas = new Float64Array(w.cols.length * 11);

	function update({ sculpt = false } = {}) {
		if (sculpt) {
			for (let i = 0; i < n; i++) shape(i);
			normals(rest, triangles, axis);
		}
		// 一つの区画を参照する頂点は多い。位置の差分を先に一度だけまとめる。
		for (const c of w.cols) {
			const off = 11 * c.id;
			for (let layer = 0; layer < 3; layer++) {
				const node = w.nodes[c.n + layer],
					o = off + layer * 3;
				deltas[o] = node.x - c.x;
				deltas[o + 1] = node.y - c.y;
				deltas[o + 2] = node.z - node.rz;
			}
			deltas[off + 9] = c.water / c.cap;
			deltas[off + 10] = c.press;
		}
		for (let i = 0; i < n; i++) {
			const a = verts[i];
			projection.fill(0);
			let wet = 0,
				press = 0;
			for (let j = a.first; j < a.last; j++) {
				const off = ids[j] * 11,
					f = weights[j];
				wet += waterWeights[j] * deltas[off + 9];
				press += waterWeights[j] * deltas[off + 10];
				for (let d = 0; d < 9; d++) projection[d] += f * deltas[off + d];
			}
			for (let k = 0; k <= layers; k += a.side ? 1 : layers) {
				const j = at(i, k),
					t = material[3 * j],
					o = t > 0.5 ? 3 : 0,
					s = t * 2 - o / 3;
				for (let d = 0; d < 3; d++) {
					position[3 * j + d] = rest[3 * j + d] + lerp(projection[o + d], projection[o + 3 + d], s);
				}
				// 写真に描き込んだ細かな起伏も厚さと傾きに追随させる。
				const delta = t * a.delta;
				for (let d = 0; d < 3; d++) position[3 * j + d] += delta * (projection[6 + d] - projection[d]);
				state[2 * j] = wet;
				state[2 * j + 1] = press;
			}
		}
		normals(position, triangles, normal);
	}

	update();
	return {
		position,
		uv,
		state,
		rest,
		material,
		index: triangles,
		part,
		normal,
		axis,
		update,
		wallStart: faces.length * 2,
		layers,
	};
}
