/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataTowerPoint } from './types.js';

// 絵の輪郭を読み取り、凸な部品の集まりにする。形の表を作るスクリプトから Node で直接読むので、値の import を足さない

const cross = (a: HataTowerPoint, b: HataTowerPoint, c: HataTowerPoint) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function signedArea(points: HataTowerPoint[]): number {
	return points.reduce((sum, a, i) => {
		const b = points[(i + 1) % points.length];
		return sum + a.x * b.y - b.x * a.y;
	}, 0) / 2;
}

/** つながった画素のかたまりに分ける。大きい順 */
export function findIslands(mask: Uint8Array, size: number): { labels: Int32Array; islands: { id: number; pixels: number }[] } {
	const labels = new Int32Array(size * size);
	const islands: { id: number; pixels: number }[] = [];
	for (let start = 0; start < size * size; start++) {
		if (!mask[start] || labels[start]) continue;
		const id = islands.length + 1;
		const stack = [start];
		labels[start] = id;
		let pixels = 0;
		while (stack.length > 0) {
			const c = stack.pop()!;
			const x = c % size;
			pixels++;
			for (const d of [x > 0 ? c - 1 : -1, x < size - 1 ? c + 1 : -1, c - size, c + size]) {
				if (d >= 0 && d < size * size && mask[d] && !labels[d]) {
					labels[d] = id;
					stack.push(d);
				}
			}
		}
		islands.push({ id, pixels });
	}
	return { labels, islands: islands.sort((a, b) => b.pixels - a.pixels) };
}

/** 画素の境目を一周たどる（外側だけ） */
function trace(on: (x: number, y: number) => boolean, size: number): HataTowerPoint[] {
	let start = 0;
	while (start < size * size && !on(start % size, Math.floor(start / size))) start++;
	const sx = start % size;
	const sy = Math.floor(start / size);
	const points: HataTowerPoint[] = [];
	// 向きは 0 右・1 下・2 左・3 上。進む向きの右手側が中
	const dx = [1, 0, -1, 0];
	const dy = [0, 1, 0, -1];
	const right = [[0, 0], [-1, 0], [-1, -1], [0, -1]];
	const left = [[0, -1], [0, 0], [-1, 0], [-1, -1]];
	let x = sx;
	let y = sy;
	let d = 0;
	do {
		points.push({ x, y });
		x += dx[d];
		y += dy[d];
		if (on(x + left[d][0], y + left[d][1])) d = (d + 3) % 4;
		else if (!on(x + right[d][0], y + right[d][1])) d = (d + 1) % 4;
	} while ((x !== sx || y !== sy) && points.length < size * size * 2);
	return points;
}

function rdp(points: HataTowerPoint[], tolerance: number): HataTowerPoint[] {
	if (points.length < 3) return points;
	const a = points[0];
	const b = points[points.length - 1];
	const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
	let max = 0;
	let at = 0;
	for (let i = 1; i < points.length - 1; i++) {
		const distance = Math.abs(cross(a, b, points[i])) / length;
		if (distance > max) {
			max = distance;
			at = i;
		}
	}
	if (max <= tolerance) return [a, b];
	return [...rdp(points.slice(0, at + 1), tolerance).slice(0, -1), ...rdp(points.slice(at), tolerance)];
}

function simplify(points: HataTowerPoint[], tolerance: number): HataTowerPoint[] {
	let far = 0;
	let max = 0;
	points.forEach((p, i) => {
		const distance = Math.hypot(p.x - points[0].x, p.y - points[0].y);
		if (distance > max) {
			max = distance;
			far = i;
		}
	});
	return [
		...rdp(points.slice(0, far + 1), tolerance).slice(0, -1),
		...rdp([...points.slice(far), points[0]], tolerance).slice(0, -1),
	];
}

