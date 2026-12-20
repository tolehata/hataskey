/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createRng } from '../../logic/rng.js';
import { BEACON, CABIN, ENGINE, Facades, fadingDetail, HOME, LAMP, LOUNGE, OFFICE } from './facades.js';
import { marketPlots, pavilionBays } from './market-layout.js';

const iron = 0x232b36, steel = 0x586676, zinc = 0x92a5aa, cream = 0xe5d9bd;
const brass = 0xbd8957, timber = 0x8c573d, amber = 0xffb560, ice = 0x87def8;
const tau = 2 * Math.PI;
const canopies = [
	[0x37503e, 0x426953, 0x859e58, 0x667d45, 0xa5ae61], // 明るい若葉
	[0x2a5141, 0x356c5e, 0x529786, 0x427579, 0x749d74], // 青みの強い常緑葉
	[0x464332, 0x6e7740, 0x52693d, 0x8e8e45, 0xad7745], // 銅葉
];

// 街区ごとに一つにまとめる。+Z が表通り、Y=0 が各店舗の床。
class District extends Facades {
	constructor(seed) {
		super();
		this.random = createRng(seed);
	}

	pick(colors) {
		return colors[Math.floor(this.random() * colors.length)];
	}

	place(x, y, z, angle, draw) {
		const start = this.quadCount * 12;
		const c = Math.cos(angle), s = Math.sin(angle);
		draw();
		const pos = this.positions;
		for (let i = start; i < this.quadCount * 12; i += 3) {
			const u = pos[i], v = pos[i + 2];
			pos[i] = x + c * u + s * v;
			pos[i + 1] += y;
			pos[i + 2] = z + c * v - s * u;
		}
	}

	// 任意の方向に渡す鋼材やワイヤー。小口が見える時だけ端板も張る。
	rod(a, b, radius, tint, kind = 0, end = radius, count = 4, capped = false) {
		const axis = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)).normalize();
		const s = Math.abs(axis.y) < 0.98 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
		s.cross(axis).normalize();
		const t = new THREE.Vector3().crossVectors(axis, s);
		const low = [], high = [];
		for (let i = 0; i < count; i++) {
			const angle = (i + 0.5) * tau / count;
			const n = s.clone().multiplyScalar(Math.cos(angle)).addScaledVector(t, Math.sin(angle)).toArray();
			low.push(n.map((v, j) => a[j] + v * radius));
			high.push(n.map((v, j) => b[j] + v * end));
		}
		for (let i = 0; i < count; i++) {
			const j = (i + 1) % count;
			this.quad(low[i], low[j], high[j], high[i], tint, kind);
		}
		if (capped) for (let i = 1; i < count - 1; i += 2) {
			this.quad(low[0], low[i + 2], low[i + 1], low[i], tint, kind);
			this.quad(high[0], high[i], high[i + 1], high[i + 2], tint, kind);
		}
	}

	// 見込む角度で奥壁と縦枠がずれる採光室。灯りは窓の奥の天井際が最も強い。
	room(x, y, z, w, h, color, lit) {
		const l = x - w / 2, r = x + w / 2, top = y + h;
		this.wash([l, y, z], [r, y, z], [r, top, z], [l, top, z], color, lit ? LOUNGE : 0, 0.24, 0.39, 1.17, 0.77);
		this.quad([l, top, z], [r, top, z], [r, top, z + 1], [l, top, z + 1], color, lit ? LAMP : 0);
		// 各室の背板、見込み、家具を手前から見える面だけで組む。
		const front = (a, b, low, high, v, tone, kind = 0) => this.quad([a, low, v], [b, low, v], [b, high, v], [a, high, v], tone, kind);
		const near = z + 1.185;
		for (const dir of [-1, 1]) {
			const a = l + dir * 0.047, b = dir === 1 ? near : z, c = dir === 1 ? z : near;
			this.quad([a, y, b], [a, y, c], [a, top, c], [a, top, b], iron);
		}
		front(l - 0.047, l + 0.047, y, top, near, iron);
		front(l, r, top - 0.13, top, z + 1.045, steel);
		const u = l + w * (this.random() * 0.42 + 0.12);
		const a = Math.max(l, u - w * 0.195), b = u + w * 0.195, desk = y + h * 0.36, v = z + 0.64;
		front(a, b, y, desk, v, 0x513933);
		this.quad([a, desk, v], [b, desk, v], [b, desk, z], [a, desk, z], 0x956947, lit ? LAMP : 0);
		if (this.random() > 0.5) {
			front(u - w * 0.12, u + w * 0.12, desk, desk + h * 0.23, z + 0.49, iron);
			if (lit) front(u - w * 0.1, u + w * 0.1, desk + h * 0.04, desk + h * 0.21, z + 0.51, 0x486775, LOUNGE);
		} else {
			for (let i = 0; i < 3; i++) {
				const p = r - 0.13 * (i + 1);
				front(p, p + 0.13, y, top, z + (i % 2 ? 0.17 : 0.24), i % 2 ? 0x56312a : 0x905c45, lit ? LAMP : 0);
			}
		}
	}

	// 葉の付け根には青い反射、透ける縁には黄味を足す。片面描画なので表通り側を表にする。
	leafPanel(left, right, l, r, tone, prev, t, light) {
		const nz = (right[0] - left[0]) * (l[1] - left[1]) - (right[1] - left[1]) * (l[0] - left[0]);
		if (nz > 0) this.wash(left, right, r, l, tone, LAMP, light(prev, -1), light(prev, 1), light(t, 1), light(t, -1));
		else this.wash(right, left, l, r, tone, LAMP, light(prev, 1), light(prev, -1), light(t, -1), light(t, 1));
		this.leafUV(prev, t);
		const start = (this.quadCount - 1) * 12;
		for (let j = 0; j < 4; j++) {
			const f = j < 2 ? prev : t;
			this.tint[start + j * 3] *= 0.49 + 0.93 * f;
			this.tint[start + j * 3 + 2] *= 1.59 - 0.96 * f;
		}
	}

	// 花壇は根元から、街路樹は幹から分かれた小枝ごとに弓なりの葉を開く。
	bough(x, y, z, size, count) {
		const rand = this.random;
		const tall = size > 1;
		const palette = canopies[Math.floor(Math.abs(x * 0.67 + z + 0.71 * y)) % canopies.length];
		const tips = [];
		if (tall) {
			for (let k = 0; k < 6; k++) {
				const a = 2.4 * k + x;
				const d = (0.488 - 0.057 * k) * size;
				const tip = [x + Math.sin(a) * d, y + size * (0.101 + k * 0.097), z + Math.cos(a) * d];
				const elbow = [x + Math.sin(a-0.21) * d*0.43, y + size*(0.13+k*0.034), z + Math.cos(a-0.21)*d*0.43];
				this.rod([x,y,z], elbow, size*0.014, 0x5a4431, 0, size*0.01, 4);
				this.rod(elbow, tip, size*0.01, 0x736248, 0, size*0.0034, 4);
				tips.push(tip);
			}
		}
		for (let j = 0; j < count; j++) {
			const root = tall ? tips[j % tips.length] : [x, y, z];
			// 枝先の小葉は街路樹と同じ葉群で描く。ここには手前の一枚葉を残す。
			const scale = tall ? 0.361 * size : size;
			const a = j * 2.4 + x + z + 0.43 * rand();
			const d = (0.31 + rand() * 0.49) * scale;
			const h = (0.21 + 0.88 * rand()) * scale - 0.65 * d;
			const w = (0.043 + 0.073 * rand()) * scale;
			const tone = this.pick(palette);
			const rise = (0.163 + 0.072 * Math.sin(j * 3.42)) * d + 0.066 * scale;
			const point = (t, width) => {
				const turn = a + Math.cos(j * 3.06) * t * 0.37;
				const twist = a + 0.44 * Math.sin(t * 3.72 + a);
				return [root[0] + Math.sin(turn) * t * d + Math.cos(turn) * width,
					root[1] + h * t + rise * t * (1 - t) * 4 + width * Math.cos(twist) - t ** 6 * d * 0.106,
					root[2] + Math.cos(turn) * t * d - Math.sin(turn) * width];
			};
			const light = (t, edge) => (0.175 + t * 0.77 + Math.sin(t * 3.7 + a) * edge * (0.06 + t * 0.18))
				* (0.63 + 0.29 * Math.sin(a + y) + (h > 0.23 * scale ? 0.32 : 0));
			let left = point(0, -0.061 * w), right = point(0, 0.061 * w), prev = 0;
			for (const t of tall || j % 3 === 1 ? [0.22, 0.47, 0.77, 1] : [0.29, 0.66, 1]) {
				const extent = w * (t === 1 ? 0.012 : Math.sin(t * Math.PI)**0.807 * (1.13 - t*0.22));
				const l = point(t, -extent), r = point(t, extent * (0.92 + 0.19 * Math.sin(a + t)));
				this.leafPanel(left, right, l, r, tone, prev, t, light);
				left = l;
				right = r;
				prev = t;
			}
		}
	}

	planter(x, y, z, width) {
		const terracotta = Math.cos(x + z) > 0;
		this.block(x, y, z, width, 0.36, 0.56, terracotta ? 0x98593c : 0x4b5751, 0, 0, 0.095);
		this.block(x, y + 0.31, z, width + 0.05, 0.07, 0.61, terracotta ? 0xb47752 : 0x839488);
		this.quad([x - width / 2, y + 0.381, z + 0.24], [x + width / 2, y + 0.381, z + 0.24],
			[x + width / 2, y + 0.381, z - 0.24], [x - width / 2, y + 0.381, z - 0.24], 0x30251e);
		const count = Math.ceil(width / 0.63);
		for (let i = 0; i < count; i++) {
			const u = x + ((i + 0.5) / count - 0.5) * width;
			this.bough(u, y + 0.38, z, this.random() * 0.6 + 0.39, 9);
			if (y < 8 && Math.sin(i + x + y) > 0.38) {
				const hue = terracotta ? 0xffb99b : 0xf1d2bf;
				floret(this, u, y + 0.38, z + 0.21, 0.39 + 0.1 * Math.cos(u), hue);
				floret(this, u + 0.109, y + 0.38, z + 0.15, 0.52 + 0.14 * Math.sin(u), hue);
			}
		}
	}
}

// 花弁ごとに開きと反りをずらし、花芯の周りだけ陰を残す。
function floret(g, x, y, z, h, hue) {
	const u = x + Math.sin(14 * x) * h * 0.28, v = z + 0.34 * h;
	const top = y + h;
	g.quad([x - 0.006, y, z], [x + 0.006, y, z], [u + 0.004, top, v], [u - 0.004, top, v], 0x658247);
	const p = (a, r, d) => [u + r * Math.cos(a), top + r * 0.81 * Math.sin(a) + d * 0.51, v - r * 0.51 * Math.sin(a) + d];
	for (let i = 0; i < 5; i++) {
		const a = tau * i / 5 + x, r = h * (0.15 + 0.028 * Math.sin(a + i));
		g.wash(p(a, 0, 0), p(a - 0.63, r * 0.76, 0.017), p(a, r, 0.037), p(a + 0.63, r * 0.79, 0.031),
			hue, LAMP, 0.19, 0.74, 1.18, 0.46);
	}
	g.quad(p(0, 0.019, 0.019), p(1.57, 0.021, 0.019), p(3.14, 0.02, 0.019), p(4.71, 0.023, 0.019), 0xf7b855, LAMP);
}

// 曲がった床版。上からはテラスの床、通りからは軒天の反射光と影が見える。
function terrace(g, x, y, z, w, d, material, rail) {
	const count = 10;
	const edge = j => [x + (j / count - 0.5) * w, z + d * (0.45 + 0.55 * Math.sin(Math.PI * j / count))];
	for (let j = 0; j < count; j++) {
		const [u, a] = edge(j), [v, b] = edge(j + 1);
		const strip = (l, h, color, kind) => g.quad([u, l, a], [v, l, b], [v, h, b], [u, h, a], color, kind);
		g.quad([u, y, a], [v, y, b], [v, y, z], [u, y, z], 0x91847a);
		const low = y - 0.36;
		g.quad([u, low, z], [v, low, z], [v, low, b], [u, low, a], 0x75543e, j % 4 === 1 ? LAMP : 0);
		strip(low, y - 0.24, iron);
		strip(y - 0.24, y, material);
		if (rail) {
			strip(y, y + 0.24, steel);
			g.rod([u, y + 1, a], [v, y + 1, b], 0.056, zinc);
			g.block(u, y, a, 0.056, 1.03, 0.061, steel);
			if (j >= 2 && j < 6) g.rod([u, low, a], [v, low, b], 0.032, amber, LAMP);
		}
	}
	for (const j of [0, count]) {
		const [u, a] = edge(j);
		const l = j ? a : z, r = j ? z : a;
		g.quad([u, y - 0.36, l], [u, y - 0.36, r], [u, y, r], [u, y, l], material);
		if (rail) {
			g.rod([u, y + 1, a], [u, y + 1, z], 0.056, zinc);
			g.block(u, y, a, 0.067, 1.04, 0.07, steel);
		}
	}
}

// 交差点の街灯。上下で分かれる支柱、傘の下の反射板、腕の先の小さな車道灯。
function lamp(g, x, y, z, h, side) {
	const arm = side * h * 0.27;
	g.drum(x, y, z, 0.125, 0.53, iron, 0, 0, 8);
	g.rod([x, y, z], [x, y + h, z], 0.093, steel, 0, 0.045, 6);
	g.rod([x, y + h * 0.68, z], [x, y + h, z + arm], 0.063, brass, 0, 0.038);
	g.block(x, y + h, z + arm * 0.47, 0.11, 0.103, Math.abs(arm) + 0.37, steel);
	g.block(x, y + h - 0.125, z + arm, 0.41, 0.138, 0.73, zinc, 0, 0, 0.18);
	g.block(x, y + h - 0.18, z + arm, 0.34, 0.064, 0.57, 0xffdf96, BEACON);
	g.drum(x, y + 0.53, z, 0.106, 0.1, amber, LAMP, 0, 8);
}

// 棚の奥の色が透けたガラスと、縁で細く反射する白線。
function bottle(g, x, y, z, height, half, hue, longNeck) {
	const shoulder = y + height * (longNeck ? 0.61 : 0.84);
	const neck = y + height * (longNeck ? 0.75 : 0.91);
	const lip = half * (longNeck ? 0.34 : 0.83);
	const l = x - half, r = x + half;
	g.wash([l, y, z], [x, y, z + half], [x, shoulder, z + half], [l, shoulder, z],
		hue, LAMP, 0.43, 0.19, 0.61, 1.1);
	g.wash([x, y, z + half], [r, y, z], [r, shoulder, z], [x, shoulder, z + half],
		hue, LAMP, 0.19, 0.06, 0.17, 0.61);
	g.wash([l, shoulder, z], [x, shoulder, z + half], [x, neck, z + lip], [x - lip, neck, z],
		hue, ENGINE, 0.69, 0.28, 0.37, 0.92);
	g.wash([x, shoulder, z + half], [r, shoulder, z], [x + lip, neck, z], [x, neck, z + lip],
		hue, ENGINE, 0.28, 0.17, 0.17, 0.37);
	g.wash([x - lip, neck, z + lip], [x + lip, neck, z + lip], [x + lip, y + height, z + lip], [x - lip, y + height, z + lip],
		hue, LAMP, 0.97, 0.21, 0.29, 1.25);
	if (longNeck) {
		const a = y + height * 0.13, b = y + height * 0.41;
		g.wash([l, a, z + 0.003], [x, a, z + half + 0.003], [x, b, z + half + 0.003], [l, b, z + 0.003],
			cream, LAMP, 0.37, 0.14, 0.29, 0.76);
	}
}

