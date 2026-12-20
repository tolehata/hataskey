/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { abs, clamp, dot, float, materialOpacity, mix, normalView, positionViewDirection, vec3 } from 'three/tsl';
import { between, createRng } from '../../logic/rng.js';
import { cityVisibility } from '../city-visibility.js';
import { createAtrium, gardenSuite } from './atrium.js';
import { outerSkyline } from './skyline.js';
import { createDistricts } from './districts.js';
import { BEACON, Facades, fadingDetail, HOME, LAMP, LOUNGE, OFFICE } from './facades.js';

const concrete = 0x788998;
const steel = 0x37475a;
const honey = 0xffb66f;
const tile = [0x7290a7, 0x486679, 0x718291, 0x415368, 0x8798aa, 0xac9f91, 0x445d71, 0xa5a4a1];

// 上部を少し絞った隅丸の棟。角は弧に沿った実際の面として環境光を受ける。
function curved(geo, x, y, z, w, h, d, tint, kind, seed, r, inset = 0) {
	const ring = (height, cut) => {
		const a = w / 2 - cut, b = d / 2 - cut;
		const radius = Math.min(a, b, r);
		const result = [];
		for (let i = 0; i < 4; i++) {
			const cx = x + (i < 2 ? 1 : -1) * (a - radius);
			const cz = z + (i === 0 || i === 3 ? 1 : -1) * (b - radius);
			for (let k = 0; k <= 3; k++) {
				const angle = Math.PI / 2 * (i + k / 3);
				result.push([cx + Math.sin(angle) * radius, height, cz + Math.cos(angle) * radius]);
			}
		}
		return result;
	};
	const bottom = ring(y, 0), top = ring(y + h, inset);
	for (let i = 0; i < bottom.length; i++) {
		const j = (i + 1) % bottom.length;
		geo.quad(bottom[i], bottom[j], top[j], top[i], tint, kind, seed + i * 27);
	}
	for (let i = 1; i < bottom.length - 1; i += 2) {
		geo.quad(top[0], top[i], top[i + 1], top[i + 2], tint);
		geo.quad(bottom[0], bottom[i + 2], bottom[i + 1], bottom[i], tint);
	}
}

// 水際は街路と平行な塔列を崩す。下層階の間口が広い段丘住宅と採光用の吹き抜けを持つ双棟。
function waterfront(city, x, z, width, top, step, id, light) {
	const left = id % 2 ? -1 : 1, base = -74;
	const clay = [0xac5e3f, 0xd9ba8b, 0x4c756b, 0x537c91][id % 4];
	const stone = 0xc7ba9f;
	if (id % 3 === 0) {
		const plinth = -49 + id % 9;
		city.block(x, base, z, width, plinth - base, 15, clay, OFFICE, id, 1.12);
		for (const side of [-1, 1]) {
			const y = side === left ? top : step;
			const u = x + width * 0.29 * side;
			city.block(u, plinth, z, width * 0.415, y - plinth, 12, side === left ? stone : clay, HOME, id + side, 1.74);
			city.block(u, y, z, width * 0.44, 0.76, 12.47, steel, 0, 0, 1.36);
			city.block(u, plinth, z + 6.18, 0.37, y - plinth, 0.68, 0x986637);
		}
		for (const y of [plinth + 10, step - 5.4, top - 4.3]) {
			// 頂部は対岸から見える片持ちの展望室でペントハウスを支える。
			const u = y > step ? x + left * width * 0.052 : x;
			city.block(u, y, z, width * 0.78, 4.3, 10.71, steel, OFFICE, id + 111, 0.82);
			city.block(u, y, z + 5.39, width * 0.63, 0.15, 0.067, light, LAMP);
		}
	} else {
		const count = 3 + id % 3;
		let y = base;
		for (let k = 0; k < count; k++) {
			const t = k / (count - 1);
			const h = k + 1 === count ? top : step - (count - 2 - k) * 12.74;
			const w = width * (1 - 0.31 * t), d = 16 - t * 5.6;
			const u = x + left * t * width * 0.122, v = z - t * 2.4;
			city.block(u, y, v, w, h - y, d, k % 2 ? clay : stone, HOME, id + k, 1.12 + 1.89 * t);
			city.block(u, h - 0.35, v, w + 0.48, 0.51, d + 1.17, steel, 0, 0, 1.28);
			city.block(u, h - 0.57, v + d / 2 + 0.39, w * 0.81, 0.19, 0.09, light, LAMP);
			const zFront = v + d / 2;
			for (const side of [-1, 1]) {
				const p = u + side * w * 0.23;
				city.block(p, y, zFront, 0.53, h - y, 0.86, side === left ? clay : stone);
			}
			y = h;
		}
	}
}

