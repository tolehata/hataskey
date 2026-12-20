/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { TRACK, towers } from '../../logic/hataria-blocks.js';
import { createRng } from '../../logic/rng.js';
import { BEACON, CABIN, Facades, fadingDetail, HOME, LAMP, LOUNGE, OFFICE } from './facades.js';

const glass = [0x688294, 0x58778a, 0x869196, 0x3c5265, 0x8d857a, 0xb7b2a2, 0x7c7369, 0x4c626b];
const harbour = [0x467872, 0xad684c, 0x4b6172, 0xc5b998, 0x315459, 0x956e4d, 0x687475, 0x967e71];
const artisan = [0x466575, 0x694f47, 0xcaac82, 0x889176, 0x4f6660, 0xaa603c, 0x808a92, 0xb0aa9a];
const trim = [0xa9aaa2, 0x435364, 0xd1c8b4, 0x8b7865, 0x76868b];
const neon = [0xffb66d, 0xffd69e, 0xbbe5eb, 0xf09a62, 0x88c9e1];
const slate = 0x354556, brass = 0x957a59;
const bottom = -81;
const choose = (list, rng) => list[Math.floor(rng() * list.length)];
const signedPower = (x, p) => Math.sign(x) * Math.abs(x) ** p;

// 同じ平面を使って躯体、軒、柱を生成する。座標は敷地の幅・奥行きで正規化。
function footprint(n, power, turn, skew) {
	const c = Math.cos(turn), s = Math.sin(turn);
	const polygon = [];
	let width = 0, depth = 0;
	for (let i = 0; i < n; i++) {
		const a = Math.PI * 2 * (i + 0.5) / n;
		const u = signedPower(Math.sin(a), power), v = signedPower(Math.cos(a), power);
		const x = u * c + v * s, z = v * c - u * s;
		polygon.push([x * (1 + skew * v), z]);
		width = Math.max(width, Math.abs(polygon[i][0]));
		depth = Math.max(depth, Math.abs(z));
	}
	return polygon.map(([x, z]) => [x / width, z / depth]);
}

function roof(g, p, color) {
	for (let i = 1; i < p.length - 1; i += 2) {
		g.quad(p[0], p[i], p[i + 1], p[i + 2], color);
	}
}

function skin(g, low, high, color, kind = 0, seed = 0) {
	for (let i = 0; i < low.length; i++) {
		const j = (i + 1) % low.length;
		g.quad(low[i], low[j], high[j], high[i], color, kind, seed + 23 * i);
	}
}

function mix(a, b, t) {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// 張り出し床。部屋側へ戻る庇と軒裏も作り、見上げ・見下ろし両方から厚みを残す。
function balcony(g, a, b, overhang, h, color, light) {
	const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
	const dx = (a[2] - b[2]) * overhang / len, dz = (b[0] - a[0]) * overhang / len;
	const offset = (p, y) => [p[0] + dx, p[1] + y, p[2] + dz];
	const left = offset(a, 0), right = offset(b, 0);
	const u = offset(a, h), v = offset(b, h);
	g.quad(left, right, v, u, color);
	g.quad(u, v, [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]], color);
	g.quad(a, b, right, left, slate);
	if (light) {
		const p = mix(a, b, 0.14), q = mix(a, b, 0.89);
		g.quad(offset(p, -0.115), offset(q, -0.115), offset(q, 0), offset(p, 0), light, LAMP);
	}
}

function ribs(g, low, high, color, size, stride) {
	for (let i = 0; i < low.length; i += stride) {
		const j = (i + 1) % low.length;
		const along = (p, q) => {
			const length = Math.hypot(p[0] - q[0], p[2] - q[2]);
			const dx = (p[2] - q[2]) * size / length, dz = (q[0] - p[0]) * size / length;
			return [p, [p[0] + dx, p[1], p[2] + dz], [p[0] + dx + dz, p[1], p[2] + dz - dx],
				[p[0] + dz, p[1], p[2] - dx]];
		};
		const a = along(low[i], low[j]), b = along(high[i], high[j]);
		for (let j = 0; j < 3; j++) g.quad(a[j], a[j + 1], b[j + 1], b[j], color);
		g.quad(...b, color);
	}
}

