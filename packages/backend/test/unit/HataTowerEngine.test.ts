/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { HATA_TOWER_SHAPES, HataTower, simulateHataTowerDrop } from 'misskey-bubble-game';
import type { HataTowerShape, HataTowerState } from 'misskey-bubble-game';

const area = (p: { x: number; y: number }[]) => Math.abs(p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a.x * b.y - b.x * a.y;
}, 0) / 2);

/** 試すたびに同じ順で引く乱数 */
function seeded(seed = 1) {
	let n = seed;
	return () => {
		n = (n * 16807) % 2147483647;
		return n / 2147483647;
	};
}

function box(name: string, w = 1, h = 1): HataTowerShape {
	const points = [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
	return { name, card: true, w, h, hasDeco: false, outlines: [points], parts: [points] };
}

function settle(tower: HataTower) {
	for (let i = 0; i < 2000; i++) {
		const result = tower.step();
		if (result) return result;
	}
	throw new Error('did not settle');
}

describe('つみつみハタキュの形の表', () => {
	test('絵の一覧と一致する', () => {
		const files = readdirSync(new URL('../../../frontend/assets/hatakyu/', import.meta.url))
			.filter(name => name.endsWith('.png')).map(name => name.slice(0, -4)).sort();
		expect(HATA_TOWER_SHAPES.map(s => s.name).sort()).toEqual(files);
		expect(files).toHaveLength(61);
	});

	test('どの駒も部品と面積があり、写真の札は 2 つだけ', () => {
		for (const shape of HATA_TOWER_SHAPES) {
			expect(shape.parts.every(p => p.length >= 3), shape.name).toBe(true);
			expect(shape.parts.reduce((s, p) => s + area(p), 0), shape.name).toBeGreaterThan(0.03);
			expect(shape.outlines.length, shape.name).toBeGreaterThan(0);
		}
		expect(HATA_TOWER_SHAPES.filter(s => s.card).map(s => s.name).sort()).toEqual(['chef-cooking-tall', 'sleeping']);
	});
});

describe('つみつみハタキュの塔', () => {
	test('袋から 61 種が 1 回ずつ出る', () => {
		const tower = new HataTower({ random: seeded() });
		const names = new Set<string>();
		for (let i = 0; i < 61; i++) {
			names.add(tower.queue[0]);
			tower.drop(160, 0);
			settle(tower);
		}
		expect(names.size).toBe(61);
	});

	test('渡した形だけで遊べ、知らない形の状態は断る', () => {
		const shapes = [box('a'), box('b')];
		const tower = new HataTower({ random: seeded(), shapes });
		expect(new Set(tower.queue)).toEqual(new Set(['a', 'b']));
		const state = tower.serialize();
		expect(() => new HataTower({ state, shapes: [box('a')] })).toThrow();
	});

	test('落下中は次を落とせない', () => {
		const tower = new HataTower({ random: seeded() });
		expect(tower.drop(0, 0)).not.toBeNull();
		expect(tower.busy).toBe(true);
		expect(tower.drop(0, 0)).toBeNull();
		expect(() => tower.serialize()).toThrow();
		settle(tower);
		expect(tower.placed).toBe(1);
		expect(tower.busy).toBe(false);
	});

	test('台の外に落とすと落ちた数が増え、駒が残らない', () => {
		const tower = new HataTower({ random: seeded(), shapes: [box('a', 0.5, 0.5)] });
		tower.drop(160, 0);
		expect(settle(tower).lost).toBe(1);
		expect(tower.fallen).toBe(1);
		expect(tower.items).toHaveLength(0);
		expect(tower.height).toBe(0);
	});

	test('四角を 2 つ積むと、その高さになる', () => {
		const tower = new HataTower({ random: seeded(), shapes: [box('a')] });
		for (let i = 0; i < 2; i++) {
			tower.drop(0, 0);
			expect(settle(tower).lost).toBe(0);
		}
		expect(tower.height).toBeGreaterThan(74);
		expect(tower.height).toBeLessThan(78);
		expect(tower.best).toBe(tower.height);
	});

	test('保存して戻しても同じ状態になる', () => {
		const tower = new HataTower({ random: seeded(), shapes: [box('a'), box('b', 1, 0.5)] });
		for (let i = 0; i < 3; i++) {
			tower.drop(0, 0);
			settle(tower);
		}
		const state = tower.serialize();
		expect(state.pieces).toHaveLength(3);
		const restored = new HataTower({ state: JSON.parse(JSON.stringify(state)), shapes: [box('a'), box('b', 1, 0.5)] });
		expect(restored.serialize()).toEqual(state);
	});
});

describe('つみつみハタキュの 1 手の計算', () => {
	test('記録の最後が、返した状態と一致する', async () => {
		let state = new HataTower({ random: seeded(7) }).serialize();
		for (const x of [-20, 30, 0]) {
			const before = JSON.stringify(state);
			const drop = await simulateHataTowerDrop(state, x, 0, { random: seeded(3) });
			expect(JSON.stringify(state)).toBe(before);
			const last = new Map(state.pieces.map(p => [p.id, [p.x, p.y, p.angle]]));
			for (const frame of drop.frames) {
				for (const [id, px, py, angle] of frame.moved) last.set(id, [px, py, angle]);
				for (const id of frame.removed) last.delete(id);
			}
			expect([...last.keys()].sort()).toEqual(drop.state.pieces.map(p => p.id).sort());
			for (const piece of drop.state.pieces) {
				const [px, py, angle] = last.get(piece.id)!;
				expect(Math.abs(px - piece.x)).toBeLessThanOrEqual(0.1);
				expect(Math.abs(py - piece.y)).toBeLessThanOrEqual(0.1);
				expect(Math.abs(angle - piece.angle)).toBeLessThanOrEqual(0.01);
			}
			expect(drop.frames[0].t).toBe(0);
			expect(drop.frames[1].t - drop.frames[0].t).toBeCloseTo(66.7, 0);
			expect(drop.durationMs).toBeLessThanOrEqual(8000);
			state = drop.state;
		}
	});

	test('一度に崩れた数を数える', async () => {
		const shapes = [box('a')];
		const base = new HataTower({ random: seeded(), shapes }).serialize();
		// 台（幅 210）の両端に、重心が台の外にある駒を置く
		const state: HataTowerState = { ...base, nextId: 3, placed: 2, pieces: [
			{ id: 1, shape: 'a', x: -145, y: -48, angle: 0 }, { id: 2, shape: 'a', x: 145, y: -48, angle: 0 },
		] };
		const drop = await simulateHataTowerDrop(state, 0, 0, { shapes, random: seeded() });
		expect(drop.lost).toBe(2);
		expect(drop.state.fallen).toBe(2);
		expect(drop.state.pieces).toHaveLength(1);
	});

	test('ゆっくり傾いている駒があるうちは、落ち着いたとみなさない', async () => {
		const shapes = [box('a')];
		const base = new HataTower({ random: seeded(), shapes }).serialize();
		const state: HataTowerState = { ...base, nextId: 2, placed: 1, pieces: [{ id: 1, shape: 'a', x: 125, y: -48, angle: 0 }] };
		const drop = await simulateHataTowerDrop(state, -60, 0, { shapes, random: seeded() });
		expect(drop.lost).toBe(1);
	});

	test('長い計算の間に、ほかの処理へ順番を譲る', async () => {
		let pauses = 0;
		await simulateHataTowerDrop(new HataTower({ random: seeded() }).serialize(), 0, 0, { random: seeded(), pause: async () => { pauses++; }, sliceMs: 0 });
		expect(pauses).toBeGreaterThan(10);
	});
});
