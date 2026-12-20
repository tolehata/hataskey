/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ApiError } from '@/server/api/error.js';
import { spongeErrors } from './hata-sponge.js';
import type { SpongeAccess, SpongeFrame, SpongeImage, SpongeMold } from './hata-sponge.js';

const SPAN = 4.4;
const THICKNESS = 0.87;
const GRID = 112;
const WALL_LAYERS = 8;

function invalid(): never {
	throw new ApiError(spongeErrors.mold);
}

function decode({ width, height, data }: SpongeMold) {
	const size = width * height;
	if (![width, height].every(v => Number.isInteger(v) && v >= 4 && v <= 384) ||
		Math.max(width, height) > 16 * Math.min(width, height) ||
		typeof data !== 'string' || data.length !== Math.ceil(4 * size / 3) * 4) invalid();
	const pixels = Buffer.from(data, 'base64');
	// Buffer は空白、不正な文字、別のパディングも受け入れるので、正規の表現と突き合わせる。
	if (pixels.length !== 4 * size || pixels.toString('base64') !== data) invalid();
	const relief = new Uint8Array(size);
	let active = 0, perimeter = 0;
	for (let i = 0; i < size; i++) {
		const offset = i * 4, h = pixels[offset + 3];
		if (h === 0) {
			if (pixels[offset] || pixels[offset + 1] || pixels[offset + 2]) invalid();
			continue;
		}
		if (h > 197) invalid();
		active++;
		relief[i] = h;
		pixels[offset + 3] = 255;
		// 左と上で隣接する辺を相殺し、細かな穴だらけの型を展開前に除く。
		perimeter += 4;
		if (i % width && relief[i - 1]) perimeter -= 2;
		if (i >= width && relief[i - width]) perimeter -= 2;
	}
	if (active < Math.min(16, size) || active < size * 0.025 || perimeter > 8192) invalid();
	return { pixels, relief };
}

// 透明な部分の黒を平均色に混ぜない。各画素が覆う割合をアルファにする。
function thumbnail(pixels: Buffer, w: number, h: number): SpongeImage {
	const scale = Math.min(1, 80 / Math.max(w, h));
	const width = Math.round(w * scale), height = Math.round(h * scale);
	const result = Buffer.alloc(4 * width * height);
	for (let y = 0; y < height; y++) {
		const top = Math.floor(y * h / height), bottom = Math.floor((y + 1) * h / height);
		for (let x = 0; x < width; x++) {
			const left = Math.floor(x * w / width), right = Math.floor((x + 1) * w / width);
			let r = 0, g = 0, b = 0, count = 0;
			for (let j = top; j < bottom; j++) {
				for (let i = left; i < right; i++) {
					const n = 4 * (j * w + i);
					if (!pixels[n + 3]) continue;
					r += pixels[n];
					g += pixels[n + 1];
					b += pixels[n + 2];
					count++;
				}
			}
			if (count) result.set([r / count, g / count, b / count, Math.round(255 * count / ((right - left) * (bottom - top)))], 4 * (y * width + x));
		}
	}
	return { width, height, rgba: result.toString('base64') };
}

// 工房の写真と同じ左上原点。輪郭はマスクを補間し、厚みには残った画素の重みだけを使う。
function sampler(width: number, height: number, relief: Uint8Array) {
	return (u: number, v: number) => {
		const x = Math.max(0, Math.min(width - 1, u * width - 0.5)), y = Math.max(0, Math.min(height - 1, v * height - 0.5));
		const i = Math.floor(x), j = Math.floor(y), a = i + width * j;
		const b = i + 1 === width ? a : a + 1, dy = j + 1 === height ? 0 : width;
		const s = x - i, t = y - j;
		// 工房と同じ順に縦横のマスクを補間する。閾値付近で丸め誤差により表面が消えるのを避ける。
		const left = relief[a] ? 255 : 0, lowerLeft = relief[a + dy] ? 255 : 0;
		const top = left + ((relief[b] ? 255 : 0) - left) * s;
		const bottom = lowerLeft + ((relief[b + dy] ? 255 : 0) - lowerLeft) * s;
		if (top + (bottom - top) * t < 128) return 0;
		const p = relief[a] ? (1 - s) * (1 - t) : 0, q = relief[b] ? s * (1 - t) : 0;
		const r = relief[a + dy] ? (1 - s) * t : 0, k = relief[b + dy] ? s * t : 0;
		const coverage = p + q + r + k;
		const value = (p * relief[a] + q * relief[b] + r * relief[a + dy] + k * relief[b + dy]) / coverage;
		return THICKNESS * (value + 23) / 100;
	};
}