// 縁の長手を X、外側を Z とした局所座標。斜めの壁でも柱脚・梁受け・手すりが
// 同じ小口で揃う。家具の寸法は敷地の大きさによらずメートルで指定する。
function frontage(g, a, b) {
	const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
	const u = (b[0] - a[0]) / length, v = (b[2] - a[2]) / length;
	const point = (x, y, z) => [a[0] + x * u - z * v, a[1] + y, a[2] + x * v + z * u];
	function panel(x, y, z, width, h, tint, kind = 0) {
		g.quad(point(x, y, z), point(x + width, y, z), point(x + width, y + h, z), point(x, y + h, z), tint, kind);
	}
	function frame(x, y, z, w, h, d, tint, kind = 0) {
		const plan = t => [point(x - w / 2, t, z + d / 2), point(x + w / 2, t, z + d / 2),
			point(x + w / 2, t, z - d / 2), point(x - w / 2, t, z - d / 2)];
		const lower = plan(y), upper = plan(y + h);
		skin(g, lower, upper, tint, kind);
		g.quad(...upper, tint);
		g.quad(...lower.reverse(), tint);
	}
	function rail(start, end, y, z, tint) {
		const span = end - start, count = Math.ceil(span / 2.13);
		frame((start + end) / 2, y + 0.997, z, span + 0.087, 0.093, 0.097, tint);
		panel(start, y + 0.31, z, span, 0.061, slate);
		for (let i = 0; i <= count; i++) {
			const x = start + i * span / count;
			frame(x, y, z, 0.074, 1, 0.077, slate);
		}
	}
	function column(x, y, z, height, tint) {
		// 暗い見切りを挟んだ柱脚と二段の柱頭。軒裏に入る斜材を前後に通す。
		frame(x, y, z, 0.263, height, 0.252, tint);
		frame(x, y, z, 0.42, 0.287, 0.38, slate);
		frame(x, y + 0.287, z, 0.343, 0.069, 0.32, brass);
		frame(x, y + height - 0.32, z, 0.37, 0.168, 0.381, brass);
		frame(x, y + height - 0.152, z, 0.62, 0.152, 0.481, slate);
		const lower = y + height - 0.93, upper = y + height - 0.13;
		const side = dx => [point(x + dx, lower, z - 0.071), point(x + dx, upper, z - 0.985),
			point(x + dx, upper, z - 0.785), point(x + dx, lower + 0.19, z - 0.071)];
		const left = side(-0.065), right = side(0.065);
		g.quad(...right, tint);
		g.quad(...left.slice().reverse(), tint);
		g.quad(left[0], right[0], right[1], left[1], slate);
	}
	function planter(x, y, z, scale, seed) {
		const rng = createRng(seed);
		frame(x, y, z, scale * 0.62, scale * 0.485, scale * 0.56, seed % 2 ? 0x985d44 : 0x747976);
		frame(x, y + scale * 0.485, z, scale * 0.69, scale * 0.08, scale * 0.611, brass);
		for (let i = 0; i < 12; i++) {
			const t = i * 2.399 + seed, dx = Math.cos(t), dz = Math.sin(t);
			const l = (0.28 + rng() * 0.44) * scale, h = (0.71 + rng() * 0.57) * scale;
			const base = point(x, y + 0.53 * scale, z);
			const leaf = side => point(x + dx * l * 0.51 + side * dz * 0.13 * scale,
				y + h, z + dz * l * 0.51 - side * dx * 0.13 * scale);
			const tip = point(x + dx * l, y + h - 0.16 * scale, z + dz * l);
			const tint = choose([0x536d4c, 0x648753, 0x8a9a56, 0x3f624b], rng);
			g.quad(base, leaf(-1), tip, leaf(1), tint);
			g.quad(base, leaf(1), tip, leaf(-1), 0x3f624b);
		}
	}
	function seat(x, y, z, tint) {
		frame(x, y, z, 1.34, 0.313, 0.451, 0x714939);
		frame(x, y + 0.313, z, 1.464, 0.164, 0.67, tint);
		frame(x, y + 0.441, z - 0.27, 1.451, 0.37, 0.162, tint);
	}
	return { length, frame, panel, rail, column, planter, seat };
}

// 段丘の一番上は引き戸を開けたラウンジ。奥壁の棚、戸袋、天井の採光窓を
// 前後に離し、高架を通過するときに手すり越しに室内が見え隠れするようにする。
function rooftopRoom(g, plot, seed) {
	const { x, z, top, w, d } = plot;
	const width = w * 0.295, cx = x - w * 0.031, front = z - d * 0.004;
	const { frame, panel, rail, column, seat, planter } = frontage(g,
		[cx + width / 2, top, front], [cx - width / 2, top, front]);
	const half = width / 2, timber = seed % 2 ? 0x845440 : 0x966e52;
	const edge = 0xc7b8a3;
	frame(half, 0, -1.47, width + 0.21, 0.087, 3.36, 0x745742);
	frame(half, 0.087, -2.93, width, 2.78, 0.22, timber);
	panel(0.18, 0.31, -2.807, width - 0.36, 2.23, 0xe7aa69, LOUNGE);
	frame(width - 0.12, 0, -1.503, 0.234, 2.87, 2.88, timber);
	for (const x of [0.15, width - 0.17]) column(x, 0.085, -0.097, 2.635, edge);
	frame(half, 2.72, -0.097, width + 0.38, 0.223, 0.361, timber);
	frame(half, 2.887, -1.352, width + 0.62, 0.21, 3.77, 0x38515c);
	panel(0.11, 2.76, 0.089, width - 0.22, 0.06, 0xffcb8b, LAMP);
	// 遮光ルーバーを片側に寄せ、上からもガラスと銅板の境が見える。
	frame(half, 3.097, -1.413, width * 0.74, 0.086, 2.342, 0x739fa4);
	for (let i = 0; i < 6; i++) frame(width * (0.12 + 0.086 * i), 3.183, -1.411, 0.094, 0.129, 2.432, brass);
	for (const h of [0.66, 1.256, 1.81]) {
		frame(width * 0.29, h, -2.628, width * 0.48, 0.065, 0.328, timber);
		for (let k = 0; k < 6; k++) {
			const r = Math.sin(k * 3.427 + h * 54 + seed);
			if (r > 0.79) continue;
			panel(width * (0.084 + k * 0.067), h + 0.062, -2.547, 0.183, 0.306 + 0.101 * r, r > 0 ? 0xaf7655 : slate);
		}
	}
	seat(width * 0.341, 0.087, -1.725, seed % 2 ? 0xb2c6ac : 0xd9a983);
	frame(half, 0.087, -0.824, 0.107, 0.412, 0.118, brass);
	frame(half, 0.499, -0.824, 1.021, 0.069, 0.592, 0xceb28b);
	frame(half + 0.184, 0.568, -0.835, 0.145, 0.217, 0.13, 0xffc57b, LAMP);
	frame(half, 2.232, -1.184, 0.035, 0.67, 0.035, slate);
	frame(half, 2.069, -1.184, 0.478, 0.223, 0.45, 0xffce87, LAMP);
	planter(width - 0.64, 0.087, -0.693, 1.218, seed);
	rail(-0.33, width + 0.14, 0, 0.913, brass);
}