// 大通りの両脇。柱から分岐する銅のトラスと、青磁の縦ルーバーを挟む張り出し窓。
function exchange(g) {
	const copper = 0xb86a43, jade = 0x588c85;
	for (const side of [-1, 1]) {
		const west = side < 0;
		const u = west ? -5.61 : 2.29, z = west ? -193 : -195;
		const edge = west ? copper : jade;
		const height = west ? 39 : 26;
		for (let i = -2; i <= 2; i++) {
			const v = z + i * 2.76;
			g.block(u, -25, v, 0.83, height + 25, 0.22, edge);
			if (west) {
				for (let y = -25; y < height - 8; y += 10.49) {
					const a = [u + 0.39, y, v], b = [u + 0.39, y + 0.6, v];
					const dir = i % 2 ? 1 : -1;
					const c = [u + 0.39, y + 5.85, v + dir * 2.76];
					const d = [u + 0.39, y + 5.25, v + dir * 2.76];
					g.quad(...(dir > 0 ? [a, b, c, d] : [d, c, b, a]), copper);
					g.block(u + 0.42, y, v, 0.19, 0.56, 0.32, honey, LAMP);
				}
			} else {
				g.block(u, -25, v + 0.24, 0.76, height + 25, 0.12, 0xbcc5bb);
				for (let y = -21 + (i % 2) * 4.28; y < height - 3.52; y += 8.56) {
					g.block(u + 0.07, y, v, 1.43, 3.4, 2.27, 0x335e6d, OFFICE, 138 + i, 0.36);
					g.block(u, y, v, 1.42, 0.16, 2.47, 0xdfdcc5, 0, 0, 0.32);
					g.block(u - 0.68, y + 0.19, v, 0.13, 0.09, 1.62, 0x84cfd0, LAMP);
				}
			}
		}
		for (const y of [-13, 4, 21]) {
			g.block(u + side * 0.52, y, z, 2.17, 0.61, 15.6, steel, 0, 0, 0.77);
			g.block(u - side * 0.45, y - 0.11, z, 0.19, 0.15, 13.55, west ? honey : 0x8dd8ef, LAMP);
		}
	}
}