type Sample = ReturnType<typeof sampler>;

// 工房で型の実寸を求めてから格子数を丸める順序を保つ。比を先に約分すると半端な値で1格子ずれる。
function playGrid(width: number, height: number, divisions: number, minimum: number) {
	const unit = SPAN / Math.max(width, height);
	const size = (pixels: number) => Math.max(minimum, Math.round(divisions * (pixels * unit) / SPAN));
	return { cols: size(width), rows: size(height) };
}

// 試遊時は鑑賞用の112分割とは別の表面を生成する。可視点が一つあれば周囲の三角形が最低一枚は残る。
function hasPlaySurface(width: number, height: number, sample: Sample) {
	const { cols, rows } = playGrid(width, height, 144, 8);
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			if (sample((i + 0.5) / cols, (j + 0.5) / rows)) return true;
		}
	}
	return false;
}

// 面積があっても、工房の物理格子の間にだけ線を残した型では遊べない。
function playable(width: number, height: number, sample: Sample) {
	const { cols, rows } = playGrid(width, height, 24, 3);
	let count = 0;
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			let active = 0;
			for (let x = -1; x <= 1; x++) {
				for (let y = -1; y <= 1; y++) {
					if (sample((i + 0.5) / cols + x * 0.32 / cols, (j + 0.5) / rows + y * 0.32 / rows)) active++;
				}
			}
			if (active >= 2 && ++count >= 4) return true;
		}
	}
	return false;
}

type Point = { x: number; y: number; z: number };
type Vertex = Point & { prev: number; next: number; distance: number; wall: number };

// 格子を三角形に分け、輪郭をまたぐ辺の中点で切る。外周と穴のどちらも同じ向きで壁を張れる。
function surface(width: number, height: number, sample: Sample) {
	const longest = Math.max(width, height);
	const nx = Math.max(8, Math.round(GRID * width / longest)), ny = Math.max(8, Math.round(GRID * height / longest));
	const dx = SPAN * width / longest / nx, dy = SPAN * height / longest / ny;
	const grid: Point[] = [];
	for (let j = -1; j <= ny; j++) {
		for (let i = -1; i <= nx; i++) {
			const z = i < 0 || j < 0 || i >= nx || j >= ny ? 0 : sample((i + 0.5) / nx, (j + 0.5) / ny);
			grid.push({ x: i, y: j, z });
		}
	}
	const ids = new Map<number, number>();
	const vertices: Vertex[] = [], faces: number[] = [], rim: number[] = [];

	function vertex(a: Point, b = a) {
		const x = a.x + b.x, y = a.y + b.y;
		const key = (y + 2) * (2 * nx + 3) + x + 2;
		const found = ids.get(key);
		if (found !== undefined) return found;
		const index = vertices.length;
		ids.set(key, index);
		vertices.push({
			x: (x + 1 - nx) * dx / 2, y: (ny - y - 1) * dy / 2, z: a.z,
			prev: -1, next: -1, distance: a === b ? 0.11 : 0, wall: -1,
		});
		return index;
	}

	function triangle(a: Point, b: Point, c: Point) {
		if (!a.z && !b.z && !c.z) return;
		if (a.z && b.z && c.z) {
			faces.push(vertex(a), vertex(b), vertex(c));
			return;
		}
		// 先頭は可視点、末尾は透明点に揃える。
		while (!a.z || c.z) [a, b, c] = [b, c, a];
		const i = vertex(a), from = b.z ? vertex(b, c) : vertex(a, b), to = vertex(a, c);
		if (b.z) faces.push(i, vertex(b), from);
		faces.push(i, from, to);
		vertices[from].next = to;
		vertices[to].prev = from;
		rim.push(from);
	}

	const stride = nx + 2;
	for (let j = 0; j <= ny; j++) {
		for (let i = 0; i <= nx; i++) {
			const k = i + stride * j;
			triangle(grid[k], grid[k + stride], grid[k + 1]);
			triangle(grid[k + 1], grid[k + stride], grid[k + stride + 1]);
		}
		if (rim.length > 3200) invalid();
	}
	if (!rim.length) invalid();

	// 近くにある別の輪郭とは混ぜず、同じ縁の隣接点だけを使って丸める。
	for (let pass = 0; pass < 4; pass++) {
		const smooth = rim.map(i => {
			const v = vertices[i], a = vertices[v.prev], b = vertices[v.next];
			return { x: 0.6 * v.x + 0.2 * (a.x + b.x), y: 0.6 * v.y + 0.2 * (a.y + b.y) };
		});
		rim.forEach((i, k) => Object.assign(vertices[i], smooth[k]));
	}
	// 面に沿って縁までの距離を近似する。角を落とす幅は最大 0.085。
	for (let pass = 0; pass < 4; pass++) {
		for (let i = 0; i < faces.length; i++) {
			const a = vertices[faces[i]], b = vertices[faces[i % 3 === 2 ? i - 2 : i + 1]];
			if (a.distance === b.distance) continue;
			const d = Math.hypot(a.x - b.x, a.y - b.y);
			a.distance = Math.min(a.distance, b.distance + d);
			b.distance = Math.min(b.distance, a.distance + d);
		}
	}
	return encode(vertices, faces, rim);
}