// 屋上の採光塔、熱交換器、集熱ルーバー。尖塔の輪郭は遠くからも見える層へ。
function equipment(g, detail, x, y, z, w, d, edge, rng, seed) {
	const height = 1.7 + rng() * 4.9;
	const cx = x - w * 0.08;
	if (rng() < 0.33) {
		g.drum(cx, y - 0.2, z, Math.min(w, d) * 0.26, height + 0.2, edge, CABIN, seed, 8);
	} else {
		g.block(cx, y - 0.2, z, w * 0.4, height + 0.2, d * 0.42, slate, OFFICE, seed);
	}
	if (rng() < 0.42) {
		const mast = 3.5 + 12 * rng();
		g.block(cx, y + height, z, 0.32, mast, 0.32, edge);
		g.block(cx, y + height + mast, z, 0.52, 0.51, 0.52, 0xff4d24, BEACON);
		if (detail) detail.block(cx, y + height, z, 0.81, mast * 0.38, 0.81, slate);
	}
	if (!detail) return;
	if (rng() > 0.42) {
		for (let i = -1; i <= 1; i++) {
			const cz = z + i * d * 0.154;
			detail.block(x + w * 0.245, y, cz, w * 0.172, 1.44, d * 0.124, edge);
			detail.drum(x + w * 0.245, y + 1.44, cz, Math.min(w, d) * 0.049, 0.25, slate, 0, 0, 6);
		}
	} else {
		for (let i = 0; i < 6; i++) {
			const dx = cx + (i - 3) * w * 0.059, span = d * 0.173;
			detail.quad([dx, y + height + 0.06, z + span], [dx + w * 0.049, y + height + 0.44, z + span],
				[dx + w * 0.049, y + height + 0.44, z - span], [dx, y + height + 0.06, z - span], 0x526a7e);
		}
	}
}

// 遠くの島では地中の底面や隠れる階境を作らず、傾き、絞り、棟の稜線を一枚の外壁で表す。
function distantTower(g, { x, z, top, w, d }, rng) {
	const seed = Math.floor(rng() * 4351);
	const n = seed % 3 === 0 ? 6 : 4;
	const plan = footprint(n, 0.46 + rng() * 0.55, (rng() - 0.5) * 1.26, rng() * 0.13);
	const a = plan.map(([u, v]) => [x + u * w * 0.5, bottom, z + v * d * 0.5]);
	const taper = 0.52 + rng() * 0.47, lean = (rng() - 0.5) * (1 - taper);
	const pitch = seed % 5 === 1 ? 0 : (rng() - 0.5) * Math.min(w, (top - bottom) * 0.48);
	const b = plan.map(([u, v]) => [x + (u * taper + lean) * w * 0.5, top + pitch * u, z + v * d * (0.31 + taper * 0.18)]);
	skin(g, a, b, choose(glass, rng), seed % 2 ? OFFICE : HOME, seed);
	roof(g, b, choose(trim, rng));
}

