/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createRng } from '../../logic/rng.js';

const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const lerp = (a, b, t) => (1 - t) * a + t * b;
const smoothstep = (x, min, max) => smooth(clamp((x - min) / (max - min), 0, 1));
const smooth = t => t * t * (3 - 2 * t);
const tau = Math.PI * 2;

// 正方形の両端で連続する微細な変位。色と同じ高さ場から法線と粗さを焼き込む。
function relief(size, seed, strength, paint) {
	const random = createRng(seed);
	const grid = Float32Array.from({ length: size * size / 4 }, () => random() - 0.5);
	const pigments = new Uint8ClampedArray(size * size * 4);
	const heights = new Float32Array(size * size);
	const normals = new Uint8ClampedArray(pigments.length);
	const last = size - 1;
	function noise(x, y, period) {
		const m = size / period - 1;
		const u = x / period, v = y / period;
		const a = Math.floor(u), b = Math.floor(v);
		const k = smooth(u - a);
		const x0 = a & m, x1 = (a + 1) & m, y0 = (b & m) * size / 2, y1 = ((b + 1) & m) * size / 2;
		return lerp(lerp(grid[y0 + x0], grid[y0 + x1], k), lerp(grid[y1 + x0], grid[y1 + x1], k), smooth(v - b));
	}
	function write(i, r, g, b, height, roughness) {
		const j = i * 4;
		pigments[j] = r;
		pigments[j + 1] = g;
		pigments[j + 2] = b;
		pigments[j + 3] = 255;
		normals[j + 3] = 255 * roughness;
		heights[i] = height;
	}
	for (let y = 0, i = 0; y < size; y++) {
		for (let x = 0; x < size; x++, i++) paint(x, y, i, noise, random, write);
	}
	for (let y = 0, i = 0; y < size; y++) {
		for (let x = 0; x < size; x++, i += 4) {
			const dx = (heights[y * size + ((x - 1) & last)] - heights[y * size + ((x + 1) & last)]) * strength;
			const dy = (heights[((y - 1) & last) * size + x] - heights[((y + 1) & last) * size + x]) * strength;
			const scale = 127 / Math.sqrt(1 + dx * dx + dy * dy);
			normals[i] = 128 + dx * scale;
			normals[i + 1] = 128 + dy * scale;
			normals[i + 2] = 128 + scale;
		}
	}
	return { size, pigments: new Uint8Array(pigments.buffer), normals: new Uint8Array(normals.buffer) };
}

function limestone() {
	const cuts = [0, 136, 252, 377, 521, 629, 770, 904, 1024];
	const offset = [0, 81, 204, 57, 157, 231, 90, 187];
	const width = [0, 242, 518, 732, 1024];
	const rng = createRng(2843);
	const bed = Array.from({ length: 32 }, () => ({ hue: rng() - 0.5, shade: rng() - 0.5, edge: rng() }));
	return relief(1024, 3915, 0.52, (x, y, i, n, random, write) => {
		let row = 0;
		while (y >= cuts[row + 1]) row++;
		const sx = (x + offset[row]) & 1023;
		let col = 0;
		while (sx >= width[col + 1]) col++;
		const tile = bed[row * 4 + col];
		const dx = Math.min(sx - width[col], width[col + 1] - sx);
		const dy = Math.min(y - cuts[row], cuts[row + 1] - y);
		const cloud = n(x, y, 128), silt = n(x, y, 32);
		const spots = n(x, y, 8), pores = n(x, y, 2), grit = random() - 0.5;
		const shift = 70 * cloud + 19 * silt + 6 * spots + 2 * pores;
		const stratum = n(x + shift + tile.hue * 83, y + x + shift * 0.64 + tile.shade * 142, 64);
		const fossil = 1 - smoothstep(Math.abs(stratum + spots * 0.074), 0.001, 0.026);
		const chip = smoothstep(spots + silt * 0.39 + pores * 0.36, 0.27, 0.51);
		const distance = Math.min(dx, dy) - chip * 3.1 + pores * 0.96 + grit * 0.63;
		const joint = smoothstep(distance, 0.57, 1.83 + tile.edge * 0.65);
		const bevel = smoothstep(distance, 1.3, 4.8);
		const moss = (1 - smoothstep(distance, 0, 15)) * smoothstep(silt + spots * 0.64, -0.25, 0.37);
		const pit = smoothstep(pores - spots * 0.18 + grit * 0.3, 0.33, 0.57);
		const wet = smoothstep(cloud - silt * 0.46 + 0.17 * spots + pores * 0.058, -0.035, 0.08);
		const mineral = 181 + cloud * 65 + stratum * 68 + silt * 63 + spots * 54 + pores * 39 + grit * 58
			+ tile.shade * 66 + fossil * 31 - pit * 81;
		const value = mineral * (1 - wet * 0.31) * (0.20 + 0.80 * joint) * (0.72 + bevel * 0.28) * (1 - moss * 0.59);
		const cut = 0.55 * joint + 1.26 * bevel;
		const height = cut + (0.32 * silt + 0.19 * spots + 0.115 * pores + 0.111 * grit - 0.24 * pit + fossil * 0.05) * (1 - 0.42 * wet);
		const rough = clamp(0.94 - 0.37 * wet * bevel + 0.085 * silt + 0.15 * grit + 0.14 * pit, 0.52, 1);
		write(i, value * (1 + tile.hue * 0.14 - moss * 0.19), value * (0.949 + moss * 0.22), value * (0.863 - tile.hue * 0.19), height, rough);
	});
}