function cafeWall(g, x, floor, w, tint, shelves, lit) {
	const left = x - w / 2, right = x + w / 2;
	const low = floor + 0.12, high = floor + 3.36;
	const v = -0.953, lamp = lit ? 1 : 0.28;
	const rack = g.random(), finish = g.random();
	const height = floor + 1.05 + 0.31 * rack;
	const hue = finish < 0.34 ? 0xfaae66 : tint;
	// 展示壁、ガラスの上欄間とその下の真鍮モール、吊り戸棚の縦枠。
	g.wash([left, low, v], [right, low, v], [right, high, v], [left, high, v],
		hue, ENGINE, 0.025, 0.045, lamp * 0.85, lamp * 0.58);
	g.wash([left, high, v], [right, high, v], [right, high, 0.81], [left, high, 0.81],
		0xffb465, LAMP, lamp, lamp, 0.083, 0.082);
	g.wash([left, low, v], [left, low, 0.081], [left, high, 0.081], [left, high, v],
		0x99562c, LAMP, 0.15, 0.07, 0.37, lamp);
	g.wash([left, high - 0.49, 0.08], [right, high - 0.49, 0.08], [right, high - 0.071, 0.08], [left, high - 0.071, 0.08],
		lit ? 0xffcc94 : 0x63869a, LOUNGE, 0.22, 0.51, 0.93, 0.82);
	g.quad([left, high - 0.55, 0.1], [right, high - 0.55, 0.1], [right, high - 0.49, 0.1], [left, high - 0.49, 0.1], brass);
	g.quad([left, low, 0.093], [left + 0.078, low, 0.093], [left + 0.078, high, 0.093], [left, high, 0.093], iron);
	g.quad([left, height - 0.12, -0.41], [right, height - 0.12, -0.41], [right, height, -0.41], [left, height, -0.41], timber);
	g.wash([left, low, -0.41], [right, low, -0.41], [right, height - 0.12, -0.41], [left, height - 0.12, -0.41],
		timber, LAMP, 0.051, 0.071, 0.51, 0.36);
	if (shelves) {
		const items = [0x408976, 0xe79a44, 0x655348, 0x888149, 0x9f492c, 0xa0897a, 0x45676e];
		for (let j = 0; j < 2; j++) {
			const y = height + j * 0.72;
			const z = j === 0 ? -0.405 : -0.48;
			g.wash([left, y, z], [right, y, z], [right, y, v], [left, y, v], 0xffb269, LAMP, 0.14, 0.14, 0.73, 0.73);
			g.quad([left, y - 0.064, z], [right, y - 0.064, z], [right, y, z], [left, y, z], brass);
			g.quad([left + 0.086, y - 0.102, z], [right - 0.086, y - 0.102, z],
				[right - 0.086, y - 0.063, z], [left + 0.086, y - 0.063, z], 0xffce7c, ENGINE);
			for (let k = 0; k < 6; k++) {
				if (j === 1 && (k + Math.floor(rack * 7)) % 3 === 0) continue;
				const t = (k * 0.573 + rack + j * finish) % 1;
				const u = left + w * ((k + 0.57) / 6);
				bottle(g, u, y + 0.002, z - 0.14, 0.24 + 0.32 * t, 0.057 + 0.044 * (1 - t),
					items[Math.floor((finish * 9 + k * 0.76 + j * 2) % items.length)], t > 0.48);
			}
		}
	} else {
		// 斜めに光が入る奥の窓。ガラスを手前の窓台から離して視差を持たせる。
		const l = left + 0.145, r = right - 0.12, y = height + 0.081;
		g.wash([l, y, -0.84], [r, y, -0.84], [r, high - 0.73, -0.84], [l, high - 0.73, -0.84],
			lit ? 0xe39555 : 0x4c879f, LOUNGE, 0.47, 0.33, 1.53, 1.23);
		const u = l + 0.34 + 0.49 * finish;
		g.quad([u, y, -0.81], [u + 0.067, y, -0.81], [u + 0.067, high - 0.73, -0.81], [u, high - 0.73, -0.81], iron);
		g.wash([l, y, -0.77], [l + 0.086, y, -0.77], [l + 0.48, high - 0.73, -0.77], [l + 0.28, high - 0.73, -0.77],
			0xffe3b7, ENGINE, 0.18, 0.23, 0.61, 0.33);
		g.wash([left, height, -0.41], [right, height, -0.41], [right, height, v], [left, height, v],
			cream, LAMP, 0.32, 0.31, 0.69, 0.69);
	}
	const a = low - 0.002;
	g.wash([left, a, 2.45], [right, a, 2.45], [right, a, -0.41], [left, a, -0.41],
		0xc77d4e, LAMP, 0.042, 0.084, 0.25 * lamp, 0.49 * lamp);
}

function bistroTable(g, x, y, z, tone, variant) {
	g.block(x, y - 0.74, z, 0.093, 0.68, 0.12, steel);
	g.rod([x, y - 0.066, z], [x, y, z], 0.45, 0xad6640, LAMP, 0.49, 10);
	const edge = i => [x + 0.49 * Math.sin(i * tau / 10), y, z + 0.49 * Math.cos(i * tau / 10)];
	const center = [x, y, z - 0.11];
	for (let k = 0; k < 10; k += 2) {
		g.wash(center, edge(k), edge(k + 1), edge(k + 2), 0xffc17e, LAMP, 1.64, 0.16, 0.12, 0.16);
	}
	const stem = h => [x, y + h, z - 0.11];
	g.rod(stem(0), stem(0.16), 0.048, brass, LAMP, 0.021);
	g.rod(stem(0.115), stem(0.189), 0.075, 0xffc475, BEACON, 0.076, 6);
	g.rod(stem(0.17), stem(0.289), 0.139, variant % 2 ? 0xf5a558 : 0xffdf9d, ENGINE, 0.068, 6, true);
	for (const side of [-1, 1]) {
		const u = x + side * 0.67;
		g.block(u, y - 0.74, z, 0.17, 0.44, 0.17, iron);
		g.block(u, y - 0.3, z, 0.41, 0.065, 0.42, tone, LAMP);
		const p = u + 0.15 * side, r = p + side * 0.064;
		g.wash([p, y - 0.25, z + 0.2 * side], [p, y - 0.25, z - 0.2 * side],
			[r, y + 0.13, z - 0.17 * side], [r, y + 0.13, z + 0.17 * side], tone, LAMP, 0.23, 0.2, 1, 0.82);
		g.wash([p, y - 0.25, z - 0.2 * side], [p, y - 0.25, z + 0.2 * side],
			[r, y + 0.13, z + 0.17 * side], [r, y + 0.13, z - 0.17 * side], tone, LAMP, 0.23, 0.2, 1, 0.82);
		const cup = x + side * 0.24;
		if (side === 1 && variant % 3 === 0) {
			// 一人席の小さな一輪挿し。
			const vase = [cup, y + 0.11, z + 0.09];
			g.rod([cup, y, z + 0.09], vase, 0.069, 0x47756b, LAMP, 0.033, 6);
			for (let j = -1; j <= 1; j++) {
				const tip = [cup + j * 0.051, y + 0.329 - Math.abs(j) * 0.061, z + 0.12];
				g.rod(vase, tip, 0.007, 0x587442);
				g.rod(tip, [tip[0] + j * 0.022, tip[1] + 0.049, tip[2]], 0.02, j ? 0xf4b362 : 0xffdec5, LAMP, 0.047);
			}
			continue;
		}
		g.wash([cup - 0.071, y + 0.003, z + 0.276], [cup + 0.141, y + 0.003, z + 0.202],
			[cup + 0.066, y + 0.003, z - 0.068], [cup - 0.15, y + 0.003, z + 0.014],
			variant % 2 ? 0x477984 : 0xbc784b, LAMP, 0.31, 0.54, 0.83, 0.94);
		g.rod([cup, y, z + 0.106], [cup, y + 0.117, z + 0.106], 0.052, cream, LAMP, 0.083, 6);
		const rim = i => [cup + 0.081 * Math.sin((i + 0.5) * tau / 6), y + 0.109, z + 0.106 + 0.081 * Math.cos((i + 0.5) * tau / 6)];
		g.quad(rim(0), rim(1), rim(2), rim(3), 0x592d1a);
		g.quad(rim(0), rim(3), rim(4), rim(5), 0x592d1a);
	}
}

// 店の奥に続く入口。壁を引いて左右の間仕切りを立て、開口の中に実際に通れる床を残す。
function entrance(g, x, width, sill, hue) {
	const half = width / 2 - 0.087, a = x - half, b = x + half;
	const rear = -5.04, lintel = 2.87;
	g.wash([a, sill, rear], [b, sill, rear], [b, lintel, rear], [a, lintel, rear],
		hue, LOUNGE, 0.19, 0.13, 1.44, 0.71);
	g.wash([a, sill, 1.97], [b, sill, 1.97], [b, sill, rear], [a, sill, rear], timber, LAMP, 0.21, 0.46, 0.88, 0.54);
	g.wash([a, lintel, rear], [b, lintel, rear], [b, lintel, 1.65], [a, lintel, 1.65], hue, LAMP, 0.56, 0.84, 0.39, 0.14);
	for (const s of [-1, 1]) {
		const u = x + s * half;
		const p = s === 1 ? rear : -0.91, q = s === 1 ? -0.91 : rear;
		g.wash([u, sill, p], [u, sill, q], [u, lintel, q], [u, lintel, p], timber, LAMP, 0.14, 0.08, 0.53, 0.81);
		g.block(u, sill, 1.62, 0.076, lintel - sill, 0.13, brass);
		g.block(u + s * 0.08, 0.67, 1.74, 0.059, 0.92, 0.082, cream);
		for (let k = 1; k < 4; k++) g.block(u, 0.16, -k * 1.09, 0.12, 2.71, 0.11, iron);
	}
	for (const v of [-3.87, -1.31, 0.96]) {
		g.quad([a + 0.16, 2.81, v], [b - 0.16, 2.81, v], [b - 0.16, 2.81, v + 0.11], [a + 0.16, 2.81, v + 0.11], hue, ENGINE);
	}
	g.block(x, lintel, 1.62, width, 0.14, 0.17, iron);
	g.block(x, 0.08, -4.56, width, 0.81, 0.75, timber);
	g.block(x, 0.87, -4.56, width, 0.081, 0.77, cream, LAMP);
	for (let i = 0; i < 4; i++) {
		bottle(g, x + (i - 1.5) * 0.17, 0.952, -4.42, 0.28 + i * 0.057, 0.074, i % 2 ? 0x638987 : 0x997047, i % 3 !== 1);
	}
}

// 窓枠を飾り板と両側の見込みだけで組む。店内の光が片側にだけ回り込む。
function mullion(g, x, bottom, top, z, w, depth, tint) {
	const l = x - w * 0.5, r = x + w * 0.5;
	g.wash([l, bottom, z], [r, bottom, z], [r, top, z], [l, top, z], tint, 0, 0.42, 0.61, 0.77, 0.32);
	for (const side of [-1, 1]) {
		const u = x + side * w / 2;
		const a = side < 0 ? z - depth : z, b = side < 0 ? z : z - depth;
		g.wash([u, bottom, a], [u, bottom, b], [u, top, b], [u, top, a],
			tint, side > 0 ? LAMP : 0, 0.38, 0.09, 0.67, 1.13);
	}
}

// 透かし格子の喫茶店、細いスチール窓の食堂、菱形の欄間のある茶房。
function cafeScreen(g, x, floor, w, index, outer) {
	const type = index % 3, l = x - w / 2, r = x + w / 2, high = floor + 3.36;
	const y = high - (type === 2 ? 0.81 : 0.56);
	const tint = [0xba744b, 0x35585a, 0xcc9c57][type];
	const z = 1.717;
	g.wash([l, y, z], [r, y, z], [r, high, z], [l, high, z], type === 1 ? 0x88a5ad : 0xd49d65,
		LAMP, 0.14, 0.55, 0.17, 0.036);
	g.block(x, y - 0.054, z, w, 0.077, 0.15, tint);
	if (type === 2) {
		const middle = (high + y) * 0.5;
		for (const s of [-1, 1]) {
			const u = x + s * w * 0.45;
			g.rod([x, y + 0.013, z + 0.044], [u, middle, z + 0.044], 0.038, brass);
			g.rod([x, high, z + 0.044], [u, middle, z + 0.044], 0.038, brass);
		}
	} else {
		const n = type ? 3 : 7;
		for (let i = 0; i < n; i++) {
			const bottom = outer && !type && i < n / 2 ? floor + 0.115 : y;
			mullion(g, l + i / n * w + 0.033, bottom, high, z + 0.079, type ? 0.038 : 0.056, 0.11, tint);
		}
	}
}