// 高架から見渡す展望温室。ガラスを曲げ、頂部の細い天窓へ集める。
// 殻とそれを支えるリブは同じメッシュに収め、梁だけが残る距離の境界を作らない。
function conservatory(g, close, plot, seed) {
	const { x, z, top, w, d } = plot;
	const plan = footprint(20, 0.79, -0.31, 0.1);
	const ring = (h, r, offset = 0) => plan.map(([u, v]) => [x + w * (u * r + offset) / 2, top + h, z + d * v * r / 2]);
	const floor = ring(bottom - top, 0.91), neck = ring(-14, 0.59, 0.19);
	const sill = ring(-9, 1.06), window = ring(-8.48, 1.07), parapet = ring(-4.83, 1.06);
	const rim = ring(-4.43, 1.11);
	skin(g, floor, neck, 0x547381, OFFICE, seed);
	skin(g, neck, sill, 0x78594a);
	skin(g, sill, window, brass);
	skin(g, window, parapet, 0x345362, HOME, seed + 123);
	skin(g, parapet, rim, 0xe5d5ab);
	ribs(g, floor, neck, 0xc4b49b, 0.41, 2);
	ribs(g, window, parapet, brass, 0.17, 1);
	skin(g, ring(-9.13, 1.055), sill, 0xffb669, LAMP);
	if (close) {
		// 外周の観察デッキ。床と桁は同じ曲線から取り、直線のバルコニーの
		// 継ぎ目で隙間が見えないようにする。柱の並びは温室のリブに合わせる。
		const lower = ring(-8.87, 1.244), deck = ring(-8.48, 1.244);
		const eaves = ring(-4.952, 1.241), cornice = ring(-4.743, 1.241);
		skin(close, lower, deck, 0xb4a18a);
		skin(close, deck, window, 0x94765a);
		skin(close, sill, lower, 0x4a4a4b);
		skin(close, eaves, cornice, brass);
		skin(close, cornice, rim, 0x5c7478);
		skin(close, parapet, eaves, 0x6e523b);
		for (let i = 0; i < deck.length; i++) {
			const a = deck[i], b = deck[(i + 1) % deck.length];
			const { length, column, rail, planter, seat, panel } = frontage(close, a, b);
			rail(0, length, 0, -0.09, brass);
			if (i % 2 === 1) column(0, 0, -0.28, 3.56, 0xc8b99b);
			if (i % 3 !== 0) panel(0.119, 3.55, 0.018, length - 0.24, 0.066, 0xffd696, LAMP);
			if (length > 2 && i % 3 === 0) planter(length * 0.51, 0, -0.914, 1.25, seed + i);
			else if (length > 2.51 && i % 2 === 0) seat(length / 2, 0, -0.897, 0xc09166);
		}
	}
	let previous = rim;
	for (let i = 1; i <= 5; i++) {
		const a = 1.34 * i / 5;
		const crown = ring(-4.43 + Math.sin(a) * 8.68, Math.cos(a) * 1.11, 0.39 * (1 - Math.cos(a)));
		for (let k = 0; k < crown.length; k++) {
			const j = (k + 1) % crown.length;
			const pane = close && i <= 3 && k % 5 !== 0;
			g.quad(previous[k], previous[j], crown[j], crown[k], k % 5 === 0 ? 0x536979 : 0x79a9ad, pane ? CABIN : 0, seed + k);
			if (close && k % 2 === 0) {
				const [u, y, v] = crown[k];
				close.block(u, y - 0.044, v, 0.264, 0.238, 0.264, brass);
			}
		}
		ribs(g, previous, crown, 0xc5ad83, 0.12, 2);
		const seam = crown.map(([u, y, v]) => [u, y + 0.075, v]);
		skin(g, crown, seam, 0xffdba6, i === 2 || i === 5 ? LAMP : 0);
		previous = crown;
	}
	roof(g, previous, 0xffdcad);
}

// 運河側の段丘住宅。海風を避け、片側に残したコアから水平に庭を広げていく。
function terraces(g, detail, close, plot, seed) {
	const { x, z, top, w, d } = plot;
	const levels = 5;
	const color = seed % 2 ? 0xc18460 : 0x6e9785;
	const rng = createRng(seed);
	const plan = footprint(10, 0.34, 0.04, 0);
	const ring = (y, s, dx, dz) => plan.map(([u, v]) => [x + dx + w * s * u, y, z + dz + d * s * v]);
	const rise = Math.min(7.3, (top - bottom) / 8);
	let base = bottom;
	for (let i = 0; i < levels; i++) {
		const y = top - rise * (levels - 1 - i), s = 0.486 - i * 0.053;
		const dx = -i * 0.032 * w, dz = i * 0.039 * d;
		const cap = ring(y, s + 0.045, dx, dz);
		const foot = ring(base, s, dx, dz), ceiling = ring(y - 0.43, s, dx, dz);
		skin(g, foot, ceiling, i % 2 ? color : 0x718c8e, HOME, seed + i * 21);
		ribs(g, foot, ceiling, 0xc1ab85, 0.33, 2);
		const lip = ring(y - 0.43, s + 0.045, dx, dz);
		skin(g, lip, cap, 0xe5ccb0);
		roof(g, cap, 0x98795c);
		roof(g, lip.slice().reverse(), slate);
		base = y;
		const reach = s * w * 0.77;
		const front = z + dz - (s - 0.013) * d;
		if (close) {
			const a = [x + dx + reach, y, front], b = [x + dx - reach, y, front];
			const { rail, seat, planter, frame, column } = frontage(close, a, b);
			rail(-0.02, reach * 2 + 0.02, 0, 0.431, brass);
			if (i === levels - 1) rooftopRoom(close, plot, seed);
			else {
				// 上階の床が一部だけ張り出すので、前縁の内側に柱を納める。
				const shift = 0.032 * w, cover = -(0.053 + 0.039 - 0.045 - 0.013) * d;
				const start = reach * 0.43 + shift, end = reach * 1.57 + shift;
				for (const x of [start, end]) column(x, 0, cover - 0.25, rise - 0.57, 0x918675);
				frame(reach + shift, rise - 0.67, cover - 0.214, reach * 1.31, 0.254, 0.39, 0x6a5141);
				seat(reach + shift - 0.316, 0, cover - 0.203, i % 2 ? 0xb1785a : 0x8d9c86);
				planter(end - 0.582, 0, cover - 0.21, i % 2 ? 0.824 : 1.076, seed + i);
			}
		}
		g.block(x + dx, y - 0.09, front, reach * 2.13, 0.52, 0.72, 0x7e593c);
		g.block(x + dx, y + 0.43, front - 0.39, reach * 2.1, 0.082, 0.073, 0xffcb8b, LAMP);
		for (let j = -2; j <= 2; j++) {
			const plant = x + dx + j * reach * 0.38;
			const size = 0.62 + 0.69 * rng();
			const leaf = choose([0x345540, 0x4e784a, 0x69844c, 0x608772], rng);
			const hedge = (h, r) => plan.map(([u, v]) => [plant + u * r * size, y + h * size, front + v * r * 0.57]);
			const tips = hedge(1.17, 0.28);
			skin(detail, hedge(0.19, 0.77), tips, leaf);
			roof(detail, tips, leaf);
		}
	}
	const cx = x - w * 0.32, cz = z + d * 0.22;
	g.block(cx, bottom, cz, w * 0.21, top + 3.56 - bottom, d * 0.34, color, OFFICE, seed + 151, 0.54);
	g.block(cx, top + 3.56, cz, w * 0.24, 0.27, d * 0.36, brass);
}

