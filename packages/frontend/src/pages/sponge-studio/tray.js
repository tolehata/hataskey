// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { clamp, seedRandom, indexAt, sample } from './mold.js';

// 1粒は浅い水柱。水平の流れには粒同士の圧力、表面張力、粘性を使う。
// 描画側がこの密度を連続面に復元する。全ての質量は mL で保持する。
const portion = 0.072,
	spacing = 0.118,
	bin = 0.226;
const dew = [
	[-2.84, -1.34, 0.102],
	[-2.62, -1.49, 0.038],
	[-3.17, -1.58, 0.049],
	[-2.89, -1.05, 0.025],
	[-1.88, -2.1, 0.067],
	[-1.99, -2.25, 0.026],
	[1.29, -1.81, 0.06],
	[1.53, -1.89, 0.025],
	[1.74, -1.72, 0.033],
	[2.41, 0.87, 0.045],
	[2.58, 0.98, 0.097],
	[2.88, 1.43, 0.029],
	[2.62, 1.18, 0.022],
	[1.32, 2.15, 0.074],
	[1.22, 2.39, 0.023],
	[-1.53, 2.07, 0.088],
	[-1.84, 2.29, 0.033],
];
const mass = (points) => {
	let total = 0;
	for (const p of points) total += p.m;
	return total;
};
const nearestLayer = (w, c) => {
	let n = w.nodes[c.n];
	for (let l = 1; l < 3; l++) if (w.nodes[c.n + l].z < n.z) n = w.nodes[c.n + l];
	return n;
};

function contain(p, { x, y }) {
	if (Math.abs(p.x) > x) {
		p.x = clamp(p.x, -x, x);
		p.vx *= -0.23;
	}
	if (Math.abs(p.y) > y) {
		p.y = clamp(p.y, -y, y);
		p.vy *= -0.23;
	}
}

// 接地した点を原点に、滴の位置を素材座標へ戻す。切れ目をまたがずに
// 同じ層の近傍だけで二つの接線を求める。横倒しでも鉛直成分を捨てない。
function touches(w, n, p, x, y) {
	const c = n.col,
		m = w.mold;
	const neighbor = (d) => (d?.part === c.part ? w.nodes[d.n + n.layer] : n);
	const l = neighbor(w.cell(c.i - 1, c.j)),
		r = neighbor(w.cell(c.i + 1, c.j));
	const t = neighbor(w.cell(c.i, c.j - 1)),
		b = neighbor(w.cell(c.i, c.j + 1));
	const du = (r.col.i - l.col.i || 1) / w.nx,
		dv = (b.col.j - t.col.j || 1) / w.ny;
	let ax = r.x - l.x,
		ay = r.y - l.y,
		az = r.z - l.z;
	let bx = b.x - t.x,
		by = b.y - t.y,
		bz = b.z - t.z;
	// 細い切れ端が一列だけ残っていたら、列と厚みの両方に直交する向きを補う。
	if (l === r || t === b) {
		const low = w.nodes[c.n],
			high = w.nodes[c.n + 2];
		const x0 = high.x - low.x,
			y0 = high.y - low.y,
			z0 = high.z - low.z;
		const sx = ax + bx,
			sy = ay + by,
			sz = az + bz;
		const i = sy * z0 - sz * y0,
			j = sz * x0 - sx * z0,
			k = sx * y0 - sy * x0;
		const d = Math.hypot(i, j, k);
		if (d < 1e-8) return x * x + y * y <= (0.8 * Math.cbrt(p.m / 71)) ** 2 && inside(c.u, c.v);
		if (l === r) {
			ax = (-i * w.dx) / d;
			ay = (-j * w.dx) / d;
			az = (-k * w.dx) / d;
		} else {
			bx = (i * w.dy) / d;
			by = (j * w.dy) / d;
			bz = (k * w.dy) / d;
		}
	}
	const aa = ax * ax + ay * ay + az * az + 1e-8,
		bb = bx * bx + by * by + bz * bz + 1e-8,
		ab = ax * bx + ay * by + az * bz;
	const det = aa * bb - ab * ab;
	const ux = ((bb * ax - ab * bx) * du) / det,
		uy = ((bb * ay - ab * by) * du) / det;
	const vx = ((aa * bx - ab * ax) * dv) / det,
		vy = ((aa * by - ab * ay) * dv) / det;
	const u = c.u + x * ux + y * uy,
		v = c.v + x * vx + y * vy;

	function inside(u, v) {
		return (
			u >= 0 &&
			u <= 1 &&
			v >= 0 &&
			v <= 1 &&
			m.mask[indexAt(m, u, v)] >= 128 &&
			sample(m, m.mask, u, v) >= 128 &&
			w.partAt(u, v) === c.part
		);
	}

	if (inside(u, v)) return true;
	// 中心が穴や外周に出ても、滴の内側に縁がかかれば水に触れる。
	const radius = 0.8 * Math.cbrt(p.m / 71);
	for (let i = 0; i < 8; i++) {
		const dx = radius * Math.cos((i * Math.PI) / 4),
			dy = radius * Math.sin((i * Math.PI) / 4);
		if (inside(u + dx * ux + dy * uy, v + dx * vx + dy * vy)) return true;
	}
	return false;
}