function triangulate(polygon: HataTowerPoint[]): HataTowerPoint[][] {
	const p = signedArea(polygon) < 0 ? polygon.toReversed() : polygon.slice();
	const triangles: HataTowerPoint[][] = [];
	const inside = (t: HataTowerPoint, a: HataTowerPoint, b: HataTowerPoint, c: HataTowerPoint) => cross(a, b, t) >= 0 && cross(b, c, t) >= 0 && cross(c, a, t) >= 0;
	while (p.length > 3) {
		let cut = -1;
		let best = -1;
		for (let i = 0; i < p.length; i++) {
			const a = p[(i + p.length - 1) % p.length];
			const b = p[i];
			const c = p[(i + 1) % p.length];
			const k = cross(a, b, c);
			if (Math.abs(k) <= 1e-6) {
				cut = i;
				break;
			}
			if (k < 0 || p.some(t => t !== a && t !== b && t !== c && inside(t, a, b, c))) continue;
			const quality = k / (Math.hypot(a.x - c.x, a.y - c.y) ** 2 + 1);
			if (quality > best) {
				best = quality;
				cut = i;
			}
		}
		if (cut < 0) break;
		const a = p[(cut + p.length - 1) % p.length];
		const b = p[cut];
		const c = p[(cut + 1) % p.length];
		if (cross(a, b, c) > 1e-6) triangles.push([a, b, c]);
		p.splice(cut, 1);
	}
	if (p.length === 3) triangles.push(p);
	return triangles;
}

/** a と b が辺を 1 つ共有していて、つないでも凸ならつないだ形を返す */
function joinConvex(a: HataTowerPoint[], b: HataTowerPoint[]): HataTowerPoint[] | null {
	for (let u = 0; u < a.length; u++) {
		const v = b.indexOf(a[(u + 1) % a.length]);
		if (v < 0 || b[(v + 1) % b.length] !== a[u]) continue;
		const joined: HataTowerPoint[] = [];
		for (let k = 1; k <= a.length; k++) joined.push(a[(u + k) % a.length]);
		for (let k = 2; k < b.length; k++) joined.push(b[(v + k) % b.length]);
		const convex = joined.every((q, k) => cross(joined[(k + joined.length - 1) % joined.length], q, joined[(k + 1) % joined.length]) >= -0.5);
		if (convex) return joined;
	}
	return null;
}

function convexParts(polygon: HataTowerPoint[]): HataTowerPoint[][] {
	const parts = triangulate(polygon);
	for (let i = 0; i < parts.length; i++) {
		for (let j = i + 1; j < parts.length; j++) {
			const joined = joinConvex(parts[i], parts[j]);
			if (joined == null) continue;
			parts[i] = joined;
			parts.splice(j, 1);
			// つないだ形で、最初から相手を探し直す
			i = -1;
			break;
		}
	}
	return parts.filter(p => Math.abs(signedArea(p)) > 2);
}

/** 選んだかたまりの輪郭と部品。座標は画像の中心が 0、一辺が 1 */
export function shapeFromIslands(labels: Int32Array, size: number, ids: number[], tolerance = 1.7): { outlines: HataTowerPoint[][]; parts: HataTowerPoint[][] } {
	const normalize = (p: HataTowerPoint) => ({
		x: Math.round((p.x / size - 0.5) * 10000) / 10000,
		y: Math.round((p.y / size - 0.5) * 10000) / 10000,
	});
	const outlines: HataTowerPoint[][] = [];
	const parts: HataTowerPoint[][] = [];
	for (const id of ids) {
		const outline = simplify(trace((x, y) => x >= 0 && y >= 0 && x < size && y < size && labels[y * size + x] === id, size), tolerance);
		outlines.push(outline.map(normalize));
		parts.push(...convexParts(outline).map(part => part.map(normalize)));
	}
	return { outlines, parts };
}

/** 塗られた所の形。いちばん大きいかたまりの minIslandRatio 以上の大きさのかたまりを、体に含める */
export function shapeFromMask(mask: Uint8Array, size: number, opts: { minIslandRatio?: number; maxParts?: number } = {}): { outlines: HataTowerPoint[][]; parts: HataTowerPoint[][]; area: number } {
	const { minIslandRatio = 0.05, maxParts = Infinity } = opts;
	const { labels, islands } = findIslands(mask, size);
	const body = islands.filter(i => i.pixels >= islands[0].pixels * minIslandRatio);
	const ids = body.map(i => i.id);
	let tolerance = 1.7;
	let shape = shapeFromIslands(labels, size, ids, tolerance);
	// 部品が多いほど塔の計算が重い。収まるまで粗くする
	while (shape.parts.length > maxParts && tolerance < size / 8) {
		tolerance *= 1.4;
		shape = shapeFromIslands(labels, size, ids, tolerance);
	}
	return { ...shape, area: body.reduce((sum, i) => sum + i.pixels, 0) / (size * size) };
}
