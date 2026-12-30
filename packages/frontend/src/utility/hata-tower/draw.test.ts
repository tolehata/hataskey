/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HATA_TOWER, HataTower } from 'misskey-bubble-game';
import { DecoFader, drawTower, isNightSky, skyColor } from './draw.js';
import type { TowerView } from './draw.js';

test.each([
	[0, [191, 224, 238]], [120, [150, 203, 236]], [260, [243, 190, 140]], [420, [38, 58, 110]], [700, [16, 24, 54]], [9999, [16, 24, 54]], [60, [171, 214, 237]],
])('高さ %i cm の空の色', (height, color) => {
	expect(skyColor(height)).toEqual(color);
});

test('字を白くするのは、空が暗くなってから', () => {
	expect([isNightSky(300), isNightSky(340)]).toEqual([false, true]);
});

describe('飾りの消え方', () => {
	const piece = (id: number, y: number) => ({ id, shape: 'a', x: 0, y, angle: 0 });

	test('落ちている間は見え、着地すると消える。初めから積まれている駒には出ない', () => {
		const fader = new DecoFader();
		fader.update([piece(1, 0)], null, 16);
		expect(fader.opacity(1)).toBe(0);
		let y = -200;
		for (let i = 0; i < 20; i++) expect(fader.update([piece(1, 0), piece(2, y += 8)], 2, 16)).toBe(false);
		expect(fader.opacity(2)).toBe(1);
		const landings = Array.from({ length: 60 }, () => fader.update([piece(1, 0), piece(2, y)], 2, 16));
		expect(landings.filter(Boolean)).toHaveLength(1);
		expect(fader.opacity(2)).toBe(0);
	});

	// 描画の間隔。揺れる場合と、塔の 1 歩より短い場合も含む
	test.each([[[16.7]], [[33.3]], [[50]], [[6.9]], [[4.2]], [[9, 24]]])('実際の塔で、台に届いたときに一度だけ着地を知らせる（%j ms）', intervals => {
		for (let n = 0; n < 12; n++) {
			const tower = new HataTower();
			const fader = new DecoFader();
			const { id } = tower.drop(0, 0)!;
			const landings: number[] = [];
			let rest = 0;
			let time = 0;
			for (let i = 0; time < 1500; i++) {
				const dt = intervals[i % intervals.length];
				time += dt;
				for (rest += dt; rest >= HATA_TOWER.STEP_MS; rest -= HATA_TOWER.STEP_MS) tower.step();
				if (fader.update(tower.pieces, id, dt)) landings.push(time);
			}
			expect(landings).toHaveLength(1);
			expect(landings[0]).toBeGreaterThan(350);
			expect(landings[0]).toBeLessThan(900);
		}
	});
});

test('駒の絵を、重心からずらした所に、角度を付けて描く', () => {
	const calls: [string, ...unknown[]][] = [];
	const ctx = new Proxy({}, { get: (_, name) => (...args: unknown[]) => { calls.push([String(name), ...args]); }, set: () => true }) as CanvasRenderingContext2D;
	const main = {} as CanvasImageSource;
	const view: TowerView = {
		width: 400, height: 620, centerY: -100, zoom: 1, best: 80, bestLabel: '最高記録', aim: null,
		pieces: [{ id: 1, shape: 'waving', x: 10, y: -50, angle: 0.5 }],
		sprite: vi.fn(() => ({ main, deco: null })), deco: () => 0,
	};
	drawTower(ctx, view);
	expect(calls).toContainEqual(['translate', 10, -50]);
	expect(calls).toContainEqual(['rotate', 0.5]);
	expect(calls).toContainEqual(['drawImage', main, -48, -48, 96, 96]);
	expect(calls.some(([name, text]) => name === 'fillText' && text === '最高記録')).toBe(true);
	expect(calls.some(([name, text]) => name === 'fillText' && text === '50 cm')).toBe(true);
});

test('「次」の札に重なる高さの目盛りは描かない', () => {
	const texts: string[] = [];
	const ctx = new Proxy({}, { get: (_, name) => (text: string) => { if (name === 'fillText') texts.push(text); }, set: () => true }) as CanvasRenderingContext2D;
	const view = { width: 400, height: 620, centerY: -100, zoom: 1, best: null, bestLabel: '', aim: null, pieces: [], sprite: () => null, deco: () => 0 };
	drawTower(ctx, view);
	const all = [...texts];
	texts.length = 0;
	drawTower(ctx, { ...view, markTop: 200 });
	expect(all).toEqual(['50 cm', '100 cm', '150 cm']);
	expect(texts).toEqual(['50 cm']);
});