function linen() {
	// 糸の交差の上下、撚り、浮いた節。長い経糸と横糸で明るさを変える。
	return relief(512, 2189, 0.62, (x, y, i, n, random, write) => {
		const fibre = random() - 0.5;
		const u = x + n(x, y, 16) * 1.53 + n(x, y, 4) * 0.68;
		const v = y + n(x + 41, y, 16) * 1.36 + n(x + 73, y, 4) * 0.79;
		const k = Math.sin(u * tau / 16) * Math.sin(v * tau / 16);
		const ridge = 0.5 - Math.cos((k > 0 ? u : v) * tau / 8) * 0.5;
		const knot = Math.abs(k) * ridge;
		const slub = n(x, y * 4, 32) * 0.54 + n(x * 4, y, 32) * 0.46;
		const dye = n(x, y, 128) + 0.46 * n(x, y, 32);
		const twill = Math.sin((x + y) * tau / 32 + dye * 1.32);
		// 互いに少しずれた綾織の畝と、染料が濃く溜まる節。
		const nap = Math.sin((u - v) * tau / 9 + dye) * (0.41 + knot);
		const worn = smoothstep(dye + slub * 0.23, -0.12, 0.43);
		const shade = 132 + knot * 104 + 33 * dye + 66 * slub + fibre * 46 + 15 * twill + nap * 14;
		write(i, shade * (1.019 + 0.045 * worn), shade, shade * (0.978 - 0.073 * worn),
			knot * 0.57 + slub * 0.29 + 0.16 * fibre + 0.085 * twill + 0.067 * nap, 0.968 - knot * 0.16 - 0.074 * worn);
	});
}

function turnedBase(metal) {
	// 石の円卓と灯具には、板石の目地が一周しないよう別の切り出し面を使う。
	return relief(metal ? 256 : 512, metal ? 1374 : 198, 0.42, (x, y, i, n, random, write) => {
		const cloud = n(x, y, 64), grain = n(x, y, 8), detail = random() - 0.5;
		const holes = n(x, y, 2) + grain * 0.18;
		if (metal) {
			const burnish = n(x, y * 16, 16);
			const age = smoothstep(cloud + grain * 0.43 + holes * 0.19, -0.02, 0.32);
			const b = 222 + burnish * 58 + grain * 19 + detail * 32 - 97 * age;
			write(i, b, b + age * 33, b + age * 47, 0.044 * detail + burnish * 0.067, 0.61 + 0.26 * age + burnish * 0.15);
		} else {
			const band = n(x + cloud * 12, y * 2 + cloud * 15 + grain * 6, 32);
			const pit = smoothstep(holes + grain * 0.24 + band * 0.31, 0.37, 0.55);
			const value = 184 + 82 * cloud + 61 * band + 45 * grain + 41 * detail - 70 * pit;
			write(i, value, value * 0.96, value * 0.92, 0.17 * band + detail * 0.09 + grain * 0.14 - pit * 0.31, 0.82 - 0.24 * band);
		}
	});
}


// ワーカーと同期版で模様・乱数の系列をそろえる。重い地面から先に用意する。
export const deckPatterns = {
	tiles: limestone,
	fabric: linen,
	stoneware: () => turnedBase(false),
	metal: () => turnedBase(true),
};