function tower(g, detail, close, plot, rng) {
	const { x, z, top, w, d } = plot;
	const seed = Math.floor(rng() * 4381);
	const palette = z < -247 || x < -190 ? harbour : z > -75 ? artisan : glass;
	// 単調な塔列にならないよう、高架沿いと港の対岸には低く横へ広がるランドマークを置く。
	const i = Math.round(x / 32), j = Math.round(z / 32);
	if ((i === 3 && j === 0) || (i === -9 && j === -2) || (i === 9 && j === -8)) return conservatory(g, close, plot, seed);
	if ((i === 2 && j === 0) || (i === -1 && j === 0) || (i === 4 && j === 1)) return terraces(g, g, close, plot, seed);
	if (seed % 10 === 2 && detail && w > 16) return terraces(g, detail, close, plot, seed);
	const edge = choose(trim, rng), light = choose(neon, rng), color = choose(palette, rng);
	const family = Math.floor(rng() * 6);
	const home = family === 1 || family === 2 || (top < 12 && family !== 0);
	const kind = home ? HOME : OFFICE;
	const height = top - bottom;
	const round = family === 0 || family === 2 || family === 5;
	const split = family === 4;
	const cantilever = (family === 2 || family === 5) && seed % 3 !== 1 && height > 52;
	const n = cantilever ? 10 : round ? (detail ? 14 : 10) : split ? 6 : 8;
	const plan = footprint(n, round ? 0.76 + 0.3 * rng() : 0.25 + 0.28 * rng(),
		(rng() - 0.5) * 0.82, round ? rng() * 0.18 : 0);
	const sign = rng() < 0.5 ? -1 : 1;
	const ring = (y, width, depth, dx = 0, pitch = 0) => plan.map(([u, v]) =>
		[x + w * (dx + width * u * 0.5), y + pitch * u, z + d * depth * v * 0.5]);

	// 正面の通りでは庇を縁まで伸ばし、両側に柱を残した車寄せを作る。
	if ((z > 5 || Math.abs(x) > 182) && Math.abs(z + 115) > 32 && (z > -238 || z < -419)) {
		const h = -59.3 + 4.97 * Math.sin(seed);
		const open = detail && (family === 1 || family === 5);
		const lobby = ring(-70.02, open ? 1.01 : 1.17, open ? 1.02 : 1.17);
		const ledge = ring(h, 1.12, 1.12);
		skin(g, lobby, ledge, open ? slate : edge, open ? OFFICE : CABIN, seed);
		const brow = ring(h + 0.43, 1.18, 1.18);
		skin(g, ledge, brow, slate);
		roof(g, brow, edge);
		if (seed % 3 !== 1) skin(g, brow, ring(h + 0.62, 1.181, 1.181), light, LAMP);
		if (open) {
			const post = ring(-70.02, 1.17, 1.17);
			for (let i = 0; i < n; i += 2) {
				const [u, y, v] = post[i];
				detail.block(u, y, v, 0.55, h - y + 0.46, 0.55, family === 5 ? brass : edge);
				detail.block(u, h - 1.21, v, 0.68, 0.18, 0.68, light, LAMP);
			}
		}
	}

	// 棟ごとに断面を変え、床が外側へ張り出す中間階やくびれた機械階を挟む。
	function volume(a, b, y, h, tint, glazing, structure, balconies) {
		skin(g, a, b, tint, glazing, seed + Math.round(y + 82));
		if (seed % 5 === 1 || seed % 5 === 3) {
			const line=b.map(([u,v,q])=>[x+(u-x)*1.011,v-0.56,z+(q-z)*1.011]);
			const rim=line.map(([u,v,q])=>[u,v+0.277,q]);
			skin(g,line,rim,light,seed%4===1?LAMP:LOUNGE);
		}
		roof(g, b, edge);
		if (!detail) return;
		if (structure) ribs(detail, a, b, edge, home ? 0.33 : 0.54, round ? 3 : 2);
		const step = balconies ? 5.46 : 17.12;
		const side = Math.floor(rng() * n);
		const count = balconies ? Math.ceil(n * 0.42) : n;
		for (let k = 0.53; k < h - 0.25; k += step) {
			const t = 1 - k / h;
			const start = side + (family === 2 ? Math.floor(k / step) : 0);
			for (let i = start; i < start + count; i++) {
				const u = i % n, v = (i + 1) % n;
				const p = mix(a[u], b[u], t), q = mix(a[v], b[v], t);
				balcony(detail, p, q,
					balconies ? 1.04 : 0.49, balconies ? 0.29 : 0.42, balconies ? edge : slate, rng() < 0.22 ? light : null);
				if (!close || p[1] < top - 17 || q[0] > p[0] || Math.hypot(q[0] - p[0], q[2] - p[2]) < 2.61) continue;
				const { length, rail, frame, planter } = frontage(close, p, q);
				if (balconies) {
					rail(0, length, 0.29, 0.951, edge);
					if ((i + seed) % 3 === 0) planter(length * 0.31, 0.29, 0.491, 0.86, seed + u);
				} else {
					frame(length / 2, -0.216, 0.317, length, 0.221, 0.183, brass);
					for (const x of [0.271, length - 0.271]) frame(x, -0.743, 0.27, 0.212, 0.571, 0.264, edge);
				}
			}
		}
	}

	if (split) {
		// 双塔は低層で連結し、空の透ける設備ブリッジを上部に渡す。
		const lower = top - height * 0.23;
		for (const s of [-1, 1]) {
			const y = s === sign ? top : lower;
			const a = ring(bottom, 0.48, 0.92, s * 0.238);
			const b = ring(y, 0.37, s === sign ? 0.73 : 0.55, s * 0.285);
			volume(a, b, bottom, y - bottom, s === sign ? color : edge, kind, true, false);
		}
		const h = 0.19 * height;
		g.block(x, bottom, z, w * 0.71, h, d * 0.82, slate, CABIN, seed);
		g.block(x, lower - 7.5, z, w * 0.58, 4.8, d * 0.24, edge, CABIN, seed + 11);
		if (detail) detail.block(x, lower - 7.72, z, w * 0.52, 0.22, d * 0.25, light, LOUNGE);
		equipment(g, detail, x + sign * 0.285 * w, top, z, w * 0.34, d * 0.66, edge, rng, seed);
		return;
	}
	if (family === 0 || family === 3) {
		// 海風を受ける帆の形。塔の背にだけ縦のフィンが伸び、斜めのクラウンが空を切る。
		const a = ring(bottom, 1, 1);
		const pitch = sign * Math.min(w * 0.65, height * 0.17);
		const width = 0.48 + rng() * 0.27;
		const b = ring(top - Math.abs(pitch) * 0.5, width, 0.65, 0.14 * sign, pitch);
		// ガラス面の窓列は水平に揃え、上部の採光屋根だけ勾配をつける。
		const y = top - Math.abs(pitch) * 1.5 - 1.42;
		const shoulder = a.map((p, i) => mix(p, b[i], (y - bottom) / (b[i][1] - bottom)));
		volume(a, shoulder, bottom, y - bottom, color, OFFICE, true, false);
		skin(g, shoulder, b, family === 0 ? slate : edge, CABIN, seed + 181);
		if (detail) {
			ribs(detail, shoulder, b, edge, 0.54, round ? 3 : 2);
			const line = shoulder.map(([u, v, q]) => [x + (u - x) * 1.007, v + 0.34, z + (q - z) * 1.007]);
			skin(detail, shoulder, line, light, LOUNGE);
			// 傾斜屋根の内部に納まる縦長のガラスとルーバー。棟に近い側ほど広く採光する。
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				if (Math.min(b[i][1], b[j][1]) < y + 5) continue;
				const pane = (u, t) => {
					const p = mix(mix(shoulder[i], shoulder[j], u), mix(b[i], b[j], u), t);
					return [x + (p[0] - x) * 1.012, p[1], z + (p[2] - z) * 1.012];
				};
				detail.quad(pane(0.13, 0.16), pane(0.9, 0.16), pane(0.9, 0.84), pane(0.13, 0.84),
					0x496879, CABIN, seed + i);
				for (let k = 1; k <= 3; k++) {
					const u = k * 0.2 + 0.1;
					const low = pane(u, 0.11), high = pane(u, 0.89);
					detail.quad(low, [x + (low[0] - x) * 1.044, low[1], z + (low[2] - z) * 1.044],
						[x + (high[0] - x) * 1.044, high[1], z + (high[2] - z) * 1.044], high, edge);
				}
			}
		}
		const rim = b.map(([u, y, v]) => [u, y + 1.7, v]);
		skin(g, b, rim, edge);
		// 採光ガラスを屋上の法線に沿わせる。縁を一段立ち上げ、パネルの端に光を入れる。
		roof(g, rim, 0x99b8c8);
		const flange = rim.map(([u,y,v])=>[x+0.91*(u-x),y+0.31,z+0.91*(v-z)]);
		skin(g,rim,flange,light, seed%3===2 ? LAMP : LOUNGE);
		const head=rim.reduce((a,b)=>a[1]>b[1]?a:b);
		g.block(head[0],head[1],head[2],0.29,0.56,0.29,0xff5733,BEACON);
		if (detail) {
			const seam = rim.map(([u, y, v]) => [u, y + 0.16, v]);
			skin(detail, rim, seam, light, LAMP);
		}
		return;
	}

	// 段々の住宅に交じる片持ちの研究棟。空を背にした各階の扁平な楕円の間を、暗いコアで接続。
	const tiers = cantilever ? 4 : (family === 1 ? 4 : family === 5 ? 3 : 2);
	for (let i = 0; i < tiers; i++) {
		const t = i / (tiers - 1);
		const y = i === 0 ? bottom : top - height * 0.5 * (1 - (i - 1) / (tiers - 1));
		const end = top - height * 0.5 * (1 - t);
		if (cantilever) {
			const offset = (i % 2 ? 1 : -1) * 0.126 * sign;
			const neck = i ? y + 2.51 : y;
			if (i) skin(g, ring(y, 0.43, 0.49), ring(neck, 0.43, 0.49), slate, CABIN, seed + i * 79);
			const base = ring(neck, 0.65, 0.82, offset);
			const slab = ring(end - 0.56, 0.77, i % 2 ? 0.99 : 0.84, offset);
			const crown = ring(end, 0.77, i % 2 ? 0.99 : 0.84, offset);
			skin(g, base, slab, i % 2 ? color : edge, OFFICE, seed + 137 * i);
			skin(g, slab, crown, i % 2 ? brass : slate);
			roof(g, crown, edge);
			if (i) roof(g, base.slice().reverse(), slate);
			if (detail) {
				ribs(detail, base, slab, edge, 0.37, 3);
				const lip = ring(neck - 0.21, 0.65, 0.82, offset);
				skin(detail, lip, base, light, LAMP);
			}
			if (i === tiers - 1) equipment(g, detail, x + w * offset, end, z, w * 0.72, d * 0.74, edge, rng, seed);
			continue;
		}
		const width = family === 1 ? 1 - 0.54 * t : family === 5 ? 0.9 - t * 0.24 : 1 - 0.13 * t;
		const depth = 1 - 0.25 * t, dx = family === 1 ? 0.228 * t * sign : 0;
		const outset = family === 5 ? 0.81 : 1;
		const a = ring(y, width * outset, depth * outset, dx);
		const cap = ring(end, width, depth, dx);
		volume(a, cap, y, end - y, i === 1 && family === 5 ? edge : color, kind, family === 5, home);
		if (family === 5) {
			const sill = ring(end - 1.84, width * 1.02, depth * 1.02, dx);
			skin(g, sill, cap, slate);
		}
		if (i === tiers - 1) {
			equipment(g, detail, x + w * dx, end, z, w * width, d * depth, edge, rng, seed);
		}
	}
}