function restaurant(g, floor, width, tone, index) {
	const rand = g.random;
	const panes = Math.floor(width / 1.47);
	const w = width / panes;
	const cool = index % 5 === 0;
	const light = cool ? 0x9ac6d8 : amber;
	const counter = index % 3 !== 1;
	const top = floor + 3.39;
	const planterX = (index % 2 ? 1 : -1) * (width / 2 - 1.13);
	g.block(0, floor, 0.64, width, 0.115, 3.72, timber);
	g.block(0, floor + 0.111, 2.49, width, 0.039, 0.065, brass, LAMP);
	g.block(0, top, 0.32, width, 0.33, 3.4, iron);
	for (let i = 0; i < panes; i++) {
		const x = w * (i + 0.5) - width / 2;
		const tint = cool ? g.pick([0x4b899f, 0x93b6bc, 0x637785]) : g.pick([0xffbc70, 0xc2804d, 0xa8663b, 0xe2904f, 0x714b32]);
		if (!floor && i === Math.floor(panes / 2)) {
			entrance(g, x, w, 0.122, light);
			continue;
		}
		cafeWall(g, x, floor, w, tint, (index + i) % 3 === 0, rand() > 0.14);
		cafeScreen(g, x, floor, w, index, i === 0 || i === panes - 1);
		if (i % 2 === 0) {
			g.block(x - w / 2, floor, 1.59, 0.1, 3.46, 0.19, iron);
			const drop = 0.42 + rand() * 0.64;
			g.rod([x, top, 0.97], [x, top - drop, 0.97], 0.021, iron);
			g.rod([x, top - drop - 0.14, 0.97], [x, top - drop, 0.97], 0.245, brass, 0, 0.067, 8);
			g.drum(x, top - drop - 0.22, 0.97, 0.165, 0.112, light, ENGINE, 0, 8);
		}
		if (counter && i > 0 && i < panes - 1) {
			g.block(x, floor + 0.12, 1.24, w, 0.81, 0.52, timber);
			g.block(x, floor + 0.93, 1.24, w, 0.09, 0.67, 0xc89671, LAMP);
			g.block(x, floor + 0.84, 1.51, w, 0.042, 0.05, amber, ENGINE);
			for (let j = 0; j < 4; j++) {
				const l = x + w * (j / 4 - 0.5), r = l + w * 0.25 - 0.025;
				g.wash([l, floor + 0.16, 1.503], [r, floor + 0.16, 1.503], [r, floor + 0.84, 1.503], [l, floor + 0.84, 1.503],
					j % 2 ? 0xa5572b : 0x8c512f, LAMP, 0.12, 0.08, 0.71, 0.92);
			}
			for (let j = 0; j < 3; j++) {
				const glass = g.pick([0x42362c, brass, 0x467e72, 0xb1452e]);
				bottle(g, x + (j - 1) * 0.19, floor + 1.02, 1.27, 0.19 + 0.23 * rand(), 0.066, glass, j !== 1);
			}
		} else if (i % 2) {
			const depth = Math.abs(x - planterX) < 1.79 ? 1.08 : 1.68 + 0.19 * Math.cos(index + i);
			bistroTable(g, x, floor + 0.866, depth, tone, index + i);
		}
	}
	// 天幕の先端は浅く波打たせ、見下ろした時も縫い目と金物が残るようにする。
	const reach = 2.83 + 0.96 * rand();
	const drop = 0.23 + rand() * 0.45;
	const strips = panes * 2;
	const end = top - drop;
	for (let i = 0; i < strips; i++) {
		const a = i * width / strips - width / 2, b = a + width / strips;
		const v = reach + Math.sin(i / strips * Math.PI) * 0.39;
		const u = reach + Math.sin((i + 1) / strips * Math.PI) * 0.39;
		const stripe = index % 3 === 2;
		const hue = stripe && i % 2 ? cream : tone;
		g.wash([a, end, v], [b, end, u], [b, top + 0.25, 1.87], [a, top + 0.25, 1.87], hue, 0, 1.21, 0.97, 0.64, 0.28);
		g.wash([a, top + 0.25, 1.87], [b, top + 0.25, 1.87], [b, end, u], [a, end, v], 0xc28055, LAMP, 0.31, 0.64, 0.21, 0.066);
		const count = stripe ? 4 : 1;
		const hem = (t, edge) => [a + (b - a) * t, end - edge - (edge && stripe ? 0.109 * Math.sin(Math.PI * t) : 0), v + (u - v) * t];
		for (let j = 0; j < count; j++) {
			const l = j / count, r = (j + 1) / count;
			g.wash(hem(l, 0.217), hem(r, 0.217), hem(r, 0), hem(l, 0), hue, 0, 0.53, 0.89, 1.07, 0.64);
			g.quad(hem(l, 0.246), hem(r, 0.246), hem(r, 0.217), hem(l, 0.217), light, stripe ? LAMP : ENGINE);
		}
		if (i % 3 === 0) g.rod([a, top + 0.22, 1.84], [a, end - 0.07, v], 0.042, iron);
		if (index % 3 === 0) {
			g.rod([a, top + 0.27, 1.87], [a, end + 0.03, v], 0.039, timber);
			mullion(g, a, end - 0.233, end + 0.035, v + 0.037, 0.058, 0.07, timber);
		}
	}
	if (floor > 1) {
		g.block(0, floor + 1.03, 2.47, width, 0.043, 0.077, brass);
		for (let j = 0; j <= panes; j++) g.block(j * w - width / 2, floor, 2.45, 0.05, 1.04, 0.054, steel);
	}
	g.planter(planterX, floor + 0.13, 2.22, 1.97);
}

// 店名の管文字は太さを実寸で持つ。正面を向いた短冊で組み、文字ごとのテクスチャは持たない。
const lettering = {
	A: [[0,0, 3,10, 6,0], [1,3, 5,3]],
	B: [[0,0, 0,10, 4,10, 5.5,8.5, 5.5,6.3, 4,5, 0,5], [4,5, 6,3.6, 6,1.5, 4,0, 0,0]],
	C: [[6,8, 4,10, 2,10, 0,8, 0,2, 2,0, 4,0, 6,2]],
	E: [[6,0, 0,0, 0,10, 6,10], [0,5, 4.5,5]],
	F: [[0,0, 0,10, 6,10], [0,5, 4.5,5]],
	K: [[0,0, 0,10], [0,4, 6,10], [2,6, 6,0]],
	L: [[0,10, 0,0, 6,0]],
	M: [[0,0, 0,10, 3,4, 6,10, 6,0]],
	N: [[0,0, 0,10, 6,0, 6,10]],
	O: [[2,0, 0.5,1, 0,3, 0,7, 0.5,9, 2,10, 4,10, 5.5,9, 6,7, 6,3, 5.5,1, 4,0, 2,0]],
	R: [[0,0, 0,10, 4,10, 6,8.5, 6,6.5, 4,5, 0,5], [2,5, 6,0]],
	S: [[6,8.5, 4,10, 2,10, 0,8.5, 0,6.5, 6,3.5, 6,1.5, 4,0, 2,0, 0,1.5]],
	T: [[0,10, 6,10], [3,10, 3,0]],
	U: [[0,10, 0,2, 2,0, 4,0, 6,2, 6,10]],
};

function marquee(g, name, y, z, h, tone, vertical = false) {
	for (let i = 0; i < name.length; i++) {
		const cx = (vertical ? 0 : (i - (name.length - 1) / 2) * 0.96) - 0.3;
		const cy = vertical ? (name.length - i - 1) * 1.39 : 0;
		for (const path of lettering[name[i]]) {
			for (let j = 2; j < path.length; j += 2) {
				const dx = path[j] - path[j - 2], dy = path[j + 1] - path[j - 1];
				const width = 0.046 / Math.hypot(dx, dy);
				const p = (k, side, end) => [
					(cx + path[k] * 0.1 + width * (side * dy + end * dx)) * h,
					y + (cy + path[k + 1] * 0.1 + width * (end * dy - side * dx)) * h, z,
				];
				g.quad(p(j - 2, 1, -0.57), p(j, 1, 0.57), p(j, -1, 0.57), p(j - 2, -1, -0.57), tone, ENGINE);
			}
		}
	}
}

// 通りに突き出す袖看板は、進行方向から見て星・軌道・昇る月の輪郭が現れる。
function sign(g, x, y, height, tone, accent, index, name) {
	const p = (u, v) => [x - Math.sign(x) * 0.154, y + height - 0.84 + v, 3.41 + u];
	for (const offset of [0, height - 0.2]) {
		g.block(x, y + offset, 2.14, 0.086, 0.102, 3.29, steel);
		g.rod([x, y + offset + 0.7, 1.4], [x, y + offset, 2.52], 0.044, brass);
	}
	g.block(x, y, 3.41, 0.224, height, 1.49, iron);
	g.block(x, y + 0.05, 3.41, 0.232, height - 0.1, 1.37, tone, LAMP);
	g.block(x, y + 0.065, 4.11, 0.237, height - 0.13, 0.038, accent, ENGINE);
	const point = i => {
		const r = index % 3 === 1 && i % 2 === 1 ? 0.24 : 0.51;
		return p(r * Math.cos(tau * i / 16), r * Math.sin(tau * i / 16));
	};
	for (let i = 0; i < 16; i++) g.rod(point(i), point(i + 1), 0.041, accent, ENGINE);
	if (index % 3 === 0) {
		g.rod(p(-0.62, -0.31), p(0.62, 0.31), 0.059, 0xffda89, ENGINE);
		g.rod(p(-0.29, 0.16), p(-0.08, 0.27), 0.034, 0xffda89, ENGINE);
	} else if (index % 3 === 2) {
		for (let j = 0; j < 4; j++) {
			const w = 0.29 + 0.044 * j;
			g.rod(p(-w, -0.31 + 0.109 * j), p(w, -0.31 + 0.109 * j), 0.04, accent, LAMP);
		}
	}
	// 短い看板では文字を潰さず、図案の下を余白にする。
	const h = Math.min(0.83, (height - 1.82) / (1.39 * name.length - 0.39));
	if (h >= 0.32) g.place(x - Math.sign(x) * 0.132, y + 0.21, 3.41, -Math.sign(x) * Math.PI / 2,
		() => marquee(g, name, 0, 0, h, 0xffedbf, true));
}

// 劇場とカフェの間だけアーケードが切れる。両側の梁から吊った銅線と手吹きの灯り。
function festoon(g, x, lean, height, glass) {
	const point = t => [x + t * lean, height - 6.63 * t * (1 - t), -127.6 + t * 25.2];
	for (let j = 0; j < 12; j++) {
		const a = point(j / 12), b = point((j + 1) / 12);
		g.rod(a, b, 0.032, iron);
		if (j < 2 || j > 10) continue;
		const [u, y, z] = a;
		const h = y - 0.21 - Math.sin(j * 2.12 + x) * 0.12;
		g.rod(a, [u, h, z], 0.032, brass);
		g.rod([u, h - 0.26, z], [u, h, z], 0.147, j % 3 ? glass : 0xffdbad, ENGINE, 0.09, 6);
		g.rod([u, h - 0.37, z], [u, h - 0.26, z], 0.033, glass, LAMP, 0.147, 6);
	}
}

// 半屋外のアーケード。上部の曲線梁は左右で高さをずらし、中央から空を覗かせる。
function arcade(g, start, bays, height) {
	const pitch = 4.17;
	for (let i = 0; i <= bays; i++) {
		const x = start + i * pitch;
		for (const side of [-1, 1]) {
			const z = -115 + side * 5.6;
			const foot = [x, -69.89, z], joint = [x, height - 4.16, z];
			const rib = (t, u = x) => [u, height + side * 0.42 - 2.39 * (1 - t) ** 2, z - side * 5.37 * t];
			g.rod(foot, joint, 0.155, steel, 0, 0.096, 8);
			g.rod(joint, rib(0.56), 0.143, brass, 0, 0.079);
			g.rod(joint, rib(0), 0.12, zinc);
			g.rod([x, height - 6.1, z], [x, height - 3.34, z + side * 1.68], 0.086, zinc);
			for (let j = 0; j < 5; j++) {
				const a = j / 5, b = (j + 1) / 5;
				g.rod(rib(a), rib(b), 0.125, cream);
				if (i === bays) continue;
				if (j % 2 === 0) g.rod(rib(a), rib(a, x + pitch), 0.07, steel);
				if ((i + j) % 5 !== 1 && j < 4) {
					const l = rib(a), r = rib(a, x + pitch), top = rib(b, x + pitch), end = rib(b);
					g.quad(l, r, top, end, 0x4b6776);
					g.quad(end, top, r, l, 0x4b6776);
				}
				if (j === 3) {
					const v = rib(a, x + pitch * 0.5);
					const drop = 0.41 + 1.14 * g.random();
					g.rod(v, [v[0], v[1] - drop, v[2]], 0.022, steel);
					g.drum(v[0], v[1] - drop - 0.35, v[2], 0.16, 0.36, amber, ENGINE, 0, 8);
					g.drum(v[0], v[1] - drop, v[2], 0.23, 0.071, brass, 0, 0, 8);
				}
			}
			if (i < bays) {
				const a = rib(1);
				g.rod(a, rib(1, x + pitch), 0.073, ice, ENGINE);
				g.block(x + pitch * 0.5, height - 2.47 + side * 0.42, z, pitch, 0.09, 0.104, amber, ENGINE);
			}
		}
	}
}

// 温室と旧倉庫のアーチ。屋根を前後に抜き、妻面だけを細い格子とガラスで塞ぐ。
function vault(g, x, y, z, width, rise, depth, glass, edge) {
	const point = (i, t) => {
		const a = i * Math.PI / 12;
		return [x - width * 0.5 * Math.cos(a), y + rise * Math.sin(a), z - depth * t];
	};
	for (let j = 0; j < 12; j++) {
		const p = point(j, 0), q = point(j + 1, 0), r = point(j + 1, 1), s = point(j, 1);
		g.quad(p, q, r, s, glass, 0, 233 + j);
		g.rod(p, q, 0.104, edge);
		if (j % 2 === 0) g.rod(p, s, 0.067, edge);
		// 妻の中央寄りは明るく、軒にかかる部分は遮光する。
		g.quad([p[0], y - 0.27, z], [q[0], y - 0.27, z], q, p, glass, LOUNGE);
		g.quad([r[0], y - 0.27, r[2]], [s[0], y - 0.27, s[2]], s, r, steel);
		if (j > 0 && j % 2 === 0) g.rod([p[0], y - 0.27, z], p, 0.042, edge);
	}
	g.block(x, y - 0.33, z, width + 0.19, 0.23, 0.32, edge);
}

// 通りの突き当たりにある駅の扇窓。色ガラスの奥行き、真鍮の押縁、外周の影を
// 既存の街区の頂点色で描く。旅客用の扉と庇は車の折り返し地点より奥に収める。
function stationFront(g) {
	const point = (angle, r, z) => [-11.91 * r * Math.cos(angle), 13 + 10.71 * r * Math.sin(angle), z];
	const enamel = [0x235462, 0x406777, 0x3e8581, 0x416576, 0x315066, 0x638983];
	const stations = [0.002, 0.23, 0.44, 0.856, 1];
	for (let j = 0; j < 24; j++) {
		const left = j * Math.PI / 24, right = (j + 1) * Math.PI / 24;
		const index = Math.min(j, 23 - j);
		for (let i = 1; i < stations.length; i++) {
			const lo = stations[i - 1], hi = stations[i];
			const amberGlass = i === 1 || (i === 2 && index % 4 === 0) || (i === 4 && index % 3 === 1);
			const pane = amberGlass ? 0xe59551 : enamel[(index + i * 2) % enamel.length];
			const light = i === 3 ? 0.76 : 0.57;
			g.wash(point(left, lo, 0.077), point(right, lo, 0.077), point(right, hi, 0.077), point(left, hi, 0.077),
				pane, LOUNGE, 0.29, light, i === 4 ? 0.22 : 1.05, 0.63);
			g.quad(point(left, hi - 0.012, 0.18), point(right, hi - 0.012, 0.18),
				point(right, hi, 0.18), point(left, hi, 0.18), i === 2 ? brass : iron);
		}
		const root = j % 3 === 0 ? 0.016 : 0.225;
		const width = j % 3 === 0 ? 0.011 : 0.005;
		g.quad(point(left - width, root, 0.27), point(left + width, root, 0.27),
			point(left + width, 1, 0.27), point(left - width, 1, 0.27), j % 3 === 0 ? brass : iron);
		const mid = (left + right) / 2;
		g.quad(point(left, 0.48, 0.16), point(mid, 0.68, 0.16), point(right, 0.81, 0.16),
			point(mid, 0.704, 0.16), zinc);
	}
	for (const y of [0.49, 4.67, 8.54]) {
		g.block(0, y + 3.36, -1.49, 23.74, 0.19, 2.24, iron);
		for (let j = -5; j <= 5; j++) {
			const x = j * 2.13;
			const tint = j % 3 ? 0x536576 : 0xad7852;
			g.wash([x - 0.96, y, -2.76], [x + 0.96, y, -2.76], [x + 0.96, y + 2.86, -2.76], [x - 0.96, y + 2.86, -2.76],
				tint, LOUNGE, 0.14, 0.28, 0.8, 0.49);
			g.block(x, y + 2.99, -1.91, 1.47, 0.08, 0.117, 0xf4bb75, LAMP);
			if (y > 1) g.block(x, y + 0.92, -0.61, 2.11, 0.085, 0.08, brass);
		}
	}
	g.block(0, 3.51, 1.13, 15.76, 0.29, 3.07, 0x23383f, 0, 0, 0.13);
	g.block(0, 3.65, 2.69, 15.68, 0.08, 0.09, amber, ENGINE);
	for (const x of [-6.39, -2.13, 2.13, 6.39]) {
		g.block(x, 0.27, 2.22, 0.219, 3.26, 0.219, steel);
		g.block(x, 3.22, 2.22, 0.33, 0.24, 0.33, brass);
	}
}