// 8 バイト/点。座標から UV を、三角形から法線を再計算できる。元の型や物理格子は含めない。
function encode(vertices: Vertex[], faces: number[], rim: number[]) {
	const n = vertices.length, count = 2 * n + (WALL_LAYERS - 1) * rim.length;
	if (count > 65535) invalid();
	const points = Buffer.alloc(count * 8);
	const indices = Buffer.alloc(2 * (2 * faces.length + 6 * WALL_LAYERS * rim.length));
	let side = 2 * n;

	function at(i: number, k: number) {
		if (k === 0) return n + i;
		if (k === WALL_LAYERS) return i;
		return vertices[i].wall + k - 1;
	}

	for (let i = 0; i < n; i++) {
		const v = vertices[i];
		if (v.next !== -1) {
			v.wall = side;
			side += WALL_LAYERS - 1;
		}
		const radius = Math.min(0.085, v.z * 0.18);
		const bevel = radius - Math.sqrt(radius ** 2 - Math.max(0, radius - v.distance) ** 2);
		const base = 0.55 * bevel;
		for (let k = 0; k <= WALL_LAYERS; k += v.next === -1 ? WALL_LAYERS : 1) {
			const offset = at(i, k) * 8;
			const z = base + (v.z - bevel - base) * k / WALL_LAYERS;
			points.writeInt16LE(Math.round(v.x * 10000), offset);
			points.writeInt16LE(Math.round(v.y * 10000), offset + 2);
			points.writeInt16LE(Math.round(z * 10000), offset + 4);
			points[offset + 6] = Math.round(255 * z / v.z);
			points[offset + 7] = Math.round(1000 * v.distance);
		}
	}
	let offset = 0;

	function triangle(a: number, b: number, c: number) {
		offset = indices.writeUInt16LE(a, offset);
		offset = indices.writeUInt16LE(b, offset);
		offset = indices.writeUInt16LE(c, offset);
	}

	for (let i = 0; i < faces.length; i += 3) {
		const a = faces[i], b = faces[i + 1], c = faces[i + 2];
		triangle(a, b, c);
		triangle(n + c, n + b, n + a);
	}
	for (const i of rim) {
		const j = vertices[i].next;
		for (let k = 0; k < WALL_LAYERS; k++) {
			triangle(at(i, k), at(j, k), at(i, k + 1));
			triangle(at(i, k + 1), at(j, k), at(j, k + 1));
		}
	}
	return { vertices: points.toString('base64'), indices: indices.toString('base64') };
}

export function bakeSponge(input: SpongeMold, access: SpongeAccess = 'view'): { thumbnail: SpongeImage; frame: SpongeFrame } {
	const { width, height } = input;
	const { pixels, relief } = decode(input);
	const sample = sampler(width, height, relief);
	if (!playable(width, height, sample)) invalid();
	if (access === 'play' && !hasPlaySurface(width, height, sample)) invalid();
	return {
		frame: { width, height, rgba: pixels.toString('base64'), ...surface(width, height, sample) },
		thumbnail: thumbnail(pixels, width, height),
	};
}