// 近隣の二棟を結ぶ通路。柱のない部分を交差材で支え、足元だけに光を置く。
function gallery(g, detail, a, b, rng) {
	const y = Math.min(a.top, b.top) - 11 - 17 * rng();
	const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
	const p = (t, h, off) => [a.x + dx * t - dz * off / length, y + h, a.z + dz * t + dx * off / length];
	const w = 1.53 + 0.8 * rng();
	const seed = Math.floor(930 * rng());
	const light = choose(neon, rng);
	g.quad(p(0, 3.2, w), p(1, 3.2, w), p(1, 3.2, -w), p(0, 3.2, -w), 0x97a7a2);
	g.quad(p(0, 0, -w), p(1, 0, -w), p(1, 0, w), p(0, 0, w), slate);
	for (const s of [-1, 1]) {
		const u = s === 1 ? 0 : 1, v = 1 - u, z = w * s;
		g.quad(p(u, 0, z), p(v, 0, z), p(v, 0.58, z), p(u, 0.58, z), slate);
		g.quad(p(u, 0.58, z), p(v, 0.58, z), p(v, 3.2, z), p(u, 3.2, z), 0x879090, CABIN, seed);
		g.quad(p(u, 0.39, z + s * 0.06), p(v, 0.39, z + s * 0.06),
			p(v, 0.54, z + s * 0.06), p(u, 0.54, z + s * 0.06), light, LAMP);
		if (!detail) continue;
		const strut = (t, h) => p(u + s * t, h, z + s * 0.08);
		for (let i = 0; i < 10; i++) {
			const lo = i % 2 ? 3.2 : 0.53, hi = 3.73 - lo;
			const t = i * 0.1;
			const q = [strut(t, lo), strut(t + 0.006, lo), strut(t + 0.106, hi), strut(t + 0.1, hi)];
			detail.quad(...(hi > lo ? q : q.reverse()), brass);
		}
	}
}