// 旧倉庫を転用した書店。奥行きのある煉瓦のアーチ越しに照明、書棚、回廊が重なる。
// 通りに対して斜めに見通すと奥の本棚は柱で隠れる。袖壁の浅い書架にも本を収める。
// 見える小口・背・棚の前縁だけを作り、奥行きと陰影は頂点色に残す。
function sideShelves(g, x, bay, finish) {
	const colors = [0xe1c598,0x697e84,0xab6749,0x5c6765,0xc98854,0x7c3c35,0x3d6358,0xad9983];
	for (const side of [-1,1]) {
		const wall = x + side*(bay/2-0.243);
		const at = (z,y,d) => [wall-side*d,y,0.89+z*side];
		const facing = (a,b,y,top,front,hue,k) => {
			g.wash(at(a,y,front),at(b,y,front),at(b,top,front),at(a,top,front),hue,LAMP,
				k*0.38,k*0.51,k*0.97,k*0.61);
		};
		for (let j=0; j<5; j++) {
			const y = 1.13+j*0.331;
			facing(-0.667,0.667,y-0.045,y,0.197,0xc69766,0.677);
			g.quad(at(-0.665,y,0.196), at(0.665,y,0.196), at(0.665,y,0), at(-0.665,y,0), 0x9b694a);
			for (let k=0; k<8; k++) {
				const a = k*0.159-0.634, wave = Math.sin(k*2.35+j*4.38+side*1.6+x);
				const b = a + 0.144+0.009*wave, end = y+0.226+wave*0.041;
				const color = colors[(k*5+j*3+side+2+finish)%colors.length];
				const front = 0.162+0.019*wave;
				facing(a,b,y,end,front,color,0.98-0.114*j);
				if ((k+j)%3===1) facing(a+0.016,b-0.016,end-0.073,end-0.045,front+0.002,cream,0.98);
			}
		}
		facing(-0.667,0.667,2.76,2.791,0.213,0xffce86,1.33);
	}
}

function bookshop(g, width, finish) {
	const brick = finish ? 0xb76545 : 0x84564d;
	const trim = finish ? 0xab835b : 0x5a796c;
	const count = Math.max(3, Math.floor(width / 3.63));
	const bay = (width - 0.48) / count;
	g.block(0, 0, 0.33, width, 0.16, 3.89, 0x887054);
	g.block(0, 6.88, 0.23, width, 0.43, 3.7, brick);
	for (let i = 0; i <= count; i++) {
		const u = (i - count * 0.5) * bay;
		g.block(u, 0.14, 0.39, 0.47, 6.79, 3.14, brick);
		g.block(u, 4.79, 0.39, 0.58, 0.23, 3.27, cream);
		// 表通りから見える煉瓦の小口。目地を残し、外側の角だけ退色させる。
		for (let j = 0; j < 22; j++) {
			const y = 0.16 + j * 0.21;
			const l = u - 0.233, r = u + 0.233;
			const v = 1.97 + 0.005 * Math.sin(u + j * 4);
			const tone = j % 7 === 0 ? 0x955134 : brick;
			g.wash([l, y, v], [r, y, v], [r, y + 0.194, v], [l, y + 0.194, v],
				tone, 0, 0.34, 0.53, 0.97 + 0.28 * Math.sin(j * 4 + u), 0.77);
		}
		mullion(g, u, 0.16, 4.79, 2.085, 0.14, 0.14, trim);
		g.block(u, 0.16, 1.91, 0.57, 0.42, 0.44, 0x655148, 0, 0, 0.044);
		if (i === count) break;
		const x = u + 0.5 * bay;
		const arch = (j, z) => [x - Math.cos(j * Math.PI / 10) * (bay / 2 - 0.235), 5 + Math.sin(j * Math.PI / 10) * 1.55, z];
		for (let j = 0; j < 10; j++) {
			const a = arch(j, 2), b = arch(j + 1, 2);
			g.wash(a, b, [b[0], 6.92, 2], [a[0], 6.92, 2], j % 3 ? brick : 0x964633, 0, 1.19, 0.89, 0.47, 0.32);
			g.wash(b, a, arch(j, -1.08), arch(j + 1, -1.08), timber, LAMP, 0.13, 0.26, 0.84, 0.48);
			g.rod(a, b, j === 5 ? 0.125 : 0.078, cream);
			if (j && j % 2) g.rod([x, 5, 1.59], arch(j, 1.59), 0.035, trim);
		}
		const door = i === Math.floor(count * 0.5);
		const low = door ? 2.87 : 0;
		g.wash([u, low, -0.97], [u + bay, low, -0.97], [u + bay, 7, -0.97], [u, 7, -0.97],
			0xd99960, LOUNGE, 0.23, 0.45, 0.92, 1);
		if (door) entrance(g, x, bay - 0.36, 0.164, 0xffcd88);
		else {
			sideShelves(g, x, bay, finish);
			// 表紙を見せる新刊台。平積みの本の小口と、斜めに立てた本の背が交互に見える。
			g.block(x, 0.11, 2.02, bay - 0.91, 0.78, 0.73, timber);
			g.block(x, 0.89, 2.02, bay - 0.83, 0.078, 0.82, 0xb6814e);
			const edge = (bay - 0.98)/2;
			g.wash([x-edge,0.226,2.389],[x+edge,0.226,2.389],[x+edge,0.833,2.389],[x-edge,0.833,2.389],
				0x9d5937, LAMP, 0.096,0.21,0.67,0.48);
			for (const y of [0.228,0.79]) {
				g.quad([x-edge,y,2.395],[x+edge,y,2.395],[x+edge,y+0.019,2.395],[x-edge,y+0.019,2.395],brass,LAMP);
			}
			for (let j = -2; j <= 2; j++) {
				const p = x + j * (bay - 1.16) / 5;
				const cover = [0x4a7067, 0xb96e43, 0xd7af76, 0x44648b, 0x974344][j + 2];
				if (j % 2) {
					for (let k = 0; k < 3; k++) {
						const u = p + 0.029 * k, v = 0.974 + 0.063 * k;
						g.block(u, v, 2.06, 0.29, 0.061, 0.41, cover, LAMP);
						g.quad([u - 0.13, v + 0.01, 2.268], [u + 0.13, v + 0.01, 2.268],
							[u + 0.13, v + 0.046, 2.268], [u - 0.13, v + 0.046, 2.268], cream, LAMP);
					}
				} else {
					const edge = (a, h, d = 0) => [p + a, 0.97 + h, 2.18 - h * 0.36 + d];
					g.quad(edge(-0.14, 0), edge(0.14, 0), edge(0.14, 0.4), edge(-0.14, 0.4), cover, LAMP);
					g.quad(edge(-0.11, 0.276, 0.005), edge(0.11, 0.276, 0.005), edge(0.11, 0.317, 0.005), edge(-0.11, 0.317, 0.005), cream, LAMP);
				}
			}
		}
		for (let k = door ? 5 : 0; k < 9; k++) {
			const y = 0.31 + k * 0.53;
			g.block(x, y, -0.43, bay - 0.44, 0.072, 0.93, timber);
			const unit = (bay - 0.64) / 13;
			for (let m = 0; m < 13; m++) {
				const a = x + (m - 6.5) * unit, b = a + unit - 0.021;
				const h = y + 0.33 + g.random() * 0.19;
				const lean = m % 6 === 2 ? 0.045 : 0;
				const v = -0.085 + 0.061 * Math.sin(m * 3.42 + k);
				g.wash([a, y, v], [b, y, v], [b + lean, h, v], [a + lean, h, v],
					g.pick([0x965132, 0x5a4538, 0x8a753f, 0xb5a585, 0x355154, 0x652929]), LAMP, 0.28, 0.15, 0.87, 1.31);
			}
		}
		g.block(x, 2.93, 0.88, bay, 0.21, 2.34, timber);
		g.block(x, 2.87, 2.01, bay - 0.53, 0.055, 0.073, amber, ENGINE);
		for (const k of [-1, 0, 1]) mullion(g, x + k * bay * 0.195, 0.15 + low, 5, 1.64, 0.051, 0.09, trim);
		g.block(x, 4.95, 1.58, bay - 0.42, 0.088, 0.13, trim);
		g.rod([x, 6.53, 1.11], [x, 5.06, 1.11], 0.025, iron);
		g.rod([x, 4.8, 1.11], [x, 5.08, 1.11], 0.38, brass, 0, 0.12, 8);
		g.drum(x, 4.71, 1.11, 0.23, 0.11, amber, ENGINE, 0, 8);
	}
}

// 劇場は張り出した曲面の庇に電球を並べる。温室側は吹き抜けで、中二階から植栽を垂らす。
// 劇場のホワイエ。色ガラスの背後に、天体と稜線を描いた二色刷りのポスター。
function playbill(g, x, w, i) {
	const gold = i%2 ? 0xe7b772 : 0x85cdc9;
	const sky = i%2 ? 0xa34636 : 0x354c69;
	const base = i%2 ? 0x37243b : 0x16283c;
	const r = Math.min(0.48,w*0.289);
	const point = (u,v,z=1.63) => [x+r*u,0.693+v*r,z];
	const strip = (l,b,right,t,hue,depth) => g.quad(point(l,b,depth),point(right,b,depth),point(right,t,depth),point(l,t,depth),hue,LAMP);
	strip(-1.13,-0.124,1.13,3.47,brass,1.602);
	strip(-1.081,-0.088,1.081,3.412,iron,1.61);
	g.wash(point(-1,0),point(1,0),point(1,3.32),point(-1,3.32),sky,LAMP,0.15,1.43,0.66,0.19);
	const axis = i%2 ? 0.25 : -0.31;
	const star = j=>point(axis+0.611*Math.cos(j*tau/18),2.09+0.611*Math.sin(j*tau/18),1.638);
	for (let j=0;j<18;j+=2) g.quad(point(axis,2.09,1.638),star(j),star(j+1),star(j+2),gold,ENGINE);
	for (let k=0;k<9;k++) {
		const a = -1+2*k/9;
		const y = 0.917 + 0.59*(1+Math.sin(k*1.402+i*3.09))*0.7;
		strip(a,0,a+2/9,y,base,1.648);
		if (k%3===1) strip(a+0.04,y-0.442,a+0.067,y+0.285,sky,1.654);
	}
	strip(-0.727,0.385,0.714,0.481,gold,1.659);
	strip(-0.521,0.221,0.49,0.251,gold,1.66);
}

function pavilion(g, width, garden) {
	const accent = garden ? 0x67a994 : 0xc34632;
	g.block(0, 0, 0.49, width, 0.19, 4.22, garden ? timber : cream);
	g.block(0, 7.01, 0.31, width, 0.33, 3.86, iron);
	for (const { i, w, x, count: bays } of pavilionBays(width)) {
		const door = garden ? i === 2 : i === Math.floor(bays / 2);
		const sill = door ? 2.87 : 0.19;
		g.room(x, sill, -0.93, w, 6.9 - sill, garden ? g.pick([0x82b197, 0xd7be89, 0x466b60]) : 0xb85632, true);
		if (door) entrance(g, x, w, 0.193, garden ? 0x9ebf9c : 0xff9664);
		mullion(g, x - w / 2, 0.12, 7.21, 1.87, 0.116, 0.28, garden ? 0x2e594b : brass);
		if (garden) {
			const y = 3.3 + Math.sin(i * 0.78) * 0.78;
			// 温室の換気窓は上端を軸に少しずつ押し出す。
			const l = x - w / 2 + 0.061, r = x + w / 2 - 0.061;
			const v = 2.11 + 0.21 * Math.cos(i * 1.7);
			g.wash([l, 5.79, v], [r, 5.79, v], [r, 6.96, 1.77], [l, 6.96, 1.77],
				0x62968c, LAMP, 0.099, 0.31, 0.95, 0.72);
			g.rod([l, 5.79, v], [r, 5.79, v], 0.061, 0x355447);
			for (const p of [l, r]) g.rod([p, 5.79, v], [p, 6.96, 1.77], 0.046, 0x355447);
			for (const dir of [-1,1]) g.rod([x+dir*w*0.37,7.08,1.82],[x+dir*w*0.37,y,1.82],0.011,zinc);
			if (!door) g.wash([l,0.22,-0.84],[r,0.22,-0.84],[r,y+0.096,-0.84],[l,y+0.096,-0.84],
				i%2 ? 0xb2cc8d : 0x8eaf99, LAMP, 0.071,0.127,0.59,0.86);
			g.planter(x, y, 1.86, w - 0.11);
			g.block(x, y - 0.12, 1.86, w, 0.125, 0.76, timber);
			g.block(x, y - 0.16, 2.19, w - 0.32, 0.045, 0.07, amber, LAMP);
			if (i !== 2) {
				const height = 0.63+0.14*Math.cos(5*x);
				const clay = [0xb56948,0x9b7b56,0x6b7877,0x814936][i%4];
				g.rod([x,0.19,1.44],[x,height+0.08,1.44],0.298,clay,0,0.453,12);
				g.drum(x,height+0.06,1.44,0.47,0.083,clay,0,0,12);
				g.drum(x,height+0.143,1.44,0.425,0.011,0x291e16,0,0,12);
				g.bough(x,height+0.15,1.44,1.39,14);
				g.bough(x,height+0.16,1.64,0.47,8);
			}
		} else {
			if (!door) {
				g.block(x, 0.18, 1.47, w - 0.07, 2.63, 0.13, 0x283438, 0, i * 5);
				if (Math.abs(i-Math.floor(bays/2)) === 1) {
					const j = i<bays/2 ? 1 : -1;
					g.wash([x-w*0.42,0.55,1.556],[x+w*0.42,0.55,1.556],[x+w*0.42,2.67,1.556],[x-w*0.42,2.67,1.556],
						0x684135, LOUNGE, 0.13,0.84,0.691,0.11);
					g.block(x+j*0.43,1.05,1.627,0.057,0.71,0.066,brass);
					for (const h of [1.097,1.71]) g.block(x+j*0.43,h,1.572,0.059,0.047,0.148,brass);
				} else playbill(g,x,w,i);
			}
			for (let j = -1; j <= 1; j++) {
				const h = 1.47 + Math.cos((x + j * 0.42) * 0.83) * 0.58;
				g.block(x + j * 0.43, 4.05, 1.53, 0.23, h, 0.22, accent, LAMP);
			}
		}
	}
	for (const s of [-1, 1]) g.block(s * (width / 2 - 0.13), 0, 0.44, 0.26, 7.11, 3.12, garden ? timber : brass);
	if (garden) {
		for (let j = -2; j <= 2; j++) {
			const x = j * width / 5;
			g.rod([x, 5.51, 1.74], [x, 7.19, 3.44], 0.11, timber);
			g.rod([x, 7.19, 3.44], [x, 7.19, 1.73], 0.105, brass);
		}
		for (let i = 0; i < 8; i++) g.block(0, 7.23, 1.96 + 0.21 * i, width, 0.082, 0.096, timber);
	} else {
		for (const y of [3.32, 3.91]) terrace(g, 0, y, 0, width, 4.34, cream, false);
		terrace(g, 0, 3.62, 0, width - 0.27, 4.26, accent, false);
		for (let j = -13; j <= 13; j++) {
			const z = 4.34 * (0.45 + 0.55 * Math.cos(j * Math.PI / 28));
			g.block(j * width / 28, 3.67, z + 0.046, 0.085, 0.116, 0.106, 0xffde9a, ENGINE);
		}
	}
}