// 正面の街区。手前は機械階と住戸、奥は後退したオフィスと軌道港の通信塔。
function centralDistrict(city, trim, rooms) {
	const rng = createRng(143819);
	const range = (a, b) => between(rng, a, b);
	const brass = 0xa17f5d;
	const metal = 0x535963;
	const graphite = 0x20262a;
	const porcelain = 0x9ca3a4;
	const crown = 0x8395a7;
	const colors = [metal, 0x525f69, 0x67727a, 0x4b6777, 0x85796b, 0x77848f, 0x9a9181];
	const red = 0xff2718;
	const seed = () => Math.floor(range(1, 4700));
	function mast(x, y, z, height, beacon = true) {
		const size = Math.max(0.08, height * 0.014);
		if (z < -409) {
			// 対岸のアンテナは鋼管を省略し、街側と裏側のテーパーだけを残す。
			const a = [x - size, y, z], b = [x + size, y, z];
			const c = [x + size * 0.41, y + height, z], d = [x - size * 0.41, y + height, z];
			trim.quad(a, b, c, d, metal);
			trim.quad(d, c, b, a, metal);
			if (beacon) trim.block(x, y + height, z, 0.82, 0.69, 0.82, red, BEACON);
			return;
		}
		trim.block(x, y, z, size * 2.15, height * 0.37, size * 2.15, metal);
		trim.block(x, y + height * 0.37, z, size, height * 0.63, size, crown);
		trim.block(x, y + height * 0.53, z, size * 1.8, size * 4.7, size * 1.8, brass);
		if (beacon) {
			const dia = Math.max(0.22, -z * 0.00168);
			trim.block(x, y + height, z, dia, dia * 0.97, dia, red, BEACON);
		}
	}
	function crownWorks(x, y, z, w, d, amount) {
		const type = Math.abs(Math.floor(1.47 * x + z)) % 3;
		if (type === 0) {
			// 工房の鋸屋根。北面は縦の採光窓、斜面は酸化銅のパネルで葺く。
			const width = w * 0.23, front = z + d * 0.31, back = z - d * 0.33;
			for (let j = 0; j < 3; j++) {
				const a = x + (j - 1.5) * width, b = a + width, h = y + 1.84 + j * 0.73;
				const eave = y + 0.51;
				trim.quad([a, eave, front], [b, h, front], [b, h, back], [a, eave, back], 0x507e7b);
				trim.quad([b, eave, front], [b, eave, back], [b, h, back], [b, h, front], 0xb2c2bc, HOME, 371 + j);
				trim.quad([a, y, front], [b, y, front], [b, h, front], [a, eave, front], brass);
				trim.quad([b, y, back], [a, y, back], [a, eave, back], [b, h, back], metal);
				trim.block(b, h - 0.07, z, 0.092, 0.13, d * 0.68, porcelain);
			}
			trim.block(x, y - 0.13, z, width * 3.16, 0.65, d * 0.69, graphite);
		} else if (type === 1) {
			// 放熱ルーバーの列。上空からは傾斜面の間に深い影が残る。
			const u = x + w * 0.181, depth = d * 0.69;
			trim.block(u, y, z, w * 0.38, 2.4, depth, steel, OFFICE, 723);
			for (let j = 0; j < 9; j++) {
				const v = z + depth * (0.5 - j / 9), a = u - w * 0.2, b = u + w * 0.2;
				trim.quad([a, y + 2.37, v], [b, y + 2.37, v], [b, y + 3.18, v - depth * 0.102],
					[a, y + 3.18, v - depth * 0.102], 0x678397);
			}
		}
		for (let i = 0; i < amount; i++) {
			const u = x + (type === 1 ? range(-0.34, -0.16) : range(-0.36, 0.36)) * w;
			const v = z + (type === 0 ? 0.396 * (i % 2 ? 1 : -1) : range(-0.35, 0.35)) * d;
			const width = range(0.07, 0.18) * w, height = range(0.48, 2.65);
			trim.block(u, y, v, width, height, d * range(0.075, 0.14), rng() < 0.6 ? metal : graphite);
			trim.block(u, y + height, v, width * 0.89, 0.18, d * 0.12, porcelain);
			if (i % 4 === 0) mast(u, y + height, v, range(1.3, 5.1), rng() < 0.36);
		}
	}
	// 立体街路の隙間に、淡い光が漏れる渡り廊下。
	function bridge(x, y, z, w, depth) {
		city.block(x, y, z, w, 1.94, depth, graphite, OFFICE, seed(), 0.25);
		for (const h of [-0.15, 1.9]) trim.block(x, y + h, z, w, 0.21, depth + 0.32, metal);
		for (let u = x - w * 0.45; u < x + w * 0.49; u += 2.7) trim.block(u, y, z, 0.12, 2, depth + 0.11, brass);
	}
	// 街路に面したセットバックの共用室。曲がったガラス面と壁の見込みを実際の形で作る。
	const interior = createRng(280743);
	const panelColors = [0xf6aa5a, 0xce8f51, 0xeda065, 0xf5c68c, 0x9f6945, 0x8bc3f2, 0xd6e4ec];
	function gallery(x, y, z, w, h, cool = false) {
		const panes = Math.max(3, Math.floor(w / 1.18));
		const inside = createRng(Math.floor(Math.abs(x * 73 + z * 73 + y * 41)));
		const color = cool ? 5 : Math.floor(interior() * 4);
		const edge = n => {
			const t = n / panes;
			return [x + (t - 0.5) * w, z + 0.69 + 1.02 * Math.sin(Math.PI * t)];
		};
		trim.block(x, y - 0.27, z, w + 0.63, h + 0.67, 0.41, graphite);
		for (let j = 0; j < panes; j++) {
			const [a, b] = edge(j), [c, d] = edge(j + 1);
			const sill = y + h * (0.09 + interior() * 0.17);
			const shade = y + h * (0.87 - interior() * 0.2);
			const tint = panelColors[color + (interior() < 0.32 ? 1 : 0)];
			const strip = (low, high, hue, kind) => trim.quad([a, low, b], [c, low, d], [c, high, d], [a, high, b], hue, kind);
			strip(y, sill, interior() < 0.5 ? brass : graphite, 0);
			// 立体の窓台と天井の奥に室内の光を置く。隣の室には光が漏れない。
			const back = z + 0.225;
			const room = interior() < 0.18 ? 0x765f4f : tint;
			trim.quad([a, sill, back], [c, sill, back], [c, shade, back], [a, shade, back], room, LOUNGE);
			trim.quad([a, shade, back], [c, shade, back], [c, shade, d], [a, shade, b], cool ? 0x84adbb : 0xde955c, LAMP);
			trim.quad([a, sill, b], [c, sill, d], [c, sill, back], [a, sill, back], brass);
			trim.quad([a, sill, b], [a, sill, back], [a, shade, back], [a, shade, b], 0x625344);
			trim.quad([c, sill, back], [c, sill, d], [c, shade, d], [c, shade, back], 0x51433a);
			if (inside() > 0.37) {
				const u = a + (c - a) * inside() * 0.73;
				// 腰壁に隠れる家具は前板と天板だけ。端末も背板や底面を作らない。
				const l = u - (c - a) * 0.205, r = u + (c - a) * 0.205, desk = sill + (shade - sill) * 0.29;
				const v = back + 0.275, cap = desk + h * 0.14;
				trim.quad([l, sill, v], [r, sill, v], [r, desk, v], [l, desk, v], 0x4d382b);
				trim.quad([l, desk, v], [r, desk, v], [r, desk, back], [l, desk, back], 0x805948);
				trim.quad([u, desk, v], [u + 0.17, desk, v], [u + 0.17, cap, v], [u, cap, v], graphite);
			}
			strip(shade, y + h, graphite, 0);
			for (const k of [y, y + h]) strip(k - 0.14, k + 0.14, graphite, 0);
			strip(y + h + 0.141, y + h + 0.21, brass, 0);
			trim.block(a, y - 0.13, b, 0.097, h + 0.26, 0.13, graphite);
			trim.quad([a, y, b], [a, y, z - 0.1], [c, y, z - 0.1], [c, y, d], graphite);
			trim.quad([a, y + h, b], [c, y + h, d], [c, y + h, z - 0.1], [a, y + h, z - 0.1], porcelain);
		}
	}
	// 光の細い筋と厚い影が交互に現れる二重の外骨格。屋上で登り梁に分岐する。
	function skeleton(x, top, front, w, style) {
		const local = createRng(Math.abs(Math.floor(137 * x + front * 39)));
		const low = Math.max(-29, top - 93);
		const gap = w * (style === 1 ? 0.23 : 0.32);
		const shade = [0x5d6166, 0x796048, 0x665b51, 0x797e7e][style];
		for (const side of [-1, 1]) {
			const a = x + gap * side;
			const z = front + 0.77;
			const cap = top - 1.7 - local() * 8;
			const stem = 0.34 + 0.26 * local();
			trim.block(a, low, z - 0.21, stem * 1.36, cap - low, 1.16, graphite, 0, 0, 0.105);
			trim.block(a - stem * 0.29, low, z + 0.37, stem * 0.48, cap - low, 0.21, shade);
			trim.block(a + stem * 0.29, low, z + 0.37, stem * 0.29, cap - low, 0.17, brass);
			for (let y = cap; y > low + 2; y -= 5.35 + local() * 4.8) {
				trim.block(a, y, z, stem * 2.1, 0.41, 1.33, metal);
				const extent = side * (0.52 + local() * 1.25);
				trim.quad([a, y - 2.31, z + 0.51], [a + 0.31, y - 2.31, z + 0.51],
					[a + extent + 0.31, y + 0.36, z + 0.51], [a + extent, y + 0.36, z + 0.51], shade);
				if (local() > 0.75) trim.block(a, y - 0.18, z + 0.68, 0.24, 0.13, 0.09, honey, LAMP);
			}
			// 不揃いのバルコニー。腰壁、手すり、植え込みを立体の窓の手前に重ねる。
			for (let y = cap - 1.7; y > low; y -= 9 + 12 * local()) {
				const u = a - side * (0.65 + local()) * 1.33;
				const width = 2.43 + local() * 2.58;
				trim.block(u, y - 0.38, z, width, 0.41, 2.3, graphite, 0, 0, 0.41);
				trim.block(u, y, z + 1.06, width - 0.6, 0.27, 0.25, shade);
				trim.block(u, y + 0.63, z + 1.09, width - 0.54, 0.066, 0.078, brass);
				for (let j = -1; j <= 1; j++) {
					const dx = u + j * (width / 2 - 0.38);
					trim.block(dx, y + 0.16, z + 1.09, 0.067, 0.49, 0.079, metal);
				}
				if (local() < 0.56) trim.block(u + side * 0.44, y, z + 0.53, width * 0.49, 0.42 + local() * 0.58, 0.74, 0x374635, 0, 0, 0.16);
			}
		}
	}
	function tower(x, z, w, d, top, style, color, aerial) {
		const kind = style % 2 === 0 ? OFFICE : HOME;
		const bevel = [0.35, 0.16, 0.046, 0.23][style] * Math.min(w, d);
		const side = rng() > 0.45 ? 1 : -1;
		const facade = z + d / 2;
		const cut = Math.min(15.5, w * range(0.35, 0.89));
		if (style === 2 || z < -240) {
			city.block(x, -76, z, w, top + 76 - cut, d, color, kind, seed(), bevel);
			city.block(x - side * w * 0.052, top - cut, z, w * 0.87, cut, d * 0.95, color, kind, seed(), bevel);
			city.block(x - side * w * 0.052, top - 0.18, z, w * 0.92, 0.44, d, metal, 0, 0, bevel);
		} else {
			const radius = Math.min(w, d) * (style === 0 ? 0.416 : 0.32);
			const shaft = top - cut;
			curved(city, x, -76, z, w, shaft + 76, d, color, kind, seed(), radius);
			curved(trim, x, shaft, z, w + 0.21, cut * 0.24, d + 0.23, metal, 0, 0, radius, 0.89);
			curved(city, x, shaft + cut * 0.24, z, w - 1.61, cut * 0.76, d - 0.45, color, kind, seed(), radius - 0.45);
			curved(trim, x, top - 0.14, z, w - 0.74, 0.54, d + 0.34, graphite, 0, 0, radius);
			curved(trim, x, top + 0.4, z, w - 0.93, 0.14, d + 0.18, brass, 0, 0, radius);
		}
		if (z > -239) skeleton(x, top, facade, w, style);
		// コアは偏心させ、細いスリットを挟んだ二重の柱にする。
		const core = x + side * w * 0.347;
		const ridge = top + range(0.3, 5.34);
		city.block(core, -63, z, w * 0.194, 63 + ridge, d * 1.07, graphite, 0, 0, 0.42);
		for (let j = -1; j <= 1; j++) {
			const u = core + j * w * 0.067;
			const h = ridge + range(-1.5, 2.08);
			trim.block(u, -51, z, w * 0.047, 51 + h, d * 1.11, j === 0 ? metal : color);
			if (j === 0) trim.block(u, h - 3.1, facade + d * 0.056, 0.081, 2.14, 0.051, 0x95b3c8, LAMP);
		}
		const unit = style % 2 === 0 ? 2.14 : 1.82;
		const stride = unit * [5, 1, 4, 2][style];
		const start = top - cut;
		for (let y = start; y > Math.max(-44, start - 81); y -= stride) {
			const h = style === 1 ? 0.12 : 0.32;
			const width = w + (style === 1 ? 0.59 : 0.33);
			const trimColor = rng() < 0.64 ? metal : color;
			if (style === 0 && z > -239) {
				curved(trim, x, y, z, width + 0.67, 0.55, d + 1.54, graphite, 0, 0, w * 0.41);
				curved(trim, x, y + 0.55, z, width + 0.43, 0.18, d + 1.24, trimColor, 0, 0, w * 0.41);
			} else {
				trim.block(x, y, z, width, h, d + 0.72, trimColor, 0, 0, bevel);
			}
			if (rng() < 0.45) {
				const u = x - side * w * 0.13;
				trim.block(u, y - 0.14, facade + 0.05, w * 0.41, 0.2, 0.42, graphite);
				if (rng() < 0.46) trim.block(u, y - 0.105, facade + 0.27, w * range(0.048, 0.22), 0.061, 0.042, honey, LAMP);
			}
		}
		// 柱の凹凸、設備階の排気口、窓から独立した縦の配管。
		const bays = style === 2 ? 9 : 5;
		for (let j = 0; j <= bays; j++) {
			const u = x + (j / bays - 0.5) * (w - 2 * bevel);
			const thick = j === 0 || j === bays ? 0.25 : 0.094;
			trim.block(u, -38, facade + 0.064, thick, start + 38, 0.31, j % 3 ? metal : brass);
		}
		for (let k = 0; k < 3; k++) {
			trim.block(x, start - k * 0.32 - 0.24, facade + 0.13, w - 2 * bevel, 0.165, 0.36, graphite);
		}
		crownWorks(x, top + 0.24, z, w * 0.83, d * 0.92, 4);
		if (z < -239) {
			// 運河側に張り出す展望階。トラスの間をガラスの昇降路が下まで貫く。
			const rear = z - d * 0.5;
			const accent = [0x548784, 0xa56c4c, 0x556078, 0x998f72][style];
			const cx = x - side * 0.19 * w, shaft = cx + side * w * 0.163;
			trim.block(shaft, -67, rear - 0.56, 1.82, top + 65, 1.75, accent, OFFICE, 173 + style, 0.27);
			for (const dir of [-1, 1]) {
				trim.block(shaft + dir * 0.77, -67, rear - 1.42, 0.17, top + 65.4, 0.23, porcelain);
			}
			for (let level = top - 6.8; level > -63; level -= 22 + style * 3.64) {
				const bay = w * 0.48, depth = 3.74 + style * 0.61;
				trim.block(cx, level, rear, bay, 3.73, depth, accent, HOME, 373 + style, 0.83);
				trim.block(cx, level + 3.73, rear, bay + 0.54, 0.42, depth + 0.57, porcelain, 0, 0, 0.95);
				const front = rear - depth / 2;
				trim.quad([cx + bay / 3, level + 3.53, front - 0.03], [cx - bay / 3, level + 3.53, front - 0.03],
					[cx - bay / 3, level + 3.73, front - 0.03], [cx + bay / 3, level + 3.73, front - 0.03], honey, LAMP);
				for (const s of [-1, 1]) {
					const u = cx + s * bay * 0.33;
					const a = [u, level - 3.41, rear + 0.15], b = [u, level - 2.71, rear + 0.15];
					const c = [u, level + 0.13, front + 0.57], e = [u, level + 0.13, front];
					trim.quad(a, b, c, e, metal);
					trim.quad(e, c, b, a, metal);
				}
			}
		}
		const lower = x - side * w * 0.082;
		const deckWidth = w * (style === 2 ? 0.57 : 0.445);
		const offset = style === 0 ? 0.075 : 0.153;
		// 鉄骨の斜材と展望室、側面の機械層を別々の間隔で置く。
		if (z > -235 || style === 0) {
			gallery(lower, top - 2.62, facade - d * 0.026, deckWidth * 1.19, 1.69, style === 0);
			for (let y = start - 4.21; y > Math.max(-22, start - 61); y -= 9 + 11 * interior()) {
				const u = x + (interior() - 0.5) * w * 0.28 - side * w * 0.062;
				if (interior() > 0.14) gallery(u, y, facade + 0.09, deckWidth * (0.65 + 0.41 * interior()), 1.01 + interior(), interior() > 0.71);
				const a = core - side * 0.87, b = core + side * 0.66;
				const v = facade + d * 0.062;
				trim.quad([a, y, v], [a + 0.23, y, v], [b + 0.23, y + 4.3, v], [b, y + 4.3, v], porcelain);
			}
		}
		if (style === 0 || style === 3) {
			const radius = w * (style === 0 ? 0.24 : 0.17);
			const cx = lower - side * w * offset;
			trim.drum(cx, top + 0.27, z, radius, 2.78, metal, OFFICE, seed(), 12);
			trim.drum(cx, top + 3.05, z, radius * 1.13, 0.36, brass, 0, 0, 12);
			trim.drum(cx, top + 3.41, z, radius * 0.63, 1.11, graphite, 0, 0, 12);
			trim.block(cx, top + 3.61, z + radius * 0.66, radius * 0.27, 0.12, 0.19, 0xfeb977, LAMP);
		}
		if (aerial > 0) {
			mast(core, ridge, z, aerial);
			mast(core - side * 0.95, ridge, z, aerial * 0.57, false);
		}
	}
	// 遠くの住宅の谷。幅の変わる細い棟を何列も重ね、手前の棟と正面の空隙をずらす。
	for (let layer = 0; layer < 5; layer++) {
		const z = -315 - layer * 61;
		for (let x = z * 0.72; x < -z * 0.72;) {
			const width = range(8, 22);
			const depth = z + range(-14, 14);
			// 水路に面した最初の二列は両岸まで。航路を横断する壁を作らない。
			if (depth > -422 && x > -84 && x < 262) {
				x += width + 4.3;
				continue;
			}
			const gap = Math.exp(-((x / depth) ** 2) / 0.019);
			const top = -depth * range(0.079, 0.215) * (1 - gap * 0.36) + layer * 1.68;
			const color = colors[seed() % colors.length];
			const kind=rng()<0.63?HOME:OFFICE, id=seed(), bevel=1.23+rng()*2.31;
			const step=top-9-(id%23);
			const cut=width*(id%2?0.19:0.115);
			const tilt=(id%7-3)*cut/6;
			const tint=[0xff964d,0x74cce1,0xffce7f,0xfbe9d1][id%4];
			const quay = layer <= 2 && id % 4 !== 0;
			if (quay) {
				waterfront(city, x, depth, width, top, step, id, tint);
			} else if (layer >= 3) {
				// 遠方の対岸では面取りや発光帯を省き、頂部の片流れと庇だけで輪郭を変える。
				const a = x - width / 2, b = x + width / 2, l = depth - 7, r = depth + 7;
				const ridge = (id % 9 - 4) * 1.88;
				const cap = [[a + cut, top - ridge, r], [b, top + ridge, r], [b, top + ridge, l], [a + cut, top - ridge, l]];
				const base = [[a, -74, r], [b, -74, r], [b, -74, l], [a, -74, l]];
				for (let j = 0; j < 4; j++) {
					const k = (j + 1) % 4;
					city.quad(base[j], base[k], cap[k], cap[j], color, kind, id + j * 31);
				}
				city.quad(...cap, steel);
			} else if (id % 4 === 0) {
				curved(city,x,-74,depth,width,step+74,14,color,kind,id,width*0.32);
				curved(city,x+tilt,step,depth,width-cut,top-step,13,metal,OFFICE,id+7,width*0.38,0.93);
			}else{
				city.block(x,-74,depth,width,step+74,14,color,kind,id,bevel);
				city.block(x+tilt,step,depth,width-cut,top-step,12.5,color,OFFICE,id+5,bevel*0.91);
			}
			if (!quay && layer < 3) for (const y of [step - 0.48, -43 + (id % 11)]) {
				city.block(x,y,depth,width+0.88,0.51,14.53,steel,0,0,bevel);
				if(id%3!==1)city.block(x,y-0.18,depth,width+0.63,0.23,14.35,tint,LAMP,0,bevel);
			}
			const inset = layer >= 3 ? Math.abs(id % 9 - 4) * 1.88 : 0;
			city.block(x-0.1*width,top-inset,depth,width*range(0.34,0.84),4.4+inset,9,steel,HOME,seed(),layer >= 3 ? 0 : 1.7);
			if (layer < 3 && !quay) {
				const balcon=Math.min(11,width*0.86);
				for(let j=0;j<8;j++) {
					const y=-53+(id%5)+j*7.89;
					city.block(x,y,depth+7.27,balcon,0.64,2.42,metal,0,0,0.74);
					city.block(x,y+0.63,depth+8.36,balcon-1.71,0.69,0.1,0x73939a);
					if((j+id)%3===0)city.block(x,y+0.1,depth+8.5,balcon-2.5,0.127,0.06,tint,LAMP);
				}
			}
			if (rng() < 0.75) mast(x - 0.1 * width, top + 4.4, depth, range(1, 16), rng() < 0.68);
			x += width + range(1.3, 8.5);
		}
	}
	for (let i = 0; i < 14; i++) {
		const x = (i - 6.7) * 23.3 + (i === 7 ? 7.3 : 0);
		tower(x, range(-266, -241), range(11, 19), range(12, 18), range(22, 51) * (Math.abs(x) < 31 ? 0.68 : 1), i % 4, colors[i % 7], range(2, 12));
	}
	// 左の垂直な通信棟から右の展望駅に向かい、屋根が段々に下がる。
	tower(-80, -151, 21, 20, 84, 1, 0x636464, 9);
	tower(-55, -180, 18, 23, 78, 2, metal, 15);
	tower(-29, -161, 14, 16, 37, 3, 0x8e837b, 0);
	tower(-14, -193, 16, 17, 48.4, 2, 0x8c8780, 10);
	tower(11, -195, 17, 18, 30.7, 0, 0x657a82, 4);
	tower(45, -261, 14, 18, 84.2, 3, 0x9d866b, 14);
	tower(38, -190, 17, 19, 33, 1, 0x898d84, 0);
	tower(46, -220, 13, 15, 65, 2, 0x596979, 18);
	tower(93, -202, 15, 18, 44, 3, 0x736b5d, 8);
	tower(91, -148, 22, 21, 72, 1, 0x8d8281, 11);
	tower(-18.5, -129, 12, 13, 17.4, 3, 0x7c7165, 0);
	exchange(trim);
	bridge(-4, 23, -205, 21, 3.2);
	// 途切れた輪郭の上に工業用の桁と回転灯を載せ、左右の塔を非対称にする。
	trim.drum(-14.4, 48.64, -192, 5.3, 2.94, graphite, OFFICE, 419, 18);
	trim.drum(-14.4, 51.58, -192, 6.14, 0.41, porcelain, 0, 0, 18);
	trim.block(-13.1, 52.17, -192, 8.6, 0.41, 1.45, metal);
	trim.block(-9.06, 52.43, -192, 0.31, 0.39, 0.31, red, BEACON);
	gallery(-11.8, 39.7, -184.3, 5.14, 1.75, true);
	gallery(9.7, 14.25, -185.63, 6.88, 1.68);
	gallery(46, 68.1, -279.72, 7.04, 2.68);
	bridge(24, 13, -207, 22, 2.9);
	bridge(74, 41, -218, 28, 3.8);

	// 右奥の軌道港管制棟。外周を片持ちにした二層の展望室と細い設備塔。
	city.drum(59, -76, -228, 8.7, 132, graphite, HOME, seed());
	for (let j = 0; j < 15; j++) {
		const a = j * Math.PI * 2 / 15;
		trim.block(59 + Math.cos(a) * 8.64, -38, -228 + Math.sin(a) * 8.64, 0.56, 94, 0.56, metal);
	}
	for (const y of [5, 24, 44, 56]) city.drum(59, y, -228, 9.32, 0.87, metal);
	city.drum(59, 56, -228, 11.2, 1.35, 0x65676a);
	city.drum(59, 57.35, -228, 9.75, 5.12, 0x50585b, OFFICE, 726);
	city.drum(59, 62.47, -228, 12, 1.08, crown);
	city.drum(59, 63.55, -228, 9.5, 3.1, metal, HOME, 661);
	city.drum(59, 66.65, -228, 11.4, 0.66, graphite);
	crownWorks(59, 67.3, -228, 14, 13, 16);
	for (let j = -4; j < 5; j++) {
		const a = j * 0.17;
		const x = 59 + Math.sin(a) * 9.92, z = -228 + Math.cos(a) * 9.92;
		trim.block(x, 58.45, z, 1.29, 2.16, 0.43, j % 3 ? 0xf8b77a : 0xc68654, LAMP);
		trim.block(x, 58.45, z + 0.22, 0.13, 2.16, 0.13, graphite);
	}
	mast(61, 67.3, -227, 10.2);
	mast(57, 67.3, -230, 15.1);
	for (const [x, z, w, y] of [[-39, -83, 13, 3], [28.5, -69, 11, 0], [16, -91, 9, -6], [-9, -82, 7, -7], [-18, -76, 10, -3], [6, -133, 9, -9]]) {
		tower(x, z, w, 9, y, 3, 0x706d67, 0);
	}
	// 庭から見える近い棟。最上階の庭まで荷重を通す柱と、奥に階段室のある住戸。
	const rooftop = createRng(8365);
	const annexes = [
		[24.16, 1.52, -62.08, 6.69, 4, 1],
		[-29.27, 0.62, -73.42, 7.04, 3, 2],
		[13.41, -7.74, -84.75, 5.61, 2, 3],
		[-16.64, -3.24, -70.1, 5.32, 3, 4],
	];
	for (const [x, y, z, w, floors, id] of annexes) {
		const pitch = 3.32;
		const base = y - (floors - 1) * pitch;
		const top = y + pitch;
		const depth = 2.43 + 0.11 * id;
		curved(city, x, -74, z - 2.44, w + 0.48, top + 74, 4.83, id % 2 ? 0x917d69 : 0x738285, HOME, 1137 + id, 0.83);
		for (let k = 0; k < floors; k++) {
			const h = base + pitch * k;
			gardenSuite(city, rooms, x, h, z, 0, w, pitch - 0.19, depth, id * 13 + k);
			trim.block(x + 0.4, h - 0.15, z + depth + 1.206, w * 0.47, 0.053, 0.055, honey, LAMP);
		}
		for (const s of [-1, 1]) {
			const u = x + s * (w * 0.5 + 0.16);
			city.block(u, -73, z + depth + 0.09, 0.38, top + 73, 0.59, concrete, 0, 0, 0.083);
			trim.block(u, -38, z + depth + 0.41, 0.13, top + 38, 0.08, brass);
			for (let h = base; h > -64; h -= pitch * 2) {
				trim.block(u, h - 0.39, z + depth / 2, 0.49, 0.41, depth + 0.71, metal);
			}
		}
		// 屋根の袖と手すり、隅に寄せた低木。外壁からの張り出しはそれぞれ異なる。
		curved(city, x, top - 0.29, z - 0.43, w + 1.08, 0.34, 8.71, 0x97877b, 0, 0, 1.41);
		for (let j = 0; j < 7; j++) {
			const sx = x + (j / 6 - 0.5) * w;
			trim.block(sx, top, z + 3.54, 0.043, 1.19, 0.043, brass);
			trim.block(sx, top + 0.05, z + 2.76, 0.57 + rooftop() * 0.59, 0.17 + rooftop() * 0.43, 0.91, 0x42553e, 0, 0, 0.16);
			if (j % 3 !== 2) continue;
			const h = 0.72 + rooftop() * 0.93;
			trim.block(sx, top, z + 0.68, 0.085, h, 0.085, brass);
			trim.drum(sx, top + h * 0.65, z + 0.68, 0.713, h * 0.58, 0x455645, 0, 0, 8);
			trim.drum(sx - 0.36, top + h, z + 0.78, 0.51, h * 0.37, 0x596140, 0, 0, 8);
		}
		trim.block(x, top + 1.19, z + 3.54, w + 0.1, 0.053, 0.062, concrete);
	}
}