export class Tray {
	constructor(mode, w) {
		this.mode = mode;
		this.points = [];
		this.air = [];
		this.waves = [];
		this.buckets = new Int32Array(8192);
		this.rand = seedRandom(5684);
		this.version = 0;
		this.moving = 0;
		this.bounds = w.bounds;
		this.lastWave = -1;
		if (mode === true) {
			this.seed(w);
			this.neighbors();
			this.points = this.points.filter((p) => p.m > 0);
		}
	}
	get volume() {
		return mass(this.points);
	}
	get flying() {
		return mass(this.air);
	}
	get active() {
		return !!(this.air.length || this.waves.length || this.moving > 0);
	}
	add(x, y, m, vx = 0, vy = 0, hold = 0, source = null) {
		const p = {
			x,
			y,
			m,
			vx,
			vy,
			hold,
			source,
			ax: 0,
			ay: 0,
			next: 0,
			node: null,
			d2: 0,
			neighbors: 0,
			size: 1,
			streak: 0,
			angle: 0,
			blend: 0,
		};
		contain(p, this.bounds);
		this.points.push(p);
		return p;
	}
	seed(w) {
		const open = (x, y) =>
			Math.abs(x) < w.bounds.x - 0.09 &&
			Math.abs(y) < w.bounds.y - 0.09 &&
			(Math.abs(x - w.pos[0]) > w.mold.sx * 0.5 + 0.135 || Math.abs(y - w.pos[1]) > w.mold.sy * 0.5 + 0.135);
		const pool = (cx, cy, a, b, phase) => {
			for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
					const u = spacing * (i + 0.5 * (j & 1)),
						v = spacing * j * 0.866;
					const x = cx + u + (this.rand() - 0.5) * 0.027,
						y = cy + v + (this.rand() - 0.5) * 0.027;
					const angle = Math.atan2(v / b, u / a) + phase;
					if (!open(x, y) || Math.hypot(u / a, v / b) > 1 + 0.18 * Math.sin(3 * angle) + 0.11 * Math.cos(5 * angle)) continue;
					this.add(x, y, portion * (0.89 + this.rand() * 0.19));
				}
		};
		pool(-2.76, -1.05, 0.387, 0.664, 0.61);
		// 縦長の写真でも手前のふちに水を残す。
		pool(-1.07, Math.min(-2.02, -w.mold.sy * 0.5 - 0.3), 0.725, 0.289, 1.9);
		for (const [x, y, r] of dew) if (open(x, y)) this.add(x, y, 71 * r * r * r);
	}
	wave(x, y, power, t) {
		if (t - this.lastWave < 0.045) return;
		this.lastWave = t;
		this.waves.push({ x, y, power: clamp(power, 0.16, 1), start: t });
	}
	pour(w, x, y, ml) {
		if (
			this.mode === 'catch' ||
			!Number.isFinite(x + y + ml) ||
			ml <= 0 ||
			Math.abs(x) > w.bounds.x ||
			Math.abs(y) > w.bounds.y
		) return 0;
		const amount = Math.min(ml, Math.max(0, 52 - this.volume - this.flying));
		if (amount < 1e-8) return 0;
		const count = Math.ceil(amount / portion);
		for (let i = 0; i < count; i++) {
			const a = i * 2.39996 + this.rand() * 0.4,
				r = Math.sqrt(i) * 0.057;
			const u = Math.cos(a),
				v = Math.sin(a),
				s = (0.36 + this.rand()) * Math.min(1, amount * 1.5);
			this.add(x + u * r, y + v * r, amount / count, u * s, v * s);
		}
		this.wave(x, y, 0.45 + amount * 0.11, w.time);
		this.version++;
		this.moving = 0.65;
		w.awake();
		return amount;
	}
	// 到達しやすい縁を同じ切れ端の接地層から選ぶ。裏面・切断面も出口になる。
	outlet(w, c) {
		if (this.topology !== w.version) {
			this.topology = w.version;
			this.edges = w.cols.filter(
				(d) =>
					w.cell(d.i - 1, d.j)?.part !== d.part ||
					w.cell(d.i + 1, d.j)?.part !== d.part ||
					w.cell(d.i, d.j - 1)?.part !== d.part ||
					w.cell(d.i, d.j + 1)?.part !== d.part,
			);
		}
		let best = null,
			min = Infinity;
		for (const d of this.edges) if (d.part === c.part) {
				const n = nearestLayer(w, d);
				// 中央を絞って出口が同じ距離にあるときは片側だけに集中させない。
				const distance = (d.x - c.x) ** 2 + (d.y - c.y) ** 2 + 2 * n.z * n.z + 0.034 * this.rand();
				if (distance < min) {
					min = distance;
					best = n;
				}
			}
		return best;
	}
	squeeze(w, event, c) {
		const { amount, speed, p, part } = event;
		const n = nearestLayer(w, c),
			rand = this.rand;
		const seated =
			n.z < 0.009 ||
			(n.z < 0.43 &&
				w.nodes.some((v) => v.col.part === part && v.z < 0.009 && (v.x - n.x) ** 2 + (v.y - n.y) ** 2 < 1.21));
		if (this.mode === 'catch' || !seated) {
			// 空中の水とゲームの計量用は、個々の圧力中心の直下へ。
			this.air.push({
				x: p[0],
				y: p[1],
				z: Math.max(n.z, 0.082),
				m: amount,
				part,
				vx: clamp((n.x - n.px) * 36, -4, 4) + (rand() - 0.5) * 0.26,
				vy: clamp((n.y - n.py) * 36, -4, 4) + (rand() - 0.5) * 0.26,
				vz: -0.42,
			});
			return;
		}
		const edge = this.outlet(w, c);
		const dx = edge.x - 0.84 * n.x - 0.16 * p[0],
			dy = edge.y - 0.84 * n.y - 0.16 * p[1];
		const angle = (dx * dx + dy * dy > 0.00023 ? Math.atan2(dy, dx) : rand() * 6.283) + (rand() - 0.5) * 1.53;
		const u = Math.cos(angle),
			v = Math.sin(angle);
		const x = edge.x + u * 0.132,
			y = edge.y + v * 0.132;
		const force = (1.6 + 4.1 * speed) * (0.43 + 0.65 * rand());
		// スポンジの下に残る分と、縁を抜けて流れ出る分と飛沫を分ける。
		const mist = amount * (0.067 + 0.098 * speed),
			under = amount * 0.33;
		this.add(n.x + (rand() - 0.5) * 0.31, n.y + (rand() - 0.5) * 0.31, under, 0.2 * u, 0.2 * v, 0.17, c);
		this.add(x, y, amount - under - mist, u * force, v * force, 0.36, c);
		this.air.push({
			x,
			y,
			z: Math.max(0.029, edge.z),
			vx: u * force * 0.55,
			vy: v * force * 0.55,
			vz: 0.91 + rand() * 4.6 * speed,
			m: mist,
			part,
		});
		this.wave(x, y, speed, w.time);
	}
	land(w, dt, gx, gy) {
		const air = this.air;
		for (let i = air.length - 1; i >= 0; i--) {
			const p = air[i];
			p.vx += gx;
			p.vy += gy;
			p.vz -= 24 * dt;
			p.x += dt * p.vx;
			p.y += dt * p.vy;
			p.z += dt * p.vz;
			contain(p, w.bounds);
			if (p.z > 0) continue;
			air.splice(i, 1);
			if (this.mode === 'catch') {
				// 着水は一度きり。回収にもこぼした量にも同じ着水イベントを使う。
				w.emit({ type: 'land', p: [p.x, p.y, 0], amount: p.m, speed: -p.vz, part: p.part });
			} else {
				this.add(p.x, p.y, p.m, p.vx * 0.54, p.vy * 0.54, 0.23);
				this.wave(p.x, p.y, -p.vz * 0.17, w.time);
			}
		}
	}
	// 近接粒の相互作用。細かな水は一粒にまとめ、位置・運動量も質量で配分する。
	neighbors() {
		const { points, buckets } = this;
		buckets.fill(0);
		for (let k = 0; k < points.length; k++) {
			const p = points[k],
				x = Math.floor(p.x / bin),
				y = Math.floor(p.y / bin);
			p.ax = p.ay = 0;
			p.neighbors = 0;
			p.node = null;
			p.d2 = Infinity;
			p.size = Math.min(1, Math.sqrt(p.m / portion));
			const key = (x + 96 * y) & 8191;
			for (let i = -1; i <= 1 && p.m; i++) for (let j = -1; j <= 1; j++) {
					for (let h = buckets[(key + i + 96 * j) & 8191]; h; h = points[h - 1].next) {
						const q = points[h - 1];
						const a = p.x - q.x,
							b = p.y - q.y,
							d2 = a * a + b * b;
						if (d2 > bin * bin || !q.m) continue;
						const total = p.m + q.m;
						// まだ吸えない飛沫は、隣の水と同じ水面を作っても質量は別に追う。
						if (d2 < 0.0073 && total <= portion * 1.04 && p.source === q.source && !!p.hold === !!q.hold) {
							const f = p.m / total;
							q.x += a * f;
							q.y += b * f;
							q.vx += (p.vx - q.vx) * f;
							q.vy += (p.vy - q.vy) * f;
							q.hold = Math.max(p.hold, q.hold);
							q.m = total;
							q.size = Math.min(1, Math.sqrt(total / portion));
							p.m = 0;
							break;
						}
						const d = Math.sqrt(d2) || 0.0001;
						const rest = spacing * (0.52 + 0.24 * (p.size + q.size));
						if (d > 1.87 * rest) continue;
						const push = rest - d,
							rel = 1 - d / (rest * 1.87);
						const force = push > 0 ? 735 * push : -22 * rel * Math.min(0.13, -push * 5);
						const ax = (a / d) * force + (q.vx - p.vx) * rel * 5,
							ay = (b / d) * force + (q.vy - p.vy) * rel * 5;
						const f = q.m / total;
						p.ax += f * ax;
						p.ay += f * ay;
						q.ax -= (1 - f) * ax;
						q.ay -= (1 - f) * ay;
						p.neighbors++;
						q.neighbors++;
					}
				}
			if (p.m) {
				p.next = buckets[key];
				buckets[key] = k + 1;
			}
		}
	}
	contacts(w) {
		const { points, buckets } = this;
		const radius = Math.min(bin, Math.hypot(w.dx, w.dy) * 0.51 + 0.019);
		for (const n of w.nodes) {
			if (n.z > 0.007) continue;
			// 横倒しの側面だけは層間を線分で補う。同一区画内で隣り合い、
			// 両方とも接地している場合に限る。通常は一点の近くを調べればよい。
			const next = n.layer < 2 ? w.nodes[n.id + 1] : null;
			const end = next && next.col === n.col && next.z <= 0.007 ? next : n;
			const dx = end.x - n.x,
				dy = end.y - n.y,
				len2 = dx * dx + dy * dy;
			const x0 = Math.floor((Math.min(n.x, end.x) - radius) / bin),
				x1 = Math.floor((Math.max(n.x, end.x) + radius) / bin);
			const y0 = Math.floor((Math.min(n.y, end.y) - radius) / bin),
				y1 = Math.floor((Math.max(n.y, end.y) + radius) / bin);
			for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
					for (let h = buckets[(i + 96 * j) & 8191]; h; h = points[h - 1].next) {
						const p = points[h - 1];
						const x = p.x - n.x,
							y = p.y - n.y,
							t = len2 ? clamp((x * dx + y * dy) / len2) : 0;
						const d2 = (x - t * dx) ** 2 + (y - t * dy) ** 2;
						if (d2 < radius * radius && d2 < p.d2 && touches(w, n, p, x - t * dx, y - t * dy)) {
							p.d2 = d2;
							p.node = n;
							p.blend = t;
						}
					}
				}
		}
	}
	exchange(w, p, n, dt) {
		const c = n.col,
			full = clamp(c.water / c.cap);
		let { x, y, z, px, py, pz } = n;
		if (p.blend) {
			const b = w.nodes[n.id + 1],
				t = p.blend;
			x += (b.x - x) * t;
			y += (b.y - y) * t;
			z += (b.z - z) * t;
			px += (b.px - px) * t;
			py += (b.py - py) * t;
			pz += (b.pz - pz) * t;
		}
		const vx = (x - px) / dt,
			vy = (y - py) / dt,
			speed = Math.sqrt(vx * vx + vy * vy);
		// 圧縮中に同じ水が出入りし続けない。開いた気孔の量だけ吸い上げる。
		const returning =
			p.source && p.source.part === c.part && (p.source === c || (c.source === p.source.id && c.load > 0.012));
		if (!p.hold && !returning && c.press < 0.055 && c.load < 0.055 && full < 1 - 1e-7) {
			const speedFactor = Math.max(0.32, 1 - 0.29 * speed);
			const uptake = Math.min(p.m, c.cap - c.water, c.cap * dt * 2.28 * (1 - full * full) * speedFactor);
			if (uptake > 0) {
				c.water += uptake;
				p.m -= uptake;
				if (uptake > 0.00014) this.moving = 0.18;
			}
			if (speed > 0.26 && p.m > 0 && p.m < 0.009 && !p.streak) {
				p.streak = clamp(speed * 0.61, 0.38, 1);
				p.angle = Math.atan2(vy, vx);
				p.hold = 0.56;
			}
		}
		// 含水量が多いほど流れに抗う。着地した層の横速度と衝撃を伝える。
		const drag = dt * (4 + 15 * full + 13 * c.press);
		p.vx += (vx - p.vx) * drag;
		p.vy += (vy - p.vy) * drag;
		const impact = Math.max(0, Math.abs(pz - z) / dt - 0.49);
		if (impact > 0.21 || speed > 0.42) {
			const bounce = Math.min(1.8, impact * 0.32);
			const k = bounce / (Math.sqrt(p.d2) + 0.008);
			p.vx += (p.x - x) * k;
			p.vy += (p.y - y) * k;
			this.wave(p.x, p.y, 0.2 * speed + bounce, w.time);
		}
	}
	step(w, dt) {
		const gx = clamp(w.tilt[0], -1, 1) * dt * 24,
			gy = clamp(w.tilt[1], -1, 1) * dt * 24;
		this.land(w, dt, gx, gy);
		while (this.waves.length && w.time - this.waves[0].start > 0.49) this.waves.shift();
		this.moving = Math.max(0, this.moving - dt);
		if (!this.points.length) return;
		this.neighbors();
		this.contacts(w);
		let count = 0;
		for (const p of this.points) {
			if (!p.m) continue;
			p.hold = Math.max(0, p.hold - dt);
			if (p.source && p.source.press < 0.055) p.source = null;
			if (p.node) this.exchange(w, p, p.node, dt);
			if (!p.m) continue;
			p.vx = clamp(0.917 * p.vx + dt * p.ax + gx, -6, 6);
			p.vy = clamp(0.917 * p.vy + dt * p.ay + gy, -6, 6);
			if (p.vx * p.vx + p.vy * p.vy < 0.0014) p.vx = p.vy = 0;
			else {
				const x = p.x,
					y = p.y;
				p.x += p.vx * dt;
				p.y += p.vy * dt;
				contain(p, w.bounds);
				if ((p.x - x) ** 2 + (p.y - y) ** 2 > 1.6e-7) this.moving = 0.12;
			}
			this.points[count++] = p;
		}
		this.points.length = count;
		this.version++;
	}
}