// 上階も一棟ごとに奥行きと断面を変える。店舗の背後で幅いっぱいに立つ共通の箱は置かない。
function shopHouse(g, type, width, top, i, tone, neon, name) {
	const w = width - 0.41;
	// 路面階だけ外壁を後退させる。客席と入口から奥のカウンターまで約7m。
	g.block(0, -0.21, -7.28, width, 3.08, 4.42, 0x67544a);
	for (const s of [-1, 1]) g.block(s * (width - 0.18) / 2, -0.21, -3.02, 0.18, 3.08, 4.16, steel);
	if (type === 'books') {
		bookshop(g, w, i % 2);
		g.block(0, 6.56, 2.09, w * 0.75, 1.16, 0.19, 0x244544);
		for (const y of [6.6, 7.61]) g.block(0, y, 2.192, w * 0.74, 0.058, 0.06, brass);
		marquee(g, name, 6.79, 2.207, 0.69, 0xffd09e);
		const h = i % 2 ? 11.45 : 15.73;
		g.block(0, 2.87, -5.26, width, h - 3.08, 8.48, 0xaa6247, HOME, i + 121);
		g.block(0, 7.11, -0.11, w, h - 7.32, 3.82, i % 2 ? 0xa9593b : 0x74564c, HOME, i + 341);
		for (let k = -2; k <= 2; k++) {
			const x = k * w / 4.17;
			mullion(g, x, 7.08, h - 0.2, 2.1, 0.33, 0.46, 0xd39870);
			g.block(x, h - 0.47, 1.91, 0.51, 0.26, 0.61, cream);
			if (k === 2) break;
			for (let y = 7.58; y < h - 1; y += 4.28) {
				const u = x + w / 8.34;
				g.block(u, y, 2.05, w / 4.17, 0.14, 0.61, 0xad906e);
				mullion(g, u, y, y + 3.33, 1.934, 0.069, 0.18, 0x33463b);
				g.block(u, y + 3.26, 1.95, w / 4.17, 0.091, 0.37, 0x825331);
			}
		}
		g.block(0, h - 0.21, -3.68, width, 0.28, 11.51, 0x683c2c);
		vault(g, 0, h + 0.27, 1.91, w, w * 0.27, 11.3, 0x486d71, 0x466054);
	} else if (type === 'greenhouse') {
		pavilion(g, w, true);
		g.block(0, 6.29, 3.33, 5.76, 1.12, 0.27, 0x214039);
		marquee(g, name, 6.48, 3.49, 0.77, 0xd3fbe1);
		for (const side of [-1, 1]) g.rod([side * 2.67, 6.33, 3.28], [side * 2.67, 7.29, 1.86], 0.065, brass);
		g.block(0, 2.87, -5.22, width, 4.46, 8.42, 0x596f66, CABIN, i + 312, 0.61);
		const h = i % 2 ? 15.89 : 11.61;
		for (let y = 7.33; y < h - 0.1; y += 4.28) {
			const step = (y - 7.33) / 4.28;
			g.block(0, y, -4.09 - step, w - 0.64, 4.28, 9.71 - 2 * step, 0x48817e, OFFICE, 172 + i, 1.03);
			terrace(g, 0, y, 0.27 - 2 * step, w, 2.93, 0xa58c63, true);
			g.planter(0, y, 2.52 - 2 * step, w * 0.53);
		}
		g.block(0, h, -5.41, w, 0.28, 7.84, zinc, 0, 0, 0.61);
		for (const dir of [-1, 1]) vault(g, dir * w / 4, h + 0.48, -1.63, w * 0.473, 2.18, 7.61, 0x65887f, 0x385755);
	} else if (type === 'theatre') {
		pavilion(g, w, false);
		// 浅い階段状の縁を重ね、ガラスの庇から半歩引いた位置に劇場名を置く。
		g.block(0, 4.09, 2.79, 9.2, 2.39, 0.37, 0x511b21);
		for (let k = 0; k < 3; k++) {
			const w = 9.41 + k * 0.78;
			g.block(0, 4.16 + k * 0.16, 2.97, w, 0.063, 0.067, amber, LAMP);
			g.block(0, 6.39 - k * 0.16, 2.97, w, 0.063, 0.067, brass);
		}
		marquee(g, name, 4.68, 3.04, 1.26, 0xffde97);
		for (const dir of [-1, 1]) {
			g.rod([dir * 3.81, 5.52, 2.86], [dir * 3.81, 7.18, 1.63], 0.106, brass);
			for (let j = -2; j <= 2; j++) {
				const u = dir * (3.69 + j * 0.17), h = 1.12 - Math.abs(j) * 0.27;
				g.block(u, 5.29 - h / 2, 2.98, 0.07, h, 0.085, 0xff8041, ENGINE);
			}
		}
		const radius = w * 0.47;
		g.block(0, 2.87, -5.39, width, top - 3.08, 8.51, 0x622e27, OFFICE, i + 17, 1.33);
		g.drum(0, 7.19, 1.94 - radius, radius, top - 7.19, 0xb39779, OFFICE, i + 73, 16);
		for (let y = 7.31; y < top; y += 4.28) {
			g.drum(0, y, 1.94 - radius, radius + 0.36, 0.32, cream, 0, 0, 16);
			g.drum(0, y - 0.14, 1.94 - radius, radius + 0.33, 0.16, 0xff753f, LAMP, 0, 16);
		}
		for (let k = -2; k <= 2; k++) {
			const h = top + 5 - Math.abs(k) * 1.56;
			g.block(k * 0.65, 6.51, 1.92, 0.62, h - 6.51, 1.31, brass);
			g.block(k * 0.65, 6.71, 2.59, 0.104, h - 7.08, 0.093, 0xffad52, ENGINE);
		}
	} else {
		const facade = g.pick([0x536d81, 0xb18b68, 0x8f9487, 0x573f37]);
		g.block(0, 2.87, -5.22, width, top - 3.04, 8.41, facade, HOME, 291 + i * 33, 0.57);
		g.block(0, 7.12, -0.54, width, top - 7.12, 3.86, steel, OFFICE, 673 + i * 51, 0.74);
		g.block(0, top, -3.83, width + 0.24, 0.38, 11.22, zinc, 0, 0, 0.82);
		g.block(1.24, top + 0.38, -4.13, width * 0.54, 3.16, 5.7, steel, OFFICE, 145 + i, 0.74);
		for (let j = 0; j < 3; j++) g.block(-width * 0.33, top + 0.38, -2 - j * 1.65, 1.6, 0.91 + g.random() * 0.81, 1.36, iron);
		for (const dir of [-1, 1]) {
			const u = dir * (width / 2 - 0.26);
			g.block(u, 0, 0.14, 0.51, top, 3.29, iron);
			g.block(u, 0, 1.87, 0.14, top + 0.22, 0.19, brass);
			g.block(u - dir * 0.18, 7.26, 1.82, 0.088, top - 7.32, 0.121, zinc);
		}
		restaurant(g, 0, width - 0.96, tone, i);
		restaurant(g, 3.6, width - 0.96, i % 3 ? tone : 0x647886, i + 3);
		for (let y = 7.45; y < top - 0.6; y += 4.28) {
			if (g.random() < 0.46) terrace(g, 0, y, 1.33, width - 1.23, 2.49, facade, true);
			else {
				g.block(0, y, 1.51, width - 0.65, 0.27, 0.86, steel);
				g.block(0, y - 0.07, 1.76, width * 0.69, 0.076, 0.11, neon, LAMP);
			}
		}
	}
}

// 鉢から垂れる常緑の蔓。根元の葉は暗く、外へ反る葉先ほど空と街灯の光を拾う。
function hangingGarden(g, x, y, z, span, drop, seed) {
	const rng = createRng(seed);
	const leaves = canopies[Math.abs(seed) % canopies.length];
	const count = Math.ceil(span * 2.1);
	for (let i = 0; i < count; i++) {
		const u = x + ((i + rng()) / count - 0.5) * span;
		const length = (0.32 + 0.68 * rng()) * drop;
		const point = t => [u + 0.12 * Math.sin(t * 3 + i), y - length * t, z + 0.17 * Math.sin(2.77 * t) + 0.071 * Math.cos(i)];
		const rows = 3 + Math.round(length * 2.71);
		let a = point(0);
		for (let j = 1; j <= rows; j++) {
			const b = point(j / rows);
			const dir = (i + j) % 2 ? 1 : -1;
			const radius = (0.13 + rng() * 0.21) * (1.24 - j / rows * 0.46);
			// 細い蔓に左右交互の葉。葉柄から一度こちらへ反り、先端だけ壁へと戻る。
			const tone = leaves[Math.floor(rng() * leaves.length)];
			const bend = 0.42 + 0.18 * Math.cos(i + j * 2.8);
			const edge = (t, w) => [a[0] + dir * radius * (t + w * 0.63),
				a[1] - radius * (1.27 * t - w - bend * Math.sin(t * Math.PI)),
				a[2] + radius * (0.97 * Math.sin(t * 2.59) + w * Math.sin(j))];
			const light = (t, side) => 0.14 + (0.69 + 0.28 * Math.cos(j)) * t + side * (0.055 + 0.26 * Math.sin(t * 3));
			g.quad([a[0] - 0.011, a[1], a[2]], [b[0] - 0.009, b[1], b[2]], [b[0] + 0.009, b[1], b[2]],
				[a[0] + 0.011, a[1], a[2]], 0x4d552d);
			const l = edge(0.51, -0.39), r = edge(0.51, 0.4);
			g.leafPanel(edge(0, -0.048), edge(0, 0.048), l, r, tone, 0, 0.51, light);
			g.leafPanel(l, r, edge(1, -0.019), edge(1, 0.019), tone, 0.51, 1, light);
			a = b;
		}
	}
}

// 店先の果物は天面と側面の光を別々に焼き込む。箱の底に沈む面は作らない。
function produce(g, x, y, z, radius, tone) {
	const ring = (h, r) => [0, 1, 2, 3].map(k => {
		const a = (k + 0.5) * Math.PI / 2 + x * 3.12;
		return [x + Math.sin(a) * radius * r, y + h * radius, z + Math.cos(a) * radius * r];
	});
	const low = ring(0.03, 0.57), mid = ring(0.91, 1.12), high = ring(1.81, 0.53);
	for (let k = 0; k < 4; k++) {
		const j = (k + 1) % 4;
		g.wash(low[k], low[j], mid[j], mid[k], tone, LAMP, 0.13, 0.09, 0.56, 0.72);
		g.wash(mid[k], mid[j], high[j], high[k], tone, LAMP, 0.72, 0.56, 1.28, 1);
	}
	g.wash(...high, tone, LAMP, 1, 1.18, 1.38, 1.24);
}

function fruitStand(g, width) {
	const fruit = [0xf08a27, 0xc93a26, 0xa9bd3a, 0xf4c149];
	const rng = createRng(23211);
	for (let box = 0; box < 4; box++) {
		const x = (box - 1.5) * width / 4;
		const w = width / 4 - 0.067;
		g.block(x, 0, 0.16, w, 0.71, 1.29, 0x614330);
		for (let k = 0; k < 3; k++) {
			const z = 0.65 - k * 0.37, y = 0.73 + 0.18 * k;
			g.block(x, y - 0.17, z, w, 0.18, 0.39, 0xb17841);
			g.block(x, y - 0.058, z + 0.188, w, 0.126, 0.031, 0xe3b577);
			for (let j = 0; j < 5; j++) {
				const p = x + (j - 2) * w / 5;
				produce(g, p, y, z + 0.111 * (rng() - 0.5), 0.106 + rng() * 0.036, fruit[box]);
			}
		}
		g.block(x - 0.19, 0.314, 0.812, 0.49, 0.25, 0.028, iron);
		for (let k = 0; k < 3; k++) {
			const a = x - 0.37, b = a + 0.15 + rng() * 0.22, h = 0.373 + 0.063 * k;
			g.quad([a, h, 0.829], [b, h, 0.829], [b, h + 0.021, 0.829], [a, h + 0.021, 0.829], cream, LAMP);
		}
	}
}

// 十字路から市場を見渡せる門。車道と歩道の外に支柱を置き、看板と植栽は庇の高さに吊るす。
function marketGate(g) {
	const point = (i, v) => {
		const a = Math.PI * i / 16;
		return [-6.78 * Math.cos(a), 6.18 + 4.77 * Math.sin(a), v];
	};
	for (const s of [-1, 1]) {
		const x = s * 6.78;
		g.block(x, 0, -0.41, 0.39, 6.21, 1.47, 0x385353);
		g.block(x, 0.03, 0.34, 0.094, 6.17, 0.062, brass);
		g.rod([x, 4.85, 0], [s * 4.77, 9.58, 0], 0.13, brass);
		g.block(s * 4.89, 7.11, 0, 2.54, 0.37, 1.66, timber);
		hangingGarden(g, s * 4.89, 7.53, 0.84, 2.61, 1.94, s * 135);
		g.rod([s * 2.93, 8.86, -0.31], [s * 2.93, 10.49, -0.31], 0.076, brass);
	}
	for (let i = 0; i < 16; i++) {
		const a = point(i, 0.31), b = point(i + 1, 0.31), c = point(i + 1, -1.14), d = point(i, -1.14);
		g.rod(a, b, 0.18, 0x41766e);
		g.rod(c, d, 0.16, brass);
		g.rod(a, d, 0.102, steel);
		g.quad(a, b, c, d, 0x698b87);
		g.quad(d, c, b, a, 0xbc7540, LAMP);
	}
	g.block(0, 7.14, -0.27, 12.39, 0.21, 0.97, 0x8f6944);
	g.block(0, 7.26, -0.27, 7.89, 1.83, 0.73, 0x15393b, 0, 0, 0.21);
	for (const y of [7.38, 8.93]) g.block(0, y, 0.132, 7.58, 0.061, 0.081, brass);
	marquee(g, 'MARKET', 7.59, 0.171, 1.14, 0xffdd9b);
	g.block(0, 7.091, -0.27, 7.41, 0.047, 0.22, amber, ENGINE);
}

// 降下中に見える角地。青果店の裏へ上がるほどガラス屋根と植栽の間から下の階が覗く。
function cornerMarket(g) {
	g.block(0, 0, -1.11, 11.87, 8.42, 4.53, 0x51675e, OFFICE, 321, 0.76);
	g.block(0, 0, 2.61, 12.47, 0.13, 4.87, zinc);
	for (const x of [-5.67, -1.91, 1.91, 5.67]) {
		mullion(g, x, 0, 8.69, 4.475, 0.19, 0.33, 0x375750);
		g.rod([x, 3.48, 4.28], [x, 5.01, 1.16], 0.12, brass);
		g.block(x, 4.61, 2.78, 0.14, 0.19, 4.12, timber);
	}
	for (const s of [-1, 1]) {
		g.place(s * 3.69, 0.13, 2.93, 0, () => fruitStand(g, 3.49));
		for (let j = 0; j < 7; j++) {
			const x = (2.07 + j * 0.46) * s;
			const front = 5.37 + (j % 3) * 0.037;
			g.wash([x - 0.229, 4.24, front], [x + 0.229, 4.24, front], [x + 0.229, 4.89, 4.79], [x - 0.229, 4.89, 4.79],
				j % 2 ? 0xb76741 : 0xe0c293, 0, 0.83, 1.27, 0.36, 0.16);
			mullion(g, x, 5.59, 8.42, 2.27, 0.067, 0.94, j % 3 ? 0x41594c : timber);
		}
		for (let j = 0; j < 4; j++) {
			const x = (j + 2.48) * 0.88 * s;
			g.block(x, 2.98, 3.29, 0.039, 1.72, 0.043, iron);
			g.rod([x, 2.81, 3.29], [x, 3.15, 3.29], 0.27, amber, ENGINE, 0.112, 8);
		}
	}
	g.block(0, 4.86, 2.5, 12.62, 0.32, 5.11, timber);
	g.block(0, 4.93, 4.91, 4.26, 0.96, 0.57, 0x382b24);
	marquee(g, 'FARM', 5.13, 5.22, 0.54, 0xfde1a1);
	for (const s of [-1, 1]) hangingGarden(g, 4.23 * s, 5.37, 5.09, 3.77, 1.41, s * 783);
	for (const y of [5.15, 8.42]) {
		g.block(0, y, 2.28, 12.16, 0.44, 4.94, 0x59685e);
		g.planter(0, y + 0.41, 4.24, 11.13);
	}
	vault(g, 0, 9.17, 4.26, 9.7, 3.71, 7.68, 0x5b8885, 0x8f7351);
}

