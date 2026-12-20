// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from 'vitest';
import { packMold, playMold, stillFrame } from './gallery-frame.js';
import { makeMold } from './mold.js';
import { ownPhoto } from './editor.js';

const encode = (bytes) => globalThis.btoa(String.fromCharCode(...bytes));
const decode = (text) => Uint8Array.from(globalThis.atob(text), c => c.charCodeAt(0));

test('384まで縮小してから量子化。消した色や透明な画素の色・高さ・私物を含めない', () => {
	const width = 768, height = 64;
	const pixels = new Uint8Array(4 * width * height);
	const m = makeMold({ width, height, pixels, radius: 0, title: 'private', tag: new Uint8Array(width * height) });
	for (let i = 0; i < width * height; i++) pixels.set([120, 10, 30, 255], 4 * i);
	for (const i of [0, width + 1, 2, 3, width + 2, width + 3]) {
		pixels.set([255, 255, 255, 255], 4 * i);
		m.mask[i] = 0;
		m.relief[i] = 2;
	}
	pixels.set([226, 226, 226, 0], 4 * 4);
	m.relief[width] = 1.5;
	const value = packMold(m);
	expect(Object.keys(value).sort()).toEqual(['data', 'height', 'width']);
	expect(value.width).toBe(384);
	expect(value.height).toBe(32);
	expect([...decode(value.data).slice(0, 12)]).toEqual([120, 10, 30, 102, 0, 0, 0, 0, 120, 10, 30, 77]);
	expect(pixels[0]).toBe(255);
	const copy = playMold(value);
	expect(copy.relief[0]).toBeCloseTo(1.25);
	expect(copy.mask[1]).toBe(0);
	expect(copy.pixels[3]).toBe(255);
	expect(copy.thickness).toBe(0.87);
	expect(copy.span).toBe(4.4);
	expect(ownPhoto(copy)).toBeNull();
});

test('輪郭が細すぎる・空・複雑すぎる型の公開を止める', () => {
	const width = 384, height = 384;
	const pixels = new Uint8Array(4 * width * height).fill(255);
	const mold = makeMold({ width, height, pixels });
	for (const f of [() => 0, i => i < 300 ? 255 : 0, i => i % 2 ? 255 : 0]) {
		mold.mask = Uint8Array.from(mold.mask, (_, i) => f(i));
		expect(() => packMold(mold)).toThrow();
	}
});

test('鑑賞は静的な頂点・面と絵柄のみ。符号付きの座標、法線、上下のUV、距離を復元する', () => {
	const points = new Uint8Array(24);
	const writer = new DataView(points.buffer);
	writer.setInt16(0, -22000, true);
	writer.setInt16(8, 22000, true);
	writer.setInt16(18, 22000, true);
	writer.setInt16(20, 8700, true);
	points[22] = 255;
	points[23] = 110;
	const input = { width: 4, height: 4, vertices: encode(points), indices: encode([0, 0, 1, 0, 2, 0]), rgba: encode(new Uint8Array(64).fill(255)) };
	const world = stillFrame(input);
	expect(world.step).toBeUndefined();
	expect(world.mold.relief).toBeUndefined();
	expect(world.mold.mask[0]).toBe(255);
	const s = world.staticSurface;
	expect([...s.index]).toEqual([0, 1, 2]);
	expect(s.position[0]).toBeCloseTo(-2.2);
	expect(s.position[8]).toBeCloseTo(0.87);
	expect(s.uv[0]).toBeCloseTo(0);
	expect(s.uv[2]).toBeCloseTo(1);
	expect(s.uv[5]).toBeCloseTo(0);
	expect(s.material[6]).toBe(1);
	expect(s.material[8]).toBeCloseTo(0.11);
	expect(s.normal[2]).toBeGreaterThan(0.8);
	expect(s.state.every(x => !x)).toBe(true);
	expect(() => stillFrame({ ...input, indices: encode([0, 0, 1, 0, 3, 0]) })).toThrow();
	expect(() => stillFrame({ ...input, width: 385 })).toThrow();
	expect(() => stillFrame({ ...input, rgba: 'bad' })).toThrow();
});
