// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { PhotoError, clamp, lerp, sample, sampleRelief, indexAt, seedRandom } from './mold.js';
import { corners, untangle } from './elastic.js';
import { Tray } from './tray.js';

const STEP = 1 / 90;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const axes = ['x', 'y', 'z'];
const vector = (p) => [p.x, p.y, p.z];
const rotate = (v, axis, a) => {
	const [x, y, z] = v,
		[i, j, k] = axis,
		c = Math.cos(a),
		s = Math.sin(a),
		q = (i * x + j * y + k * z) * (1 - c);
	return [
		x * c + s * (j * z - k * y) + q * i,
		y * c + s * (k * x - i * z) + q * j,
		z * c + s * (i * y - j * x) + q * k,
	];
};
export function cutValue(cut, x, y) {
	const a = x - cut.x,
		b = y - cut.y,
		t = -a * cut.dy + b * cut.dx;
	return (
		a * cut.dx +
		b * cut.dy +
		cut.rough * (0.031 * Math.sin(t * 14 + cut.phase) + 0.017 * Math.sin(t * 33) + 0.009 * Math.cos(t * 73 + cut.phase))
	);
}

export class World {
	constructor(mold, options = {}) {
		this.mold = mold;
		this.bounds = options.bounds || { x: 3.76, y: 2.78, z: 4.1 };
		this.nodes = [];
		this.cols = [];
		this.links = [];
		this.flow = [];
		this.time = 0;
		this.lag = 0;
		this.snooze = 0;
		this.sleeping = false;
		this.still = 0;
		this.tilt = [0, 0];
		this.grips = new Map();
		this.events = [];
		this.cuts = [];
		this.fibres = [];
		this.tickId = 0;
		this.version = 0;
		this.rng = seedRandom(194);
		this.released = 0;
		this.tear = null;
		this.ids = 1;
		this.lastImpact = -1;
		this.pos = options.pos || [0, 0, 0];
		const n = options.grid ?? 24;
		this.nx = Math.max(3, Math.round((n * mold.sx) / mold.span));
		this.ny = Math.max(3, Math.round((n * mold.sy) / mold.span));
		this.dx = mold.sx / this.nx;
		this.dy = mold.sy / this.ny;
		this.grid = new Int32Array(this.nx * this.ny).fill(-1);
		this.build();
		this.floor = options.floor ? new Tray(options.floor, this) : null;
		if (options.water) this.fill(options.water);
	}
	build() {
		const { mold: m, nx, ny, dx, dy } = this;
		for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
				const u = (i + 0.5) / nx,
					v = (j + 0.5) / ny,
					x = (u - 0.5) * m.sx,
					y = (0.5 - v) * m.sy;
				// 補間点の周囲も調べて、細い線のつなぎ目を残す。
				let active = 0,
					depth = 0,
					tag = 0;
				for (let k = -1; k <= 1; k++) for (let l = -1; l <= 1; l++) {
						const s = u + (k * 0.32) / nx,
							t = v + (l * 0.32) / ny;
						if (sample(m, m.mask, s, t) < 128) continue;
						active++;
						depth += sampleRelief(m, s, t);
						if (m.tag?.[indexAt(m, s, t)]) tag++;
					}
				if (active < 2) continue;
				const h = m.thickness * clamp(depth / active, 0.24, 2.2);
				const vol = (h * dx * dy * active) / 9;
				const col = {
					id: this.cols.length,
					i,
					j,
					u,
					v,
					x,
					y,
					h,
					n: this.nodes.length,
					part: 0,
					source: null,
					dry: vol * 1.52,
					cap: vol * 6.35,
					water: 0,
					press: 0,
					load: 0,
					tag,
					rate: 0,
					strong: 0,
				};
				this.grid[j * nx + i] = col.id;
				this.cols.push(col);
				for (let z = 0; z < 3; z++) {
					const a = x + this.pos[0],
						b = y + this.pos[1],
						c = h * z * 0.5 + this.pos[2] + 0.012;
					this.nodes.push({
						x: a,
						y: b,
						z: c,
						px: a,
						py: b,
						pz: c,
						rx: x,
						ry: y,
						rz: h * z * 0.5,
						col,
						inv: 1,
						layer: z,
						id: this.nodes.length,
					});
				}
			}
		if (this.cols.length < 4) throw new PhotoError('photoTooThin');
		const connect = (a, b, k) => {
			const xx = a.rx - b.rx,
				yy = a.ry - b.ry,
				zz = a.rz - b.rz;
			this.links.push({
				a,
				b,
				k,
				flat: xx * xx + yy * yy,
				vert: zz * zz,
				len: Math.hypot(xx, yy, zz),
				target: 0,
				lambda: 0,
			});
		};
		const p = (col, z) => this.nodes[col.n + z];
		for (const c of this.cols) {
			connect(p(c, 0), p(c, 1), 1.65);
			connect(p(c, 1), p(c, 2), 1.65);
			connect(p(c, 0), p(c, 2), 0.46);
			for (const [di, dj] of [
				[1, 0],
				[0, 1],
				[1, 1],
				[-1, 1],
				[2, 0],
				[0, 2],
			]) {
				const b = this.cell(c.i + di, c.j + dj);
				if (!b) continue;
				const bend = di === 2 || dj === 2,
					diag = !!(di && dj);
				if (bend && !this.cell(c.i + di / 2, c.j + dj / 2)) continue;
				if (diag && !this.cell(c.i + di, c.j) && !this.cell(c.i, c.j + dj)) continue;
				for (let z = 0; z < 3; z++) connect(p(c, z), p(b, z), bend ? 3.4 : diag ? 1.8 : 0.55);
				if (bend || diag) continue;
				this.flow.push([c, b]);
				for (let z = 0; z < 2; z++) {
					connect(p(c, z), p(b, z + 1), 1.65);
					connect(p(c, z + 1), p(b, z), 1.65);
				}
				// 厚い板のせん断を抑え、急な折れをほどく。
				const far = this.cell(c.i + di * 3, c.j + dj * 3);
				if (far && this.cell(c.i + di * 2, c.j + dj * 2)) {
					connect(p(c, 0), p(far, 2), 3.3);
					connect(p(c, 2), p(far, 0), 3.3);
				}
			}
		}
		this._partLeaves = new Map();
		this._material = this._partRegion(this._assignParts().get(0));
		this._buckets = null;
	}
	_assignParts() {
		const parent = Int32Array.from(this.cols, (c) => c.id);
		const root = (id) => {
			while (parent[id] !== id) {
				parent[id] = parent[parent[id]];
				id = parent[id];
			}
			return id;
		};
		// 同じ区画の三層は常に結合しているため、区画間の物理リンクで連結成分を求める。
		for (const { a, b } of this.links) if (a.col !== b.col) parent[root(b.col.id)] = root(a.col.id);

		const components = new Map(),
			byOldPart = new Map();
		for (const c of this.cols) {
			const key = root(c.id);
			let component = components.get(key);
			if (!component) {
				const siblings = byOldPart.get(c.part) ?? [];
				component = { id: siblings.length ? this.ids++ : c.part, cols: [] };
				siblings.push(component);
				byOldPart.set(c.part, siblings);
				components.set(key, component);
			}
			c.part = component.id;
			component.cols.push(c);
		}
		this._partCount = components.size;
		this._corners = corners(this);
		return byOldPart;
	}
	_partRegion(components) {
		const leaves = components.map(({ id }) => {
			const leaf = { id };
			this._partLeaves.set(id, leaf);
			return leaf;
		});
		if (leaves.length === 1) return leaves[0];

		const { nx, ny } = this;
		const cells = new Array(nx * ny);
		const anchors = components.flatMap(({ cols }, k) => cols.map((c) => ({ i: c.i, j: c.j, leaf: leaves[k] })));
		for (const a of anchors) cells[a.j * nx + a.i] = a.leaf;
		for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
				const key = j * nx + i;
				if (cells[key]) continue;
				let nearest = Infinity;
				for (const a of anchors) nearest = Math.min(nearest, (a.i - i) ** 2 + (a.j - j) ** 2);
				// セル内の移動で最短距離の順位が変わり得る候補だけを残す。
				const limit = (Math.sqrt(nearest) + Math.SQRT2) ** 2;
				const candidates = anchors.filter((a) => (a.i - i) ** 2 + (a.j - j) ** 2 <= limit);
				const leaf = candidates[0].leaf;
				cells[key] = candidates.every((a) => a.leaf === leaf) ? leaf : candidates;
			}
		return {
			pick(u, v) {
				const x = clamp(u || 0) * nx - 0.5,
					y = clamp(v || 0) * ny - 0.5;
				const i = Math.min(nx - 1, Math.floor(x + 0.5)),
					j = Math.min(ny - 1, Math.floor(y + 0.5));
				const cell = cells[j * nx + i];
				if (!Array.isArray(cell)) return cell;
				let leaf,
					min = Infinity;
				for (const a of cell) {
					const d = (a.i - x) ** 2 + (a.j - y) ** 2;
					if (d < min) {
						min = d;
						leaf = a.leaf;
					}
				}
				return leaf;
			},
		};
	}
	cell(i, j) {
		if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return null;
		return this.cols[this.grid[j * this.nx + i]];
	}
	partAt(u, v) {
		let region = this._material;
		while (region.cut || region.pick) {
			if (region.cut) {
				const value = cutValue(region.cut, (u - 0.5) * this.mold.sx, (0.5 - v) * this.mold.sy);
				region = value > 0 ? region.right : region.left;
			} else region = region.pick(u, v);
		}
		return region.id;
	}
	at(u, v, part = this.partAt(u, v)) {
		const direct = this.cell(Math.floor(u * this.nx), Math.floor(v * this.ny));
		if (direct && direct.part === part) return direct.id;
		let best = -1,
			min = Infinity;
		for (const c of this.cols) if (c.part === part || part === null) {
				const d = ((c.u - u) * this.nx) ** 2 + ((c.v - v) * this.ny) ** 2;
				if (d < min) {
					min = d;
					best = c.id;
				}
			}
		return best < 0 && part !== null ? this.at(u, v, null) : best;
	}
	position(id, z = 2) {
		return vector(this.nodes[this.cols[id].n + z]);
	}
	thickness(id) {
		return distance(this.position(id), this.position(id, 0));
	}
	pieces() {
		const result = new Map();
		for (const c of this.cols) {
			if (!result.has(c.part)) result.set(c.part, { id: c.part, dry: 0, water: 0, tag: 0, cols: [], center: [0, 0, 0] });
			const part = result.get(c.part),
				pos = this.nodes[c.n + 1];
			part.dry += c.dry;
			part.water += c.water;
			part.cols.push(c.id);
			part.tag += c.tag;
			for (let k = 0; k < 3; k++) part.center[k] += pos[axes[k]] * (c.dry + c.water);
		}
		for (const p of result.values()) {
			p.mass = p.dry + p.water;
			p.center = p.center.map((x) => x / p.mass);
		}
		return [...result.values()];
	}
	totals() {
		let dry = 0,
			water = 0,
			cap = 0;
		for (const c of this.cols) {
			dry += c.dry;
			water += c.water;
			cap += c.cap;
		}
		return { dry, water, cap, released: this.released, floor: this.floor?.volume ?? 0, air: this.floor?.flying ?? 0 };
	}
	awake() {
		this.sleeping = false;
		this.still = 0;
	}
	fill(amount) {
		const level = clamp(amount / this.totals().cap);
		for (const c of this.cols) c.water = c.cap * level;
		this.awake();
	}
	pour(x, y, ml) {
		return this.floor?.pour(this, x, y, ml) ?? 0;
	}
	wet(id, ml, radius = 0.79) {
		const c = this.cols[id];
		if (!c || ml <= 0 || !Number.isFinite(ml)) return 0;
		if (this.floor) {
			const { cap, water, floor, air } = this.totals();
			ml = Math.min(ml, Math.max(0, cap + 52 - water - floor - air));
		}
		const cells = [];
		for (const d of this.cols) if (d.part === c.part) {
				const f = 1 - ((d.x - c.x) ** 2 + (d.y - c.y) ** 2) / radius ** 2;
				if (f > 0) cells.push({ col: d, w: f * f + 0.028 });
			}
		let left = ml;
		for (let n = 0; n < 8 && left > 1e-7; n++) {
			let weight = 0;
			for (const d of cells) if (d.col.water < d.col.cap - 1e-9) weight += d.w;
			if (!weight) break;
			const portion = left / weight;
			for (const d of cells) {
				const delta = Math.min(d.col.cap - d.col.water, d.w * portion, left);
				d.col.water += delta;
				left -= delta;
			}
		}
		this.awake();
		return clamp(ml - left, 0, ml);
	}
	grab(key, id, layer = 2) {
		if (!this.cols[id]) return;
		const c = this.cols[id];
		const pos = this.position(id, layer);
		const patch = [];
		for (const d of this.cols) if (d.part === c.part) {
				const dist = Math.hypot(d.x - c.x, d.y - c.y);
				if (dist > 0.79) continue;
				for (let i = 0; i < 3; i++) {
					const n = this.nodes[d.n + i];
					patch.push({
						n,
						offset: [n.x - pos[0], n.y - pos[1], n.z - pos[2]],
						w: Math.exp(-dist * dist * 6.3) * (i === layer ? 1 : 0.19),
					});
				}
			}
		// 入力側は指を最初に置いた start から移動量を測る。二点の距離と
		// 回転だけは、相手の指が加わった時の位置と向きから測り直す。
		for (const other of this.grips.values()) if (other.kind === 'grab' && other.c.part === c.part) {
				other.pairStart = other.target;
				other.baseYaw = other.yaw;
				other.baseTurn = other.angle;
			}
		this.grips.set(key, {
			kind: 'grab',
			key,
			id,
			c,
			start: pos,
			target: [...pos],
			patch,
			layer,
			angle: 0,
			pairStart: pos,
			yaw: 0,
			baseYaw: 0,
			baseTurn: 0,
		});
		this.awake();
	}
	press(key, id, force = 0.75, layer = 2, normal = null) {
		const c = this.cols[id];
		if (!c) return;
		const pos = this.position(id, layer);
		this.grips.set(key, { kind: 'press', key, id, c, force: clamp(force), target: pos, layer, normal });
		this.awake();
	}
	move(key, target) {
		const g = this.grips.get(key);
		if (!g || !target.every(Number.isFinite)) return;
		g.target = target.map((x, i) => clamp(x, i === 2 ? 0.015 : -8, i === 2 ? this.bounds.z : 8));
		this.awake();
	}
	turn(key, a) {
		const g = this.grips.get(key);
		if (g) {
			g.angle = clamp(a, -3.7, 3.7);
			this.awake();
		}
	}
	release(key, velocity = null) {
		const g = this.grips.get(key);
		if (!g) return;
		this.grips.delete(key);
		// 一方の指が離れても、残った指の接触面はその向きのまま。
		// 厚み方向のひねりと圧縮だけを数ステップかけて緩める。
		if (g.kind === 'grab') for (const h of this.grips.values()) {
				if (h.kind === 'grab' && h.c.part === g.c.part) h.relax = 0.94;
			}
		if (g.kind === 'grab' && velocity?.every(Number.isFinite)) {
			const m = g.c.part,
				dir = velocity.map((x) => clamp(x, -16, 16));
			const piece = this.pieces().find((p) => p.id === m);
			const v = 1 / (1 + (0.11 * piece.water) / piece.dry);
			for (const id of piece.cols) {
				const c = this.cols[id];
				const gain = (0.46 + 0.62 * Math.exp(-((c.x - g.c.x) ** 2 + (c.y - g.c.y) ** 2) * 0.74)) * v;
				for (let z = 0; z < 3; z++) {
					const n = this.nodes[c.n + z];
					n.px = n.x - (n.x - n.px) * 0.32 - dir[0] * gain * STEP;
					n.py = n.y - (n.y - n.py) * 0.32 - dir[1] * gain * STEP;
					n.pz = n.z - (n.z - n.pz) * 0.32 - dir[2] * gain * STEP;
				}
			}
		}
		this.tear = null;
		this.awake();
	}
	cancel() {
		this.grips.clear();
		this.tear = null;
		for (const n of this.nodes) {
			n.px = n.x;
			n.py = n.y;
			n.pz = n.z;
		}
		this.awake();
	}
	emit(event) {
		if (this.events.length < 500 || event.type === 'land') this.events.push(event);
	}
	// 先に端をつかんだ場合でも、裂け目は二点の間を走る。初期状態の面上で切る。
	tearBetween(a, b, at = null) {
		if (!a || !b || a.part !== b.part || this.cuts.length >= 31) return false;
		const l = Math.hypot(b.x - a.x, b.y - a.y);
		if (l < 0.12) return false;
		const cut = {
			from: a.part,
			to: this.ids,
			x: at?.[0] ?? (a.x + b.x) / 2,
			y: at?.[1] ?? (a.y + b.y) / 2,
			dx: (b.x - a.x) / l,
			dy: (b.y - a.y) / l,
			phase: this.rng() * 6,
			rough: 1,
		};
		const sorted = this.cols.filter((c) => c.part === cut.from);
		const right = sorted.filter((c) => cutValue(cut, c.x, c.y) > 0);
		if (right.length < 2 || right.length > sorted.length - 2) return false;
		for (const c of right) c.part = cut.to;
		this.ids++;
		this.cuts.push(cut);
		this.version++;
		this.bridgeCut(cut);
		this.links = this.links.filter((e) => e.a.col.part === e.b.col.part);
		this.flow = this.flow.filter(([a, b]) => a.part === b.part);
		const region = this._partLeaves.get(cut.from);
		const components = this._assignParts();
		region.cut = cut;
		region.left = this._partRegion(components.get(cut.from));
		region.right = this._partRegion(components.get(cut.to));
		this.tear = null;
		this.emit({ type: 'rip', from: cut.from, to: cut.to });
		this.awake();
		return true;
	}
	bridgeCut(cut) {
		// 採点と水の境界は直ちに分け、切り口には引っ張る力だけを残す。
		// 切断線上で最も伸びた結合から両側へ進む。無負荷なら起点は中央。
		const seam = [];
		let origin = 0,
			peak = 0.01,
			lo = Infinity,
			hi = -Infinity;
		for (const [p, q] of this.flow) if (p.part !== q.part) {
				const along = ((p.y + q.y) * 0.5 - cut.y) * cut.dx - ((p.x + q.x) * 0.5 - cut.x) * cut.dy;
				lo = Math.min(lo, along);
				hi = Math.max(hi, along);
				const span = Math.hypot(p.x - q.x, p.y - q.y);
				for (let k = 0; k < 3; k++) {
					const a = this.nodes[p.n + k],
						b = this.nodes[q.n + k];
					const stretch = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - Math.hypot(span, a.rz - b.rz);
					if (stretch > peak) {
						peak = stretch;
						origin = along;
					}
				}
				seam.push({ p, q, along, span });
			}
		const reach = Math.max(0.01, origin - lo, hi - origin);
		for (const { p, q, along, span } of seam) {
			const delay = (0.17 * Math.abs(along - origin)) / reach;
			for (let k = 0; k < 6; k++) {
				const t = this.rng(),
					seed = this.rng(),
					snap = this.time + 0.045 + delay + 0.05 * this.rng();
				const slack = 1.13 * Math.hypot(span, (p.h - q.h) * t);
				this.fibres.push({ a: p.id, b: q.id, t, seed, snap, slack, remaining: 1, tension: 0 });
			}
		}
	}
	pullFibres(dt) {
		let count = 0;
		for (const f of this.fibres) {
			// 描画と同じ高さで両端を補間する。伸びきった糸は投げた片を引き戻さない。
			const k = f.t > 0.5 ? 1 : 0,
				v = f.t * 2 - k,
				u = 1 - v;
			const i = this.cols[f.a].n + k,
				j = this.cols[f.b].n + k;
			const a = this.nodes[i],
				b = this.nodes[j],
				c = this.nodes[i + 1],
				d = this.nodes[j + 1];
			const x = (b.x - a.x) * u + (d.x - c.x) * v,
				y = (b.y - a.y) * u + (d.y - c.y) * v,
				z = (b.z - a.z) * u + (d.z - c.z) * v;
			const length = Math.hypot(x, y, z),
				extension = length - f.slack;
			if (this.time >= f.snap || extension > 1.68 || f.remaining < 1) {
				f.tension = 0;
				f.remaining = Math.max(0, f.remaining - dt / 0.068);
			} else {
				f.tension = clamp(extension / 0.72);
				if (f.tension) {
					// 一刻み当たりの変位を抑える。最後の糸が切れると各片自身の弾性で戻る。
					const s = (0.0045 * f.tension) / length;
					for (const axis of axes) {
						const delta = (axis === 'x' ? x : axis === 'y' ? y : z) * s;
						a[axis] += delta * u * a.inv;
						c[axis] += delta * v * c.inv;
						b[axis] -= delta * u * b.inv;
						d[axis] -= delta * v * d.inv;
					}
				}
			}
			if (f.remaining) this.fibres[count++] = f;
		}
		this.fibres.length = count;
	}
	strain(dt) {
		const grabs = [];
		for (const c of this.cols) c.load = 0;
		for (const g of this.grips.values()) {
			if (g.kind === 'press') {
				for (const c of this.cols) if (c.part === g.c.part) {
						const r2 = (c.x - g.c.x) ** 2 + (c.y - g.c.y) ** 2;
						if (r2 < 1.9) {
							const load = g.force * Math.exp(-r2 * 2.54);
							if (load > c.load) {
								c.load = load;
								c.source = g.c.id;
							}
						}
					}
			} else grabs.push(g);
		}
		for (const g of grabs) {
			g.lockAngle = 0;
			g.squeeze = 0;
			if (g.relax) g.relax = Math.max(0, g.relax - dt / 0.18);
		}
		let paired = false;
		for (let i = 0; i < grabs.length; i++) for (let j = i + 1; j < grabs.length; j++) {
				const a = grabs[i],
					b = grabs[j];
				if (a.c.part !== b.c.part) continue;
				const start = distance(a.pairStart, b.pairStart),
					now = distance(a.target, b.target);
				if (start < 0.14) continue;
				const diff = now - start;
				const axis = now < 0.01 ? [1, 0, 0] : b.target.map((x, i) => (x - a.target[i]) / now);
				let theta =
					Math.atan2(b.target[1] - a.target[1], b.target[0] - a.target[0]) -
					Math.atan2(b.pairStart[1] - a.pairStart[1], b.pairStart[0] - a.pairStart[0]);
				theta = Math.atan2(Math.sin(theta), Math.cos(theta));
				const amount = clamp(theta * 1.5, -1.55, 1.55) + (b.angle - b.baseTurn) - (a.angle - a.baseTurn);
				a.axis = b.axis = axis;
				a.lockAngle = -amount * 0.5;
				b.lockAngle = amount * 0.5;
				a.yaw = a.baseYaw + theta;
				b.yaw = b.baseYaw + theta;
				if (diff < -0.05) {
					const pinch = clamp((-diff - 0.05) / (start * 0.64));
					a.squeeze = b.squeeze = pinch;
					for (const c of this.cols) if (c.part === a.c.part) {
							const u = c.x - (a.c.x + b.c.x) / 2,
								v = c.y - (a.c.y + b.c.y) / 2;
							const load = pinch * Math.exp(-(u * u + v * v) / (0.52 + start * 0.38));
							if (load > c.load) {
								c.load = load;
								c.source =
									(c.x - a.c.x) ** 2 + (c.y - a.c.y) ** 2 < (c.x - b.c.x) ** 2 + (c.y - b.c.y) ** 2 ? a.id : b.id;
							}
						}
				}
				if (a.noRip || b.noRip) continue;
				const strain = diff / (0.34 + Math.min(3.3, start) * 0.31);
				if (strain > 0.45) {
					paired = true;
					if (!this.tear || this.tear.a !== a || this.tear.b !== b) this.tear = { a, b, damage: 0, stress: 0 };
					this.tear.stress = clamp(strain);
					this.tear.damage = clamp(this.tear.damage + dt * clamp((strain - 0.66) * 9, -6, 14), 0, 1);
					if (this.tear.damage >= 0.995) this.tearBetween(a.c, b.c, a.split || b.split);
				}
			}
		if (!paired) this.tear = null;
		// 二本の指を結ぶ方向に接触面も向ける。元の向きのまま運ぶと
		// 指を交差させた時に周囲の点まで反転させてしまう。
		for (const g of grabs) for (const p of g.patch) {
				let delta = p.offset;
				if (g.yaw) delta = rotate(delta, [0, 0, 1], g.yaw);
				if (g.squeeze) {
					const [x, y, z] = delta,
						[a, b, c] = g.axis;
					const s = (x * a + y * b + z * c) * g.squeeze * 0.72;
					delta = [x - a * s, y - b * s, (z - c * s) * (1 - 0.62 * g.squeeze)];
				}
				if (g.lockAngle) delta = rotate(delta, g.axis, g.lockAngle);
				p.delta = g.relax && p.delta ? p.delta.map((v, i) => lerp(delta[i], v, g.relax)) : delta;
			}
	}
	fluid(dt) {
		let streams;
		for (const c of this.cols) {
			const old = c.press;
			c.press = lerp(c.press, c.load, c.load > old ? 0.265 : 0.119);
			if (c.press < 0.0002) c.press = 0;
			const wetness = c.water / c.cap;
			if (c.press > 0.055 && wetness > 0) {
				const rate = 0.51 * (c.press - 0.055) + 4.3 * Math.max(0, wetness - (1 - c.press * 0.93));
				const drop = Math.min(c.water, dt * c.cap * rate * (0.58 + 0.42 * wetness));
				c.water -= drop;
				this.released += drop;
				// 二点の力をまとめない。切断後に残った圧力も元の区画が属する側へ戻す。
				const origin = this.cols[c.source]?.part === c.part ? this.cols[c.source] : c;
				streams ??= new Map();
				let event = streams.get(origin);
				if (!event) {
					event = { type: 'drop', part: c.part, amount: 0, p: [0, 0, 0], speed: 0 };
					streams.set(origin, event);
				}
				const n = this.nodes[c.n + 1];
				event.amount += drop;
				event.speed = Math.max(event.speed, c.press);
				event.p[0] += n.x * drop;
				event.p[1] += n.y * drop;
				event.p[2] += n.z * drop;
			}
			c.rate = 0;
			const inv = 1 / (1 + wetness * 1.56);
			for (let j = 0; j < 3; j++) this.nodes[c.n + j].inv = inv;
		}
		if (streams) for (const [c, event] of streams) {
				for (let i = 0; i < 3; i++) event.p[i] /= event.amount;
				this.floor?.squeeze(this, event, c);
				this.emit(event);
			}
		// 隣接する区画で共有した分だけ移す。裂け目を越えて混ざらない。
		for (const [a, b] of this.flow) {
			const z = this.nodes[a.n + 1].z - this.nodes[b.n + 1].z;
			const aw = a.water / a.cap,
				bw = b.water / b.cap;
			const q = (aw - bw + clamp(z, -1, 1) * 0.13 * Math.max(aw, bw)) * dt * 0.225 * Math.min(a.cap, b.cap);
			const t = clamp(q, -Math.min(b.water, a.cap - a.water) * 0.2, Math.min(a.water, b.cap - b.water) * 0.2);
			a.rate -= t;
			b.rate += t;
		}
		for (const c of this.cols) c.water += c.rate;
	}
	advance(dt) {
		this.time += dt;
		this.tickId++;
		const tilted = Math.abs(this.tilt[0]) + Math.abs(this.tilt[1]) > 0.035;
		if (this.sleeping && !tilted && !this.grips.size) {
			if (++this.snooze % 12 === 0) this.fluid(dt * 12);
			return;
		}
		this.strain(dt);
		this.fluid(dt);
		const { x: bx, y: by, z: bz } = this.bounds;
		const gx = clamp(this.tilt[0], -1, 1) * dt * dt * 24,
			gy = clamp(this.tilt[1], -1, 1) * dt * dt * 24;
		let impact = 0,
			hit = null;
		for (const n of this.nodes) {
			const px = n.x,
				py = n.y,
				pz = n.z;
			const floor = pz < 0.006;
			const friction = floor ? (tilted ? 0.8 : 0.48) : 0.98;
			const vx = (px - n.px) * friction,
				vy = (py - n.py) * friction,
				vz = (pz - n.pz) * 0.981;
			n.x += clamp(vx, -0.29, 0.29) + gx;
			n.y += clamp(vy, -0.29, 0.29) + gy;
			n.z += clamp(vz, -0.31, 0.31) - dt * dt * 25;
			n.px = px;
			n.py = py;
			n.pz = pz;
			if (n.z < 0 && -vz > impact) {
				impact = -vz;
				hit = n;
			}
			if (Math.abs(n.x) > bx && Math.abs(vx) > impact) {
				impact = Math.abs(vx);
				hit = n;
			}
			if (Math.abs(n.y) > by && Math.abs(vy) > impact) {
				impact = Math.abs(vy);
				hit = n;
			}
		}
		if (this.fibres.length) this.pullFibres(dt);
		if (impact > 0.046 && this.time - this.lastImpact > 0.16) {
			this.lastImpact = this.time;
			const part = hit.col.part;
			const mass = this.pieces().find(piece => piece.id === part).mass;
			this.emit({ type: 'impact', part, mass, p: vector(hit), speed: impact / dt, wet: hit.col.water / hit.col.cap });
		}
		for (const e of this.links) {
			e.lambda = 0;
			const press = (e.a.col.press + e.b.col.press) * 0.5;
			const flatten = 1 - press * 0.768;
			e.target = press > 0 ? Math.sqrt(e.flat * (1 + 0.08 * press) + e.vert * flatten * flatten) : e.len;
		}
		const count = this.grips.size ? 5 : 3;
		for (let iteration = 0; iteration < count; iteration++) {
			for (let k = 0; k < this.links.length; k++) {
				const e = this.links[iteration & 1 ? this.links.length - k - 1 : k];
				const a = e.a,
					b = e.b,
					xx = b.x - a.x,
					yy = b.y - a.y,
					zz = b.z - a.z;
				const l = Math.sqrt(xx * xx + yy * yy + zz * zz);
				if (l < 1e-8) continue;
				const d = (l - e.target - e.k * e.lambda) / (a.inv + b.inv + e.k);
				e.lambda += d;
				const s = d / l,
					ia = s * a.inv,
					ib = s * b.inv;
				a.x += xx * ia;
				a.y += yy * ia;
				a.z += zz * ia;
				b.x -= xx * ib;
				b.y -= yy * ib;
				b.z -= zz * ib;
			}
			for (const g of this.grips.values()) {
				if (g.kind === 'press') {
					const n = this.nodes[g.c.n + g.layer];
					// 押した位置の面を押さえる。横や裏から押した時はその法線にも力をかける。
					const q = g.normal;
					const disp = g.c.press * g.c.h * 0.7;
					n.x += (g.target[0] - disp * (q?.[0] || 0) - n.x) * 0.42;
					n.y += (g.target[1] - disp * (q?.[1] || 0) - n.y) * 0.42;
					n.z += (Math.max(0, g.target[2] - disp * (q?.[2] ?? 1)) - n.z) * 0.33;
					continue;
				}
				for (const p of g.patch) {
					const n = p.n;
					if (n.col.part !== g.c.part) continue;
					const x = g.target[0] + p.delta[0] - n.x,
						y = g.target[1] + p.delta[1] - n.y,
						z = clamp(g.target[2] + p.delta[2], 0, bz) - n.z;
					// 速い入力でも一度に格子を飛び越さない。
					const k = Math.min(p.w * 0.76, 0.045 / Math.sqrt(x * x + y * y + z * z + 1e-12));
					n.x += x * k;
					n.y += y * k;
					n.z += z * k;
				}
			}
			if (iteration === count - 1) {
				untangle(this._corners);
				if (this._partCount > 1) this.collidePieces();
			}
			for (const n of this.nodes) {
				if (n.z < 0) {
					if (iteration === 0 && n.pz > 0.018) n.pz = -n.pz * (0.24 - (0.13 * n.col.water) / n.col.cap);
					n.z = 0;
				}
				if (n.z > bz) n.z = bz;
				if (n.x > bx) {
					n.px = bx + (bx - n.px) * 0.36;
					n.x = bx;
				}
				if (n.x < -bx) {
					n.px = -bx - (bx + n.px) * 0.36;
					n.x = -bx;
				}
				if (n.y > by) {
					n.py = by + (by - n.py) * 0.36;
					n.y = by;
				}
				if (n.y < -by) {
					n.py = -by - (by + n.py) * 0.36;
					n.y = -by;
				}
			}
		}
		this.floor?.step(this, dt);
		let speed = 0;
		for (const n of this.nodes) speed += Math.abs(n.x - n.px) + Math.abs(n.y - n.py) + Math.abs(n.z - n.pz);
		if (
			!this.grips.size &&
			!this.fibres.length &&
			!tilted &&
			!this.floor?.active &&
			speed / this.nodes.length < 0.00043
		) {
			if (++this.still >= 23) this.sleeping = true;
		} else this.still = 0;
	}
	collidePieces() {
		// 空間ハッシュ。隣り合う塊の粒だけを調べる。
		const r = Math.min(this.dx, this.dy) * 1.08;
		const r2 = r * r;
		// 破片が動く間は、毎回バケットの配列を作らず候補を格納順にたどる。
		// ハッシュの衝突があっても27個の検索先は相互に異なり、実距離で棄却する。
		const { head, tail, next } = (this._buckets ??= {
			head: new Int32Array(32768),
			tail: new Int32Array(32768),
			next: new Int32Array(this.nodes.length + 1),
		});
		head.fill(0);
		for (let index = 1; index <= this.nodes.length; index++) {
			const p = this.nodes[index - 1];
			const x = Math.floor(p.x / r),
				y = Math.floor(p.y / r),
				z = Math.floor(p.z / r);
			const key = (x + 64 * y + 2048 * z) & 32767;
			for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
						const bucket = (key + i + j * 64 + k * 2048) & 32767;
						for (let t = head[bucket]; t; t = next[t]) {
							const q = this.nodes[t - 1];
							if (q.col.part === p.col.part) continue;
							let xx = p.x - q.x,
								yy = p.y - q.y,
								zz = p.z - q.z;
							const d2 = xx * xx + yy * yy + zz * zz;
							if (d2 >= r2) continue;
							const d = Math.sqrt(d2);
							let length = d;
							if (d === 0) {
								// 完全に重なった場合は素材上での位置関係を使う。
								xx = p.rx - q.rx;
								yy = p.ry - q.ry;
								zz = 0;
								length = Math.hypot(xx, yy);
							}
							const delta = ((r - d) * 0.34) / length;
							p.x += xx * delta;
							p.y += yy * delta;
							p.z += zz * delta;
							q.x -= xx * delta;
							q.y -= yy * delta;
							q.z -= zz * delta;
						}
					}
			if (head[key]) next[tail[key]] = index;
			else head[key] = index;
			tail[key] = index;
			next[index] = 0;
		}
	}
	step(dt) {
		if (!Number.isFinite(dt) || dt <= 0) return;
		this.lag += Math.min(0.06, dt);
		while (this.lag + 1e-12 >= STEP) {
			this.lag -= STEP;
			this.advance(STEP);
		}
	}
}
