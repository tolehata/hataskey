/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { bakeSponge } from '@/core/hata-sponge-frame.js';

function mold(width = 24, height = 16, level = (x: number, y: number) => 77) {
	const pixels = Buffer.alloc(width * height * 4);
	for (let i = 0; i < width * height; i++) {
		const z = level(i % width, Math.floor(i / width));
		if (z) pixels.set([23, 128, 195, z], i * 4);
	}
	return { width, height, data: pixels.toString('base64') };
}

describe('公開用の型を検査し、見える部分だけを焼き付ける', () => {
	test('標準のパディングと画素数、寸法、透明部の色と厚みの範囲を厳密に検査する', () => {
		const valid = mold(7, 7);
		const hidden = Buffer.from(valid.data, 'base64');
		hidden[3] = 0;
		for (const input of [
			{ ...valid, width: 6 }, { ...valid, height: 7.1 }, mold(385, 32), mold(32, 385), mold(3, 20), mold(65, 4),
			{ ...valid, data: valid.data + ' ' }, { ...valid, data: valid.data.replace('=', '?') },
			{ ...valid, data: valid.data.slice(0, -3) + 'R==' },
			{ ...valid, data: hidden.toString('base64') }, mold(8, 8, () => 198), mold(8, 8, () => 255),
		]) expect(() => bakeSponge(input)).toThrowError(expect.objectContaining({ code: 'SPONGE_INVALID_MOLD' }));
	});

	test('空、一部の点だけ、複雑すぎる輪郭、物理格子の間だけを埋めた型を断る', () => {
		for (const input of [
			mold(8, 8, () => 0), mold(200, 180, x => x === 0 ? 77 : 0),
			mold(384, 384, (x, y) => (x + y) % 2 ? 77 : 0),
			mold(240, 240, x => x % 10 < 1 ? 77 : 0),
		]) expect(() => bakeSponge(input)).toThrowError(expect.objectContaining({ code: 'SPONGE_INVALID_MOLD' }));
	});

	test('鑑賞の格子に写っても試遊の144分割で消える縞は遊ぶ型として受け付けない', () => {
		const stripes = mold(384, 24, x => x % 16 === 7 || x % 16 === 8 ? 77 : 0);
		// 実寸を経由して丸めると縦は22分割。単純な 144 × 40 / 256 の四捨五入では23分割になり、誤って18行目が写る。
		const row = mold(256, 40, (x, y) => y === 18 ? 77 : 0);
		for (const input of [stripes, row]) {
			expect(bakeSponge(input, 'view').frame.indices.length).toBeGreaterThan(0);
			expect(() => bakeSponge(input, 'play')).toThrowError(expect.objectContaining({ code: 'SPONGE_INVALID_MOLD' }));
		}
		const wider = mold(384, 24, x => x % 16 >= 6 && x % 16 <= 9 ? 77 : 0);
		expect(bakeSponge(wider, 'play').frame.indices.length).toBeGreaterThan(0);
	});

	test('透明画素は透明のまま、色と凹凸を分離し、一覧用の画素数を制限する', () => {
		const input = mold(384, 384, x => x < 192 ? 0 : 197);
		const { frame, thumbnail } = bakeSponge(input);
		expect(Object.keys(frame).sort()).toEqual(['height', 'indices', 'rgba', 'vertices', 'width']);
		for (const image of [frame, thumbnail]) {
			const pixels = Buffer.from(image.rgba, 'base64');
			expect(pixels.length).toBe(image.width * image.height * 4);
			expect([...pixels.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
			expect([...pixels.subarray(-4)]).toEqual([23, 128, 195, 255]);
		}
		expect(thumbnail.width).toBeLessThanOrEqual(80);
		expect(JSON.stringify(frame).length).toBeLessThan(2400000);
	});

	test('丸い外周と貫通穴を側面でつなぎ、裏を平らに閉じる。辺の両側で向きが逆になる', () => {
		const { frame } = bakeSponge(mold(80, 80, (x, y) => {
			const radius = Math.hypot(x - 39.5, y - 39.5);
			return radius < 12 || radius > 39 ? 0 : x < 40 ? 77 : 197;
		}));
		const vertices = Buffer.from(frame.vertices, 'base64');
		const indices = Buffer.from(frame.indices, 'base64');
		const count = vertices.length / 8;
		expect(count).toBeGreaterThan(1000);
		expect(count).toBeLessThan(65536);
		expect(indices.length % 6).toBe(0);
		const edges = new Set<number>();
		let highest = 0, normal = 0, rim = 0, side = 0, back = 0;
		for (let i = 0; i < count; i++) {
			const x = vertices.readInt16LE(i * 8) / 10000, y = vertices.readInt16LE(i * 8 + 2) / 10000;
			const z = vertices.readInt16LE(i * 8 + 4) / 10000;
			const t = vertices[i * 8 + 6], distance = vertices[i * 8 + 7];
			if (Math.hypot(x, y) < 0.5 || z < 0) throw new Error('Unexpected vertex');
			if (z === 0) back++;
			if (z === 0.87) normal++;
			if (distance === 0 && t < 255 && t > 0) side++;
			if (distance > 0 && distance < 85 && z > 0 && z < 0.87) rim++;
			highest = Math.max(highest, z);
		}
		expect(highest).toBeCloseTo(0.87 * 2.2, 3);
		for (const n of [normal, side, back, rim]) expect(n).toBeGreaterThan(10);
		for (let i = 0; i < indices.length; i += 6) {
			for (let j = 0; j < 3; j++) {
				const a = indices.readUInt16LE(i + 2 * j), b = indices.readUInt16LE(i + 2 * ((j + 1) % 3));
				if (a === b || a >= count || b >= count || edges.has(a * count + b)) throw new Error('Invalid edge');
				edges.add(a * count + b);
			}
		}
		expect(edges.size).toBeGreaterThan(0);
		for (const edge of edges) {
			if (!edges.has((edge % count) * count + Math.floor(edge / count))) throw new Error('Open mesh');
		}
	});

	test('許可する最小・最大寸法と縦横比で、最薄から最大まで扱える', () => {
		for (const input of [mold(4, 4, () => 1), mold(64, 4), mold(24, 384), mold(384, 384)]) {
			const { frame } = bakeSponge(input);
			expect(frame.indices.length).toBeGreaterThan(0);
			expect(frame.vertices.length).toBeLessThan(65536 * 8 * 4 / 3);
		}
	});
});