// 交差点に面した喫茶店の妻側。上空からは小さな屋根庭園と採光窓、通りからは客席が見える。
function teaHouse(g) {
	for (const h of [0.14, 3.62, 7.1, 10.58]) {
		g.block(0, h - 0.24, 1.04, 7.74, 0.25, 4.49, 0x956c4f, 0, 0, 0.39);
		if (h > 10) break;
		for (let j = -2; j <= 2; j++) {
			const u = j * 1.41;
			cafeWall(g, u, h, 1.41, 0xe3aa83, j % 2 === 0, j !== -2);
			if (h < 1) cafeScreen(g, u, h, 1.41, 2, false);
			else if (Math.abs(j) === 2) {
				for (let k = -3; k <= 3; k++) mullion(g, u + k * 0.17, h, h + 3.26, 3.06, 0.065, 0.27, timber);
			}
			g.block(u - 0.71, h, 0.57, 0.082, 3.31, 0.23, timber);
		}
		for (const side of [-1, 1]) {
			bistroTable(g, side * 1.68, h + 0.862, 1.74, 0x477367, side + 2);
			g.block(side * 3.46, h, 2.74, 0.16, 3.33, 0.19, brass);
			g.block(side * 1.69, h + 3.21, 1.71, 2.42, 0.073, 0.11, amber, ENGINE);
		}
		if (h > 1) {
			g.block(0, h + 1, 3.18, 7.01, 0.062, 0.079, brass);
			for (let j = -3; j <= 3; j++) g.block(j * 1.05, h, 3.18, 0.064, 1, 0.054, steel);
		}
	}
	g.block(0, 6.54, 3.19, 5.61, 1.42, 0.39, 0x294542);
	marquee(g, 'CAFE', 6.81, 3.41, 0.87, 0xffda87);
	g.planter(0, 10.59, 2.92, 6.89);
	hangingGarden(g, 0, 10.86, 3.27, 6.82, 1.96, 695);
	for (const side of [-1, 1]) g.bough(side * 1.89, 10.58, 1.76, 2.1, 28);
}

function market(g) {
	const rand = g.random;
	const tones = [0x926b51, 0x2e736d, 0x9b3c37, 0x495377, 0xc3904e, 0x576e58];
	const neon = [0xffc579, 0x66eddf, 0xff774c, 0x99bcff, 0xffce89, 0xffae94];
	for (const side of [-1, 1]) {
		const center = -115 + side * 8.42;
		g.block(75, -70, center, 126, 0.133, 6.37, 0x7c8281);
		g.block(75, -69.94, center - side * 3.22, 126, 0.098, 0.13, zinc);
		for (let x = 13; x < 138; x += 3.3) {
			g.block(x, -69.936, center - side * 3.29, 1.57, 0.042, 0.029, 0xffc490, LAMP);
		}
	}
	for (const { type, x, z, width, top, i, frontage, side, style } of marketPlots()) {
		const tone = tones[style];
		const name = { books: 'BOOKS', greenhouse: 'BLOOM', theatre: i === 4 ? 'LUNA' : 'SOL', cafe: i % 2 ? 'TEA' : 'CAFE' }[type];
		g.place(x, -69.86, z, side < 0 ? 0 : Math.PI, () => {
			shopHouse(g, type, width, top, i, tone, neon[style], name);
			if (type === 'greenhouse') {
				for (const dir of [-1, 1]) hangingGarden(g, dir * width * 0.35, 7.42, 3.51, width * 0.22, 2.61, i * 73 + dir);
			} else if (type === 'cafe') {
				g.block(width * 0.25, 7.04, 2.18, width * 0.42, 0.19, 2.08, timber);
				hangingGarden(g, width * 0.25, 7.24, 3.21, width * 0.41, 1.63, i * 917 + side);
			}
			if (type !== 'greenhouse') sign(g, -side * (width / 2 - 0.3), 4.1 + rand(), 3.52 + rand() * 2.96, tone, neon[style], style, name);
			if (i % 2) lamp(g, 0, -0.02, frontage - 5.62, 4.67 + rand(), 1);
			else {
				g.planter(0, -0.02, frontage - 5.92, 2.7);
				const pivot = [0.049,1.47,frontage-5.96], knot = [0.242,2.13,frontage-5.835];
				g.rod([0,0.027,frontage-5.92],pivot,0.096,0x60503f,0,0.075,8);
				g.rod(pivot,knot,0.074,0x584636,0,0.062,7);
				g.rod(knot,[0.3,2.63,frontage-5.81],0.062,0x5e4b39,0,0.039,6);
				for (let k = -1; k <= 1; k++) {
					const u = 0.3 + k * 0.4, y = 2.33 - Math.abs(k) * 0.42;
					if (k) g.rod(pivot, [u, y, frontage - 5.87], 0.044, 0x584534, 0, 0.026, 5);
					g.bough(u, y, frontage - 5.87, 1.23, 13);
				}
			}
		});
	}
	g.place(17.43, -69.86, -115, -Math.PI / 2, () => marketGate(g));
	g.place(12.36, -70, -97.72, -Math.PI / 2, () => cornerMarket(g));
	g.place(9.99, -69.86, -130.31, -Math.PI / 2, () => teaHouse(g));
	arcade(g, 21, 5, -59.33);
	arcade(g, 73, 7, -56.72);
	festoon(g, 45, 4.2, -59.38, 0xff9858);
	festoon(g, 56, -2.7, -59.79, 0xfab780);
	festoon(g, 59, 4.1, -60.11, 0x88d6d9);
	// 表通りの消失点に大きな半円窓。庇は前へせり出すほど高く、細くなる。
	g.place(164, -70, -116, -Math.PI / 2, () => {
		g.block(0, 0, -13.5, 24, 13, 21, 0x537274, OFFICE, 844, 0.82);
		g.block(0, 0, -0.62, 25, 0.38, 8.39, zinc, 0, 0, 1.23);
		g.block(0, 12.5, -12, 24, 0.53, 24, steel);
		vault(g, 0, 13, 0, 24, 10.8, 24, 0x243e49, brass);
		stationFront(g);
		for (let j = -5; j <= 5; j++) {
			g.room(j * 2.13, 0.38, -2.89, 2.13, 12.11, j % 3 ? 0xb1cfd0 : 0xefb676, true);
			g.block(j * 2.13, 0.38, -0.29, 0.19, 12.23, 0.53, brass);
		}
		for (const y of [4.2, 8.1]) g.block(0, y, -1.42, 24, 0.42, 3.12, steel);
		terrace(g, 0, 4.62, -1, 23.84, 4.53, cream, false);
		for (const s of [-1, 1]) {
			g.rod([s * 11.87, 0.21, 0.52], [s * 11.85, 13, 0.54], 0.53, brass);
			g.rod([s * 11.87, 0.21, 0.52], [s * 12.89, 11.97, 3.1], 0.47, cream);
		}
		const edge = (j, front) => {
			const a = j * Math.PI / 24;
			return [-(front ? 12.89 : 11.85) * Math.cos(a),
				front ? 11.97 + 15.5 * Math.sin(a) : 13 + 10.8 * Math.sin(a),
				front ? 3.1 + 2.24 * Math.sin(a) : 0.54];
		};
		for (let j = 0; j < 24; j++) {
			const a = edge(j, true), b = edge(j + 1, true), c = edge(j + 1, false), d = edge(j, false);
			g.rod(a, b, 0.29, cream);
			g.rod(a, d, 0.21, brass);
			g.rod(d, c, 0.091, ice, ENGINE);
			if (j % 3 !== 1) {
				g.quad(a, b, c, d, steel);
				g.quad(d, c, b, a, 0x674931, LAMP);
			}
		}
	});
	g.drum(183, -70, -95, 16.6, 72, steel, OFFICE, 345, 28);
	for (let y = -64; y < 2; y += 6.42) {
		g.drum(183, y, -95, 17.9, 0.51, zinc, 0, 0, 28);
		g.drum(183, y - 0.146, -95, 17.64, 0.15, amber, LAMP, 0, 28);
	}
	for (let k = 0; k < 14; k++) {
		const a = k * tau / 14;
		g.block(183 + 16.6 * Math.sin(a), -70, -95 + 16.6 * Math.cos(a), 0.45, 73, 0.45, brass);
	}
}

// 張り出した窓の間に、細い木格子と植栽を挟む。1フロアごとにガラスの折れる位置が移る。
// 出窓は奥壁まで2〜4m。家具・カーテン・照明を同じバッチに入れ、斜めからも
// 同じ壁紙の板が連続しないよう、腰窓の内側に読書席、食卓、書斎を作り分ける。
function windowRoom(g, x, y, w, reach, lit, color, id) {
	const back = -1.024, top = y + 2.98;
	const left = x - w / 2, right = x + w / 2;
	const light = lit ? LAMP : 0;
	const wall = (a, b, low, high, z, tint, kind = 0) =>
		g.quad([a, y + low, z], [b, y + low, z], [b, y + high, z], [a, y + high, z], tint, kind);
	const off = (id % 2 ? -1 : 1) * w * 0.185;
	const desk = x + off, door = x - off * 1.5;
	const hue = lit ? color : 0x526677;
	g.wash([left, y, back], [right, y, back], [right, top, back], [left, top, back], hue, lit ? LOUNGE : 0,
		0.17, 0.11, off < 0 ? 0.32 : 0.79, off < 0 ? 0.73 : 0.26);
	const inset = w * 0.19;
	g.wash([left + inset, top, reach], [right - inset, top, reach], [right, top, back], [left, top, back], hue, light, 0.11, 0.17, 0.86, 0.74);
	// 核となる柱、天井を照らす折り上げ、木枠と引込みのカーテン。
	g.block(left, y, -0.69, 0.12, 3.04, 0.78, 0x56453b);
	g.block(x, top - 0.135, reach - 0.14, w * 0.557, 0.14, 0.25, 0x765745);
	wall(door - 0.4, door + 0.4, 0, 2.32, -0.994, 0x674939, light);
	wall(door - 0.332, door + 0.326, 0, 2.21, -0.982, 0x232531);
	wall(door + 0.19, door + 0.22, 0.86, 1.33, -0.97, brass, light);
	for (let k = 0; k < 4; k++) {
		const side = off > 0 ? 1 : -1;
		const u = x + side * (0.245 * w - k * 0.096);
		const cloth = (id % 4 < 2) ? [0x646376, 0x989db0] : [0x725547, 0xa98261];
		wall(u - 0.054, u + 0.054, 0.21, 2.94, reach - 0.19 - 0.079 * (k % 2), cloth[k % 2], light);
	}
	// 椅子と机の位置で吊り下げ灯の高さ・光溜まりを変える。
	const deskZ = reach * 0.28 - 0.24;
	const h = y + (id % 3 === 2 ? 2.17 : 1.92);
	const lamp = x - off * 0.15;
	g.block(lamp, h, deskZ, 0.018, top - h, 0.018, iron);
	g.drum(lamp, h - 0.18, deskZ, id % 3 ? 0.247 : 0.148, 0.19, lit ? 0xffdf9b : brass, lit ? ENGINE : 0, 0, 8);
	g.drum(lamp, h, deskZ, 0.188, 0.046, brass, 0, 0, 8);
	if (id % 3 === 0) {
		g.block(x, y + 0.74, deskZ, 1.77, 0.082, 0.72, timber, light);
		for (const s of [-1, 1]) {
			g.block(x + s * 0.59, y, deskZ, 0.074, 0.741, 0.46, 0x4d352a);
			g.block(x + s * 0.464, y + 0.45, deskZ + 0.49, 0.416, 0.65, 0.092, 0x966b45, light);
		}
		g.block(x - 0.073, y + 0.831, deskZ, 0.12, 0.32, 0.14, 0x327775, light);
	} else if (id % 3 === 1) {
		const fabric = id % 2 ? 0x8b5543 : 0x436465;
		g.block(desk, y + 0.31, -0.42, 1.78, 0.34, 0.84, fabric, light);
		g.block(desk, y + 0.56, -0.71, 1.77, 0.57, 0.24, fabric, light);
		g.block(desk - off * 0.64, y + 0.59, -0.47, 0.38, 0.38, 0.13, cream, light);
		wall(desk - 0.47, desk + 0.47, 1.47, 2.4, -0.98, 0x544334);
		wall(desk - 0.435, desk + 0.435, 1.51, 2.36, -0.97, 0x588385, light);
		wall(desk - 0.34, desk + 0.042, 1.51, 2.04, -0.96, 0xc1744a, light);
	} else {
		for (let k = 0; k < 4; k++) {
			const a = desk - 0.58, b = desk + 0.57, v = 0.69 + 0.43 * k;
			g.block(desk, y + v, -0.8, b - a, 0.047, 0.41, timber, light);
			for (let j = 0; j < 5; j++) {
				const l = a + 0.05 + j * 0.133 + (k % 2) * 0.21;
				wall(l, l + 0.112, v + 0.05, v + 0.34 + 0.06 * Math.sin(k * 2 + j), -0.62, [0x854539, 0xb09265, 0x305659, iron][(j + k + id) % 4], light);
			}
		}
	}
}

function bayWindows(g, x, y, width, depth, step, shade) {
	const bays = Math.round(width / 3.52);
	const w = width / bays;
	for (let i = 0; i < bays; i++) {
		const u = x - width / 2 + i * w, lit = g.random() < 0.67;
		const accent = g.pick([0xefad67, 0x9d7050, 0x7aaca7, 0xf2c88a]);
		const reach = depth + (i % 2 ? 0.77 : -0.27);
		const left = u + ((step + i) % 3 ? 0.14 : 0.29) * w;
		const id = step * 17 + i;
		const open = y > -22 && id % 6 !== 0;
		if (open) windowRoom(g, u + w / 2, y, w, reach, lit, accent, id);
		const points = [[u, -1.09], [left, reach], [left + w * 0.54, reach], [u + w, -1.09]];
		for (let j = 0; j < 3; j++) {
			const [a, z] = points[j], [b, d] = points[j + 1];
			const strip = (l, h, color, kind) => g.quad([a, y + l, z], [b, y + l, d], [b, y + h, d], [a, y + h, z], color, kind);
			strip(0, 0.51, shade);
			if (!open) strip(0.51, 2.98, lit ? accent : 0x435a62, lit ? LOUNGE : CABIN);
			else {
				strip(0.51, 0.568, brass);
				strip(2.46, 2.511, iron);
				strip(2.511, 2.98, lit ? 0x9a714e : steel, lit ? LAMP : 0);
				g.quad([a, y + 0.51, z], [b, y + 0.51, d], [b, y + 0.51, -1.05], [a, y + 0.51, -1.05], timber);
			}
			strip(2.98, 3.35, timber);
			strip(3.35, 3.64, shade);
			g.block(a, y, z, 0.12, 3.64, 0.14, timber);
			if (j === 1) {
				g.block((a + b) / 2, y + 0.42, z + 0.036, 0.072, 2.67, 0.09, brass);
				if (lit) g.block((a + b) / 2, y + 3.18, z + 0.023, b - a - 0.13, 0.046, 0.071, amber, LAMP);
			}
		}
		g.quad(...points.map(([a, z]) => [a, y + 3.64, z]), shade);
		g.quad(...points.reverse().map(([a, z]) => [a, y, z]), timber);
		if ((i + step) % 3 === 1) g.planter(left + w * 0.27, y + 0.12, reach + 0.16, w * 0.48);
	}
}