// 街区から離れるほど等間隔の地割りをほどき、湾曲する水路を挟んだ島々にする。
// 既存の通り、駅前、運河、宇宙港の周りは元の敷地を保つ。
function outskirts(plot) {
	const {x, z, top} = plot;
	const r = Math.hypot(x, z);
	const t = Math.max(0, Math.min(1, (r - 514) / 310));
	if (t === 0) return plot;
	const bend = Math.sin(z * 0.0045 + x * 0.007) * 40.56 + 14.82 * Math.cos(z * 0.012);
	const inlet = Math.sin(x * 0.012 - z * 0.003) * Math.cos(z * 0.009) + 0.34 * Math.sin(x * 0.017 + z * 0.016);
	const coast = 1398 + 85 * Math.sin(x * 0.009) - 60 * Math.cos(z * 0.021);
	if (r > coast || (inlet > 0.78 && t > 0.44)) return null;
	const shrink = 1 - 0.19 * t;
	const height = top - t * (Math.min(1, r / coast) * 32 + 29 * inlet);
	return {
		x: x + bend * t, z: z + (Math.cos(x * 0.005 + z * 0.007) * 29.16 + 9.72 * inlet) * t,
		w: plot.w * shrink, d: plot.d * shrink, top: Math.max(-45, height),
	};
}