function skyline(parent, mat, rooms) {
	const rng = createRng(23578);
	const range = (a, b) => between(rng, a, b);
	const near = new Facades(), distant = new Facades(), detail = new Facades();
	centralDistrict(near, detail, rooms);
	// 遠い谷間に見える細い棟。霧の中に残る塔の稜線と航空灯は少しずつずらす。
	for (let i = 0; i < 35; i++) {
		const z = range(-593, -512);
		const x = -189 + i * 14;
		const top = range(63,113) + (i%6===0 ? 15 : 0);
		const w = range(9,15);
		const tint = tile[i % tile.length];
		distant.block(x,-81,z,w,top+81,16,tint,i%2 ? OFFICE : HOME,2031+i*53);
		distant.block(x-1,top,z,w*0.69,range(2,6),12,steel,HOME,634+i*83);
		if(i%3!==1) {
			const h = range(6,19);
			distant.block(x-2,top,z,0.425,h,0.425,steel);
			distant.block(x-2,top+h,z,0.83,0.65,0.83,0xff4924,BEACON);
		}
	}
	near.mesh(parent, mat);
	distant.mesh(parent, mat);
	return detail.mesh(parent, mat);
}

export function* buildArchitecture(parent, mat, passes = null) {
	const rooms = { fine: new Facades(), glass: new Facades() };
	const ledges = skyline(parent, mat, rooms);
	const atrium = createAtrium(parent, mat, rooms);
	const furnishing = rooms.fine.mesh(parent, mat);
	furnishing.name = 'HATARIA / interiors';
	// 透明な窓とガラスの手すりだけを一括描画。斜めに見込むほど反射が強くなる。
	const chairs = fadingDetail(furnishing);
	const cornices = fadingDetail(ledges);
	const glazing = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	const angle = float(1).sub(clamp(abs(dot(normalView, positionViewDirection)), 0, 1));
	const sheen = angle.mul(angle);
	glazing.colorNode = mix(vec3(0.11, 0.17, 0.24), vec3(0.36, 0.51, 0.61), sheen);
	glazing.opacityNode = sheen.mul(0.37).add(0.084).mul(materialOpacity);
	const glass = rooms.glass.mesh(parent, glazing);
	glass.name = 'HATARIA / balcony glass';
	yield;
	const districts = createDistricts(parent,mat);
	yield;
	const outside=outerSkyline(parent,mat);
	const blocks = [];
	parent.updateMatrixWorld(true);
	const identity = new THREE.Matrix4();
	parent.traverse(mesh => {
		// 展望台の回転する望遠鏡など、別の座標系で動くものは含めない。
		if (mesh.isMesh && (mesh.material === mat || mesh.material.userData.facadeDetail) && mesh.geometry.hasAttribute('aDetail') &&
			mesh.matrixWorld.equals(identity)) blocks.push(mesh);
	});
	const cull = cityVisibility(blocks, 24, true, passes);
	return (camera, quality, time) => {
		cornices(camera.position.y, 310, 410);
		chairs(camera.position.length(), 85, 141);
		glass.visible = furnishing.visible;
		glazing.opacity = furnishing.material.opacity;
		atrium(camera,quality,time);
		districts(camera,quality,time);
		outside(camera,quality,time);
		cull(camera);
	};
}