function homes(g) {
	const rand = g.random;
	for (const side of [-1, 1]) {
		let end = side > 0 ? -14 : -20;
		for (let i = 0; i < (side > 0 ? 5 : 3); i++) {
			const w = 16 + rand() * 6;
			const center = end - w / 2;
			const top = side > 0 ? [2, 7.3, 12.7, 16.6, 8.9][i] : [7, -0.3, 3.7][i];
			const z = side > 0 ? -104.14 + rand() * 1.48 : -126.35 - rand() * 2.29;
			const style = (i + (side > 0 ? 0 : 2)) % 3;
			const color = [0xcbb897, 0x934f37, 0x407575][style];
			const offset = (i % 2 ? 1 : -1) * w * 0.34;
			g.place(center, 0, z, side > 0 ? Math.PI : 0, () => {
				g.block(0, -70, -7.46, w, top + 70, 12.81, color, HOME, 159 + i * 78, 1.41);
				if (style === 2) {
					g.drum(offset, -70, -0.98, 2.21, top + 73.16, steel, OFFICE, 659 + i, 12);
					g.drum(offset, top + 3.16, -0.98, 2.42, 0.38, cream, 0, 0, 12);
					g.drum(offset, top + 3.54, -0.98, 1.89, 0.48, 0x5da997, LAMP, 0, 12);
				} else {
					g.block(offset, -70, -4.96, 3.71, top + 72.7, 11.78, steel, OFFICE, 373 + i, 0.73);
					g.block(offset, top + 2.7, -4.96, 4.07, 0.31, 12.16, zinc, 0, 0, 0.79);
					g.block(offset, top + 3.01, -6, 1.73, 1.21, 5.34, steel);
				}
				for (const s of [-1, 1]) {
					g.block(offset + s * 1.17, -70, 1.06, 0.23, top + 72.71, 0.51, brass);
					g.block(offset + s * 1.17, top + 0.28, 1.34, 0.064, 1.56, 0.11, ice, LAMP);
				}
				// 住宅側は通りの高さに合わせ、間取りと点灯を階ごとに変える。
				const width = w - 6.22;
				const x = -Math.sign(offset) * 2.58;
				// 並木通りのエントランス。吹き抜けのロビーから天井の光を庇の裏に回す。
				g.block(x, -70, 1.01, width, 0.14, 4.29, timber);
				g.block(x, -64.82, 1.08, width + 0.41, 0.46, 4.43, color, 0, 0, 0.82);
				for (let k = -2; k <= 2; k++) {
					const u = x + width * k / 5;
					g.room(u, -69.86, -0.99, width / 5, 5.04, style === 2 ? 0x88c8c9 : 0xe8ab6d, k !== -1);
					g.block(u, -64.88, 2.41, width * 0.17, 0.064, 0.09, amber, LAMP);
					if (Math.abs(k) === 2) g.rod([u, -70, 2.22], [u + k * 0.46, -64.74, 2.22], 0.19, brass);
				}
				if (style === 1) {
					vault(g, x, top + 0.27, -1.52, width, width * 0.34, 11.87, 0x60909b, brass);
				} else if (style === 2) {
					for (let j = 0; j < 3; j++) {
						const y = top + 3.79 * j;
						g.block(x, y, -7.13 - j, width - j, 3.79, 10.7 - 2 * j, color, OFFICE, 411 + j, 1.37);
						g.block(x, y + 3.79, -7.13 - j, width + 0.3 - j, 0.22, 11.41 - 2 * j, cream, 0, 0, 1.65);
						if (j) g.planter(x, y + 0.21, -0.84 - j * 2, width * 0.64);
					}
				}
				terrace(g, x, top, -1.1, width + 0.93, 4.37, cream, true);
				g.planter(x, top, 1.8, width * 0.62);
				for (let j = 0; j < 3; j++) {
					const u = x + (j - 1) * width * 0.29, height = 1.19 + rand();
					g.rod([u, top, -0.17], [u, top + height, 0], 0.12, timber, 0, 0.058);
					g.bough(u, top + height - 0.25, 0, 2.32, 24);
				}
				for (let y = top - 3.64, f = 1; y > -67; y -= 3.64, f++) {
					if (y < -24) {
						if (y > -64.3) g.block(0, y, -0.93, w - 1.31, 0.34, 2.47, steel, 0, 0, 0.43);
						continue;
					}
					if (style === 1 || (style === 2 && f % 3 === 2)) {
						bayWindows(g, x, y, width, 1.71 + 0.56 * Math.cos(f * 1.03), f, color);
						continue;
					}
					const reach = 4.03 + 0.77 * Math.sin(i + f * 0.85);
					if (style === 2) {
						g.block(x, y - 0.33, reach / 2 - 1.1, width, 0.36, reach, cream, 0, 0, 0.73);
						g.block(x, y, reach - 1.14, width - 1.23, 0.83, 0.084, 0x457779, CABIN, 47 + f);
						g.block(x, y + 0.82, reach - 1.14, width - 1.22, 0.087, 0.141, brass);
					} else {
						terrace(g, x, y, -1.1, width, reach, f % 4 ? color : cream, true);
					}
					const n = Math.round(width / 2.02);
					const open = y > -22 ? 1 + (f + i) % (n - 3) : -2;
					const lit = rand() > 0.27;
					const tint = g.pick([0xf7b974, 0x94542e, 0xb78b64, 0xc38852, 0x6e9dae]);
					for (let j = 0; j < n; j++) {
						const u = x + ((j + 0.5) / n - 0.5) * width;
						if (j === open || j === open + 1) {
							if (j === open) {
								const middle = u + width / n * 0.5;
								windowRoom(g, middle, y + 0.07, 2 * width / n, 0.39, lit, tint, 13 * i + f);
								g.block(middle, y, 0.32, 0.061, 3.21, 0.095, zinc);
								g.block(middle, y + 3.01, -0.21, 2 * width / n, 0.17, 1.52, timber);
							}
							// 閉じた部屋と同じだけ乱数を消費し、隣の棟を移動させない。
							if (lit) rand();
							rand();
							rand();
						} else {
							g.room(u, y + 0.09, -1.01, width / n, 3.11, tint, lit && rand() > 0.15);
						}
					}
					g.block(x, y + 3.18, -0.44, width, 0.22, 1.02, iron);
					g.block(x + width / 2, y, -0.34, 0.23, 3.3, 1.44, steel);
					const dir = f % 2 ? 1 : -1;
					g.planter(x + dir * width * 0.14, y, reach * 0.78 - 1.06, width * (0.19 + rand() * 0.17));
					// 小さな読書席と、日差しを遮る木の縦ルーバー。
					const u = x - dir * width * 0.28;
					if (f % 3 === 1) {
						for (let j = -3; j <= 3; j++) g.block(u + j * 0.31, y, 0.73, 0.112, 3.36, 0.32, timber);
					} else {
						g.drum(u, y + 0.66, 0.94, 0.45, 0.069, cream, 0, 0, 8);
						g.block(u, y, 0.94, 0.11, 0.66, 0.11, steel);
						g.block(u + 0.7, y, 0.79, 0.43, 0.47, 0.52, timber);
						g.block(u + 0.92, y + 0.42, 0.79, 0.077, 0.52, 0.52, brass);
						if (lit) g.drum(u, y + 0.73, 0.92, 0.1, 0.18, amber, ENGINE, 0, 6);
					}
				}
			});
			end -= w + rand() * 2.1 + 1.09;
		}
	}
}

// 軌道港の格子桁。下弦材・斜材・斜張索の交点を揃え、係船中の機体を跨ぐ。
function crane(g, height, length) {
	const base = 8.14;
	const top = base + height;
	const red = 0xb84e2f, primer = 0xdda660;
	g.drum(0, base, 0, 3.42, 1.26, iron);
	g.drum(0, base + 1.26, 0, 3.18, 0.35, primer);
	g.drum(0, base + 1.61, 0, 2.64, 0.74, steel);
	for (const side of [-1, 1]) {
		for (const dir of [-1, 1]) {
			g.rod([2 * dir, base + 2.31, side * 1.56], [dir, top, side], 0.46, cream, 0, 0.31);
		}
		const sections = Math.ceil(height / 3.9);
		for (let j = 0; j < sections; j++) {
			const joint = k => {
				const t = k / sections;
				return [(k % 2 ? 1 : -1) * (2 - t), base + 2.31 + (height - 2.31) * t, side * (1.56 - 0.56 * t)];
			};
			g.rod(joint(j), joint(j + 1), 0.153, red);
			const [u, y, z] = joint(j);
			g.rod([u, y, z], [u, y, -z], 0.126, brass);
		}
		g.rod([-11, top, side * 1.12], [length, top, side * 1.12], 0.23, primer);
		g.rod([-11, top + 2.42, side * 0.86], [length, top + 2.42, side * 0.86], 0.28, cream);
		g.rod([1.61, top, side], [-0.87, top + 10.2, side * 0.57], 0.3, red, 0, 0.17);
		for (const dx of [-10.3, length * 0.43, length - 0.76]) {
			g.rod([-0.87, top + 10.2, side * 0.57], [dx, top + 2.46, side * 0.86], 0.082, zinc);
		}
		const joint = k => [-11 + (length + 11) * k / 22, top + (k % 2) * 2.42, side * (1.12 - (k % 2) * 0.26)];
		for (let k = 0; k < 22; k++) {
			g.rod(joint(k), joint(k + 1), 0.11, k % 4 === 2 ? red : cream);
			if (side === 1 && k % 2 === 0) {
				const [x, y, z] = joint(k);
				g.rod([x, y, z], [x, y, -z], 0.12, steel);
				g.block(x, y - 0.17, 0, 0.33, 0.19, 0.87, amber, ENGINE);
			}
		}
		const trolley = length * 0.69;
		g.rod([trolley, top, side * 0.43], [trolley, 17.76, side * 0.29], 0.068, iron);
	}
	g.block(length * 0.69, top - 0.52, 0, 2.13, 0.55, 1.89, steel);
	g.block(length * 0.69, 17.26, 0, 1.73, 0.62, 0.85, primer);
	g.block(-8.8, top - 1.27, 0, 4.34, 2.1, 3.51, red, 0, 0, 0.17);
	g.block(2.26, top - 2.63, 0.23, 3, 2.58, 3.46, steel, CABIN, 466, 0.41);
	g.block(3.7, top - 2.07, 0.23, 0.24, 0.92, 2.44, amber, LOUNGE);
	g.block(-0.87, top + 10.17, 0, 0.68, 0.47, 1.39, 0xff4c24, BEACON);
	g.block(length, top + 2.4, 0, 0.47, 0.38, 1.81, 0xff4c24, BEACON);
}

// 港の北側にある追跡アンテナ。焦点へ向かう支柱は実際の放物面から立ち上げる。
function receiver(g) {
	const tilt = 0.71, sin = Math.sin(tilt), cos = Math.cos(tilt);
	const point = (i, r, h = r * r / 15.2) => {
		const a = i * tau / 20, u = Math.sin(a) * r;
		return [u * cos + h * sin, 5.62 - u * sin + h * cos, Math.cos(a) * r];
	};
	g.drum(0, 0, 0, 3.21, 1.21, steel, 0, 0, 12);
	g.drum(0, 1.21, 0, 2.76, 0.32, amber, LAMP, 0, 12);
	g.rod([0, 1.53, 0], point(0, 0), 2.13, zinc, 0, 1.54, 8);
	for (let i = 0; i < 20; i++) {
		for (let j = 0; j < 3; j++) {
			const inner = 0.18 + j * 2.26, outer = inner + 2.26;
			const a = point(i, inner), b = point(i, outer), c = point(i + 1, outer), d = point(i + 1, inner);
			g.quad(a, b, c, d, i % 3 ? 0xbac5c8 : 0x909ba2);
			g.quad(d, c, b, a, steel);
			if (i % 2 === 0) g.rod(a, b, 0.057, zinc);
			if (j === 2) g.rod(b, c, 0.093, cream);
		}
		if (i % 5 === 0) g.rod(point(i, 5.4), point(0, 0, 3.8), 0.068, brass);
	}
	g.rod(point(0, 0, 3.5), point(0, 0, 4.28), 0.42, 0xec622b, BEACON, 0.29, 8, true);
}

function port(g) {
	g.block(-222, -73, -40, 71, 76.5, 139, steel, OFFICE, 122, 4.5);
	for (let y = 2.4; y > -54; y -= 6.42) {
		g.block(-186.14, y, -40, 1.33, 0.52, 131, zinc);
		g.block(-185.73, y - 0.24, -40, 0.32, 0.24, 126, 0x438dad, LAMP);
	}
	for (let i = 0; i < 5; i++) {
		const z = -90 + i * 25;
		g.block(-215, 3.43, z, 69, 3.83, 15.74, iron, 0, 0, 1.92);
		g.block(-215, 7.26, z, 69.7, 0.9, 16.21, steel, 0, 0, 2.24);
		g.block(-208, 8.16, z, 51, 0.079, 11.9, 0x363e45);
		if (i === 1 || i === 4) {
			// 貨物棟は半開きの扉から格納庫の奥まで見通せる。側壁の外にリブを回す。
			g.place(-197, 8.25, z, Math.PI / 2, () => {
				const h = i === 1 ? 9 : 15;
				vault(g, 0, h, 0, 14.98, 5.16, 44, 0x7a929d, cream);
				g.block(0, 0, -43, 15, h, 2, 0x9b683b, LOUNGE);
				for (const s of [-1, 1]) {
					g.block(7.37 * s, 0, -22, 0.43, h, 44, 0x7b6555);
					g.block(5.87 * s, 0, -0.17, 3.21, h, 0.31, 0x9d3d29);
					for (let j = 0; j < 6; j++) {
						const u = -8.45 * j;
						g.block(7.63 * s, 0, u, 0.54, h, 0.61, zinc);
						g.rod([6.91 * s, h - 0.31, u], [3.42 * s, h + 3.7, u], 0.16, steel);
						g.block(6.88 * s, h - 0.64, u - 1.13, 0.18, 0.23, 2.67, ice, ENGINE);
					}
					g.block(4.27 * s, 0.31, 0.1, 0.13, h - 0.61, 0.16, amber, ENGINE);
				}
			});
		} else {
			g.place(-237, 0, z, 0, () => crane(g, [24, 0, 28, 21][i], i % 2 ? 32 : 44));
		}
		for (const side of [-1, 1]) {
			g.block(-211, 8.19, z + side * 6.14, 57, 0.096, 0.21, amber, LAMP);
			for (let j = 0; j < 10; j++) {
				const x = -184 - j * 5;
				g.block(x, 8.16, z + side * 7.43, 1.57, 0.21, 0.37, zinc);
				g.block(x, 8.37, z + side * 7.43, 1.14, 0.078, 0.28, ice, ENGINE);
				g.block(x, 4.19, z + side * 7.79, 0.26, 3.13, 0.42, brass);
				g.block(-180.43, 4.77, z + side * (0.33 + j * 0.53), 0.29, 1.7, 0.19, zinc);
			}
		}
		g.block(-180.08, 7.61, z, 0.32, 0.16, 10.1, ice, ENGINE);
		g.block(-182.2, 8.16, z, 0.16, 0.13, 9.86, cream);
		if (i === 4) continue;
		// 整備所と積み上げたコンテナは離陸経路の外側に置く。
		const lane = z + 12.5;
		g.block(-224, 3.5, lane, 36, 9.15, 7.91, steel, OFFICE, i * 133, 1.56);
		g.block(-224, 12.65, lane, 36.61, 0.51, 8.13, zinc, 0, 0, 1.61);
		for (let j = 0; j < 8; j++) {
			const x = -211.5 - 6.69 * (j % 4), depth = lane + (j < 4 ? -1.42 : 1.42);
			for (let k = 0; k < 1 + (j * 7 + i) % 3; k++) {
				const y = 13.16 + k * 2.44;
				g.block(x, y, depth, 6.17, 2.43, 2.53, g.pick([0x9f4937, 0x7a8e91, 0x997146, 0x285061]));
				for (let m = 0; m < 5; m++) {
					const a = depth + (m - 2) * 0.48, u = x + 3.11;
					g.wash([u, y + 0.17, a + 0.05], [u, y + 0.17, a - 0.05],
						[u, y + 2.26, a - 0.05], [u, y + 2.26, a + 0.05], steel, 0, 0.14, 0.76, 1.22, 0.33);
				}
			}
		}
	}
	for (const z of [-98, -6]) {
		g.drum(-251, 3.4, z, 6.2, 38, steel, OFFICE, 247);
		g.drum(-251, 41.4, z, 9.35, 1, zinc);
		g.drum(-251, 42.4, z, 8.12, 4.34, iron, OFFICE, 386);
		g.drum(-251, 46.74, z, 9.15, 0.81, zinc);
		if (z === -98) {
			g.place(-251, 47.55, z, -0.34, () => receiver(g));
			continue;
		}
		g.drum(-251, 47.55, z, 1.13, 14.83, steel);
		g.drum(-251, 62.38, z, 0.54, 0.61, 0xff3014, BEACON);
	}
}