export function outerSkyline(parent, mat) {
	const rng = createRng(174783);
	const plots = new Map();
	const batches = new Map();
	const verandas = new Facades();
	// 遠景は四分割。細部だけは別の小さな街区にまとめて、カメラの近くで表示する。
	function batch(level, x, z) {
		const size = [1700, 544, 112][level];
		// 庭園を横切る列を前側へ寄せ、後方の街区を座席の描画から外せるようにする。
		const offset = level === 0 ? 36 : 16;
		const i = Math.floor(x / size), j = Math.floor((z - offset) / size);
		const key = level + '/' + i + '/' + j;
		if (!batches.has(key)) batches.set(key, {g: new Facades(), level, x: i * size, z: j * size + offset, size});
		return batches.get(key).g;
	}
	for (const source of towers()) {
		const site = outskirts(source);
		if (!site) continue;
		const { x, z, w, d } = site;
		if (z < 0 && z > -600 && Math.abs(x) < 21 - z * 0.74) continue;
		// 複線高架は通常の軌道より48.5m奥を走る。
		if (Math.abs(x) < 355 && Math.abs(z - TRACK.z + 48.5 - x * TRACK.depth) < (d + w * TRACK.depth) / 2 + 5) continue;
		const r = Math.hypot(x, z);
		const far = r > 508;
		const g = batch(far ? 0 : 1, x, z);
		const detail = r < 248 || (r < 352 && z < 34) ? batch(2, x, z) : null;
		const local = createRng(Math.round(x * 3371 + z * 17337));
		if (far || (r > 367 && (x < 182 || z > -188 || r > 451))) {
			distantTower(g, site, local);
			continue;
		}
		// 高架の内側と庭園へ折り返す側に見える上層階だけを作り込む。
		const close = x > -110 && x < 156 && z > -70 && z < 72 && site.top > -16;
		tower(g, detail, close ? verandas : null, site, local);
		// 同じ通りの連続する区画だけを結ぶ。未使用区画をまたぐ橋は架けない。
		const i = Math.round(x / 32), j = Math.round(z / 32);
		const previous = plots.get((i - 1) * 100 + j);
		if (previous && i !== 0 && i !== 1 && rng() < 0.29) gallery(g, detail, previous, site, rng);
		plots.set(i * 100 + j, site);
	}

	const fittings = verandas.mesh(parent, mat);
	const verandasAt = fadingDetail(fittings);
	fittings.name = 'HATARIA / rooftop verandas';
	const tiles = [];
	for (const {g, level, x, z, size} of batches.values()) {
		const mesh = g.mesh(parent, mat);
		mesh.name = ['Outer islands', 'Skyline', 'Balconies'][level];
		if (level === 2) tiles.push({show: fadingDetail(mesh), x, z, size});
	}

	return function update(camera) {
		const { x, y, z } = camera.position;
		// 通り単位で手すりや窓台だけを間引く。稜線と橋は常に残す。
		const dx = Math.max(-103 - x, x - 139, 0);
		const dz = Math.max(-61 - z, z - 69, 0);
		const dy = Math.max(-18 - y, y - 32, 0);
		verandasAt(Math.hypot(dx, dy, dz), 61, 91);
		const altitude = Math.max(y - 83, 0);
		for (const tile of tiles) {
			const rx = Math.max(tile.x - x, x - tile.x - tile.size, 0);
			const rz = Math.max(tile.z - z, z - tile.z - tile.size, 0);
			tile.show(Math.hypot(rx, rz, altitude), 86, 139);
		}
	};
}