function observatory(g) {
	const x = -130, z = -151;
	g.drum(x, -72, z, 19, 86.4, steel, OFFICE, 554, 36);
	for (let j = 0; j < 18; j++) {
		const a = j * tau / 18;
		g.place(x, 0, z, a, () => {
			g.block(0, -51, 19.04, 0.64, 65.4, 0.71, cream);
			g.rod([0, 5.17, 19.42], [0, 14.45, 22.64], 0.54, brass);
			g.block(0, 15.34, 22.99, 0.13, 1.48, 0.12, steel);
			const edge = s => [23 * Math.sin(s), 16.8, 23 * Math.cos(s)];
			g.rod(edge(0), edge(tau / 18), 0.096, zinc);
			if (j % 3 === 0) lamp(g, 0, 15.44, 19.46, 3.5, 1);
		});
	}
	for (const [y, r, h, tone, kind] of [[14.4, 23.6, 0.89, zinc], [15.29, 23.5, 0.14, steel],
		[13.92, 22.3, 0.48, 0x66ccda, LAMP], [15.43, 16.82, 1.22, cream], [16.65, 15.7, 1.95, iron, CABIN],
		[18.6, 15.8, 0.38, brass], [18.98, 14.42, 0.76, steel]]) g.drum(x, y, z, r, h, tone, kind, 319, 48);
}

// 左右の半球を分け、開口部から鏡筒が覗く実際のスリットを残す。
function telescope(g) {
	const r = 14;
	for (const side of [-1, 1]) {
		const point = (a, b, radius) => {
			const theta = Math.max(0.012, a / 16 * Math.PI * 0.45);
			const phi = b / 28 * Math.PI;
			return [side * radius * Math.cos(theta), radius * Math.sin(theta) * Math.sin(phi), radius * Math.sin(theta) * Math.cos(phi)];
		};
		g.rod([side * 13.91, 0, 0], [side * 14.18, 0, 0], 0.32, steel, 0, 0.32, 8, true);
		for (let i = 0; i < 16; i++) {
			for (let j = 0; j < 28; j++) {
				const a = point(i, j, r), b = point(i + 1, j, r), c = point(i + 1, j + 1, r), d = point(i, j + 1, r);
				const hue = g.pick([0xc3c9c8, 0xb4c0bf, 0xb5bfc0, 0xbacecb]);
				if (side > 0) g.quad(d, c, b, a, hue);
				else g.quad(a, b, c, d, hue);
				if (i === 15 || i === 8) g.rod(b, c, i === 15 ? 0.24 : 0.07, i === 15 ? brass : steel);
				if (j % 4 === 0) g.rod(a, b, 0.058, zinc);
			}
		}
	}
	g.drum(0, -0.1, 0, 4.34, 3.27, iron);
	const end = n => [0, 2.1 + n * 0.49, n * 0.872];
	g.rod(end(0), end(21), 2.06, iron, 0, 1.63, 20, true);
	for (const n of [4, 7, 10, 12, 15, 18.4, 20.7]) g.rod(end(n), end(n + 0.28), 2.09, n === 18.4 ? brass : zinc, 0, 2.09, 20, true);
	g.rod(end(20.98), end(21.02), 1.44, 0x14315e, LAMP, 1.44, 20, true);
	g.rod(end(21), end(21.86), 1.86, steel, 0, 1.98, 20);
	for (let i = 0; i < 24; i++) {
		const a = i * tau / 24;
		g.block(14.01 * Math.sin(a), -0.16, 14.01 * Math.cos(a), 0.38, 0.27, 0.42, i % 4 ? ice : amber, LAMP);
	}
}

// 運河の水面は -76m。外側の桟橋は海面近くまで一段下げて、係留艇の甲板に繋ぐ。
function ferry(g, size) {
	const half = size / 2;
	const stations = [[-1, 1.2], [-0.84, 2.61], [-0.56, 3.2], [0.48, 3.14], [0.82, 2.41], [1, 0.27]];
	for (let i = 1; i < stations.length; i++) {
		const [a, u] = stations[i - 1], [b, v] = stations[i];
		for (const side of [-1, 1]) {
			const x = a * half, y = b * half;
			const section = (h, k) => [[x, h, u * k * side], [y, h, v * k * side]];
			const strip = (low, high, tint, kind) => {
				if (side === 1) g.quad(low[0], low[1], high[1], high[0], tint, kind);
				else g.quad(low[1], low[0], high[0], high[1], tint, kind);
			};
			strip(section(-1.5, 0.69), section(0.64, 0.93), 0x753d31);
			strip(section(0.64, 0.93), section(1.71, 1), 0x283e51);
			strip(section(1.71, 1), section(1.92, 1), cream);
			strip(section(1.92, 1), section(1.92, 0), steel);
			g.rod([x, 2.67, side * u], [y, 2.67, side * v], 0.058, cream);
			g.block(x, 1.91, side * u, 0.071, 0.81, 0.073, zinc);
		}
	}
	g.block(-half, -0.62, 0, 0.13, 2.52, 2.4, iron);
	g.block(half, 0.23, 0, 0.13, 1.68, 0.54, iron);
	g.block(-0.06 * size, 1.91, 0, size * 0.63, 2.72, 4.73, cream, CABIN, 129, 1.02);
	g.block(-0.06 * size, 4.63, 0, size * 0.66, 0.23, 4.95, zinc, 0, 0, 1.04);
	g.block(0.136 * size, 4.86, 0, size * 0.23, 1.88, 4.23, steel, OFFICE, 62, 0.56);
	g.block(0.136 * size, 6.74, 0, size * 0.26, 0.27, 4.56, cream, 0, 0, 0.64);
	g.rod([0, 4.86, 0], [0, 11, 0], 0.129, cream, 0, 0.064);
	g.block(0, 11, 0, 0.27, 0.21, 0.23, 0xff4722, BEACON);
	g.block(0, 9.4, 0, 0.23, 0.22, 2.87, cream);
	for (const side of [-1, 1]) {
		g.block(-0.06 * size, 4.48, side * 2.37, size * 0.5, 0.13, 0.13, amber, ENGINE);
		g.block(-0.31 * size, 4.86, side * 1.13, 2.11, 2.58, 1.22, steel);
		g.block(-0.31 * size, 6.71, side * 1.13, 2.19, 0.39, 1.29, brass);
	}
}

function coast(g) {
	for (let i = 0; i < 8; i++) {
		const x = -26 + i * 34;
		const length = [23, 27, 17, 31, 42, 48, 51, 38][i];
		g.place(x, -76, -264, Math.PI, () => {
			g.block(0, 3.91, length / 2, 8.94, 2.1, length, steel, 0, 0, 0.71);
			g.block(0, 6, length / 2, 9.31, 0.21, length, zinc, 0, 0, 0.75);
			g.block(0, 1.19, length + 5.43, 13.6, 0.87, 11.28, timber, 0, 0, 0.93);
			g.block(0, 1.37, length + 0.79, 8.42, 2.94, 3.16, steel);
			for (let f = 0; f < 11; f++) {
				g.block(0, 2.06 + f * 0.37, length + 6.25 - f * 0.59, 4.77, 0.45, 0.61, zinc);
			}
			for (const side of [-1, 1]) {
				g.block(side * 4.36, 7.21, length / 2, 0.095, 0.11, length, cream);
				for (let z = 1; z < length; z += 2.2) {
					g.block(side * 4.36, 6.21, z, 0.074, 1.07, 0.075, steel);
					g.block(side * 4.62, 5.21, z, 0.12, 0.19, 0.81, amber, ENGINE);
				}
				for (let z = 4; z < length; z += 7.18) {
					g.drum(side * 3.98, -2, z, 0.61, 6.23, iron, 0, 0, 8);
					lamp(g, side * 4.11, 6.21, z, 4.62, 1);
				}
				for (let j = 0; j < 4; j++) {
					const z = length + 1.21 + j * 2.73;
					g.drum(side * 6.53, -1, z, 0.37, 3.55, iron, 0, 0, 8);
					g.drum(side * 6.53, 2.55, z, 0.39, 0.22, cream, 0, 0, 8);
				}
				g.block(side * 6.5, 2.77, length + 9.4, 0.31, 0.3, 0.43, side < 0 ? 0xff3519 : 0x66e4b2, BEACON);
			}
			if (i === 5) {
				// 海上駅の帆屋根。両岸から見えるように、吊り索と膜を別々に張る。
				g.block(0, 6.21, 12.14, 5.32, 3.7, 16.25, 0x396564, OFFICE, 338, 0.77);
				for (const s of [-1, 1]) {
					const mast = [s * 3.46, 22.1, 20];
					g.rod([s * 3.46, 6.21, 20], mast, 0.27, cream, 0, 0.084, 8);
					g.drum(mast[0], mast[1], mast[2], 0.17, 0.23, 0xff452e, BEACON, 0, 8);
					const tip = (k, side) => {
						const t = k / 14;
						return [side * 4.19, 10.38 + (side ? 2.42 + t * 3.81 : 0) + Math.cos(t * Math.PI * 3) * 0.89, 3 + t * 31];
					};
					for (let k = 0; k < 14; k++) {
						const a = tip(k, s), b = tip(k + 1, s), c = tip(k + 1, 0), d = tip(k, 0);
						g.quad(a, b, c, d, cream);
						g.quad(d, c, b, a, cream);
						g.rod(a, b, 0.093, brass);
						g.rod(d, a, 0.053, zinc);
						if (k % 3 === 1 || k === 0) g.rod(a, mast, 0.049, cream);
						if (k % 4 === 0) {
							g.rod([s * 3.53, 6.21, a[2]], a, 0.126, zinc);
							g.rod([s * 3.53, 6.21, a[2]], d, 0.161, steel);
						}
					}
					g.rod(tip(14, s), mast, 0.058, zinc);
					g.rod(tip(14, s), tip(14, 0), 0.11, ice, ENGINE);
				}
			} else if (i > 1 && i !== 4) {
				g.block(0, 6.21, length * 0.42, 6.77, 3.98, length * 0.58, steel, OFFICE, 557 + i, 1.13);
				g.block(0, 10.19, length * 0.42, 7.68, 0.49, length * 0.62, cream, 0, 0, 1.39);
				g.block(0, 9.91, length * 0.42, 7.18, 0.22, length * 0.61, amber, LAMP, 0, 1.32);
				if (i % 2 === 0) vault(g, 0, 10.96, length * 0.71, 6.87, 3.4, length * 0.58, 0x438397, zinc);
			}
			if (i % 2 || i === 6) {
				g.place(11.23, 0, length - 1, -Math.PI / 2, () => ferry(g, i === 5 ? 35 : 23.1));
			}
		});
	}
}

// 大きい面を遠景にも残す。窓や小物を間引く間も棟・床・屋根の輪郭は変わらない。
// 位置変換を終えた四角形を一度だけ振り分け、元の配列を近景用に詰め直す。
function retainStructure(g, skyline) {
	const { positions, tint, detail } = g;
	let n = 0;
	for (let i = 0, p = 0; i < g.quadCount * 16; i += 16, p += 12) {
		const w = detail[i + 4], h = detail[i + 9];
		if (w * h >= 6 || Math.max(w, h) >= 6.5) {
			const face = skyline.reserveQuad();
			for (let j = 0; j < 12; j++) {
				skyline.positions[face * 12 + j] = positions[p + j];
				skyline.tint[face * 12 + j] = tint[p + j];
			}
			for (let j = 0; j < 16; j++) skyline.detail[face * 16 + j] = detail[i + j];
		} else {
			// 先頭から詰めるので書き先は常に読み終えた範囲。面ごとの汎用配列操作を省く。
			if (n * 16 !== i) {
				for (let j = 0; j < 12; j++) {
					positions[n * 12 + j] = positions[p + j];
					tint[n * 12 + j] = tint[p + j];
				}
				for (let j = 0; j < 16; j++) detail[n * 16 + j] = detail[i + j];
			}
			n++;
		}
	}
	g.quadCount = n;
}

export function createDistricts(parent, mat) {
	const root = new THREE.Group();
	root.name = 'HATARIA districts';
	parent.add(root);
	const skyline = new Facades();
	const district = (draw, seed) => {
		const batch = new District(seed);
		draw(batch);
		retainStructure(batch, skyline);
		const mesh = batch.mesh(root, mat);
		// 向かい合う店の両側や上階を同じ外接箱に入れると、死角の棚や庇まで送られる。
		if (draw === market || draw === homes) mesh.userData.visibilityCell = 12;
		return fadingDetail(mesh, { foliage: draw === homes || draw === market });
	};
	const shops = district(market, 4138);
	const apartments = district(homes, 1528);
	const cranes = district(port, 7521);
	const pier = district(coast, 3314);
	skyline.mesh(root, mat).name = 'HATARIA / district structure';
	const observatoryHall = new District(4622);
	observatory(observatoryHall);
	observatoryHall.mesh(root, mat);
	const telescopeFrame = new District(3125);
	telescope(telescopeFrame);
	const dome = telescopeFrame.mesh(root, mat);
	dome.position.set(-130, 19.74, -151);
	return (camera, quality, time) => {
		const { x, y, z } = camera.position;
		// 画質が自動調整されても輪郭や飾りが入れ替わらないよう、距離だけで切り替える。
		const frontage = Math.hypot(Math.max(9 - x, x - 157, 0), Math.max(y - 5, 0), z + 115);
		shops(frontage, 49, 90);
		apartments(Math.hypot(Math.max(-113 - x, x + 14, 0), Math.max(y - 17, 0), z + 115), 52, 99);
		cranes(Math.hypot(x + 219, y - 19, z + 40), 149, 194);
		pier(Math.hypot(Math.max(-34 - x, x - 227, 0), y + 68, z + 289), 96, 180);
		dome.rotation.y = -0.14 + Math.sin(time * 0.071) * 0.59;
	};
}
