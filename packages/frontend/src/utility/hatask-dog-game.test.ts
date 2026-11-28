/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HATASK_DOG_GAME, dogGameAllowed, dogRingColors, dogSpeed, displayKmh, glidePath, glidePoint, isCaught, isTargetHit, nextDogGameRecord, nextScatter, pickTarget, readDogGameRecord, saveDogGameRecord, stepDog } from '@/utility/hatask-dog-game.js';

// 旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md): Hatask の犬の隠しゲームの計算
describe('犬の隠しゲームの計算', () => {
	test('速さは 0 秒で 120、40 秒で 2400（マッハ）。ずっと増え続け、マッハのあとはさらに速い', () => {
		expect(dogSpeed(0)).toBe(120);
		expect(dogSpeed(40)).toBe(2400);
		for (let t = 0; t < 50; t += 0.5) expect(dogSpeed(t + 0.5)).toBeGreaterThan(dogSpeed(t));
		expect(dogSpeed(41)).toBeGreaterThan(2400 * 1.5);
	});

	test('メーターの時速：マッハの速さで 1225km', () => {
		expect(displayKmh(2400)).toBe(1225);
		expect(displayKmh(120)).toBe(61);
	});

	test('犬は矢印へ進み、行き過ぎない', () => {
		expect(stepDog({ x: 0, y: 0 }, { x: 100, y: 0 }, 120, 0.5)).toEqual({ x: 60, y: 0 });
		expect(stepDog({ x: 0, y: 0 }, { x: 10, y: 0 }, 120, 1)).toEqual({ x: 10, y: 0 });
	});

	test('捕まる：28px より近い', () => {
		expect(isCaught({ x: 0, y: 0 }, { x: 27, y: 0 })).toBe(true);
		expect(isCaught({ x: 0, y: 0 }, { x: 29, y: 0 })).toBe(false);
	});

	test('目標：大きさ 24〜200・画面に全部見える・犬から 240 以上・前と同じでない。候補が無ければ null', () => {
		const el = (id: string) => ({ id }) as unknown as Element;
		const a = el('a'), b = el('b'), small = el('s'), off = el('o'), near = el('n');
		const vp = { width: 1440, height: 900 };
		const list = [
			{ el: small, rect: { left: 900, top: 100, width: 20, height: 20 } },
			{ el: off, rect: { left: 1430, top: 100, width: 40, height: 40 } },
			{ el: near, rect: { left: 100, top: 100, width: 40, height: 40 } },
			{ el: a, rect: { left: 900, top: 500, width: 40, height: 40 } },
			{ el: b, rect: { left: 1000, top: 600, width: 40, height: 40 } },
		];
		expect(pickTarget(list, { x: 120, y: 120 }, vp, null, () => 0)).toBe(a);
		expect(pickTarget(list, { x: 120, y: 120 }, vp, a, () => 0)).toBe(b);
		expect(pickTarget([], { x: 0, y: 0 }, vp, null)).toBeNull();
	});

	test('犬から 240 以上の候補が無ければ、いちばん遠いものを選ぶ', () => {
		const el = (id: string) => ({ id }) as unknown as Element;
		const a = el('a'), b = el('b');
		const list = [
			{ el: a, rect: { left: 100, top: 100, width: 40, height: 40 } },
			{ el: b, rect: { left: 200, top: 100, width: 40, height: 40 } },
		];
		expect(pickTarget(list, { x: 120, y: 120 }, { width: 1440, height: 900 }, null, () => 0)).toBe(b);
	});

	test('押した判定は少し広め（8px）', () => {
		const r = { left: 100, top: 100, width: 40, height: 40 };
		expect(isTargetHit(r, { x: 96, y: 120 })).toBe(true);
		expect(isTargetHit(r, { x: 90, y: 120 })).toBe(false);
	});

	test('散らかしは上限まで（ふだん ±1.5°/8px、マッハ後 ±5°/24px）', () => {
		let s = { deg: 0, x: 0, y: 0 };
		for (let i = 0; i < 200; i++) s = nextScatter(s, false, () => 1);
		expect(Math.abs(s.deg)).toBeLessThanOrEqual(1.5);
		expect(Math.abs(s.x)).toBeLessThanOrEqual(8);
		for (let i = 0; i < 200; i++) s = nextScatter(s, true, () => 1);
		expect(Math.abs(s.deg)).toBeLessThanOrEqual(5);
		expect(Math.abs(s.x)).toBeLessThanOrEqual(24);
		expect(Math.abs(s.deg)).toBeGreaterThan(1.5);
	});

	test('自己ベストは下がらない・マッハは一度届けば残る・回数は増える', () => {
		expect(nextDogGameRecord(null, 7, false)).toEqual({ best: 7, machReached: false, plays: 1 });
		expect(nextDogGameRecord({ best: 23, machReached: true, plays: 4 }, 5, false)).toEqual({ best: 23, machReached: true, plays: 5 });
	});

	test('遊べるか：PC でなければ ignore、動きを減らすなら refuse', () => {
		expect(dogGameAllowed({ finePointer: false, reducedMotion: false, animation: true })).toBe('ignore');
		expect(dogGameAllowed({ finePointer: true, reducedMotion: true, animation: true })).toBe('refuse');
		expect(dogGameAllowed({ finePointer: true, reducedMotion: false, animation: false })).toBe('refuse');
		expect(dogGameAllowed({ finePointer: true, reducedMotion: false, animation: true })).toBe('play');
	});

	test('自己ベストの読み書きは client/hatask の dogGame。形が崩れていれば null', async () => {
		const api = vi.fn(async (endpoint: string) => endpoint === 'i/registry/get' ? { best: 3, machReached: false, plays: 2 } : undefined);
		expect(await readDogGameRecord(api as never)).toEqual({ best: 3, machReached: false, plays: 2 });
		expect(api).toHaveBeenCalledWith('i/registry/get', { scope: ['client', 'hatask'], key: 'dogGame' });
		await saveDogGameRecord(api as never, { best: 4, machReached: true, plays: 3 });
		expect(api).toHaveBeenLastCalledWith('i/registry/set', { scope: ['client', 'hatask'], key: 'dogGame', value: { best: 4, machReached: true, plays: 3 } });
		api.mockResolvedValueOnce({ best: 'x' } as never);
		expect(await readDogGameRecord(api as never)).toBeNull();
		api.mockRejectedValueOnce(new Error('NO_SUCH_KEY'));
		expect(await readDogGameRecord(api as never)).toBeNull();
	});
});

// 旗鯖fork(2026-11-27 利用者の指摘): 押すボタンの枠は補色、次のボタンへはなめらかな軌跡で移る
describe('犬の隠しゲームの目印', () => {
	test('目印の色はアクセントの補色（色相を 180° 回す）。暗すぎ・薄すぎは見える明るさと鮮やかさに寄せる', () => {
		expect(dogRingColors('rgb(255, 0, 0)').ring).toBe('rgb(0, 255, 255)');
		expect(dogRingColors('#00f').ring).toBe('rgb(255, 255, 0)');
		expect(dogRingColors('rgb(255 0 0)').ring).toBe('rgb(0, 255, 255)');
		expect(dogRingColors('color(srgb 0 0 1)').ring).toBe('rgb(255, 255, 0)');
		// ラテのアクセント（茶）→ 青。明るさは 45% まで上げ、鮮やかさは 60% まで上げる
		expect(dogRingColors('#8A5A3B').ring).toBe('rgb(46, 130, 184)');
		// 暗い赤 → 明るさ 45% の青緑
		expect(dogRingColors('rgb(40, 0, 0)').ring).toBe('rgb(0, 230, 230)');
	});

	test('灰色（色相が無い）・読めない色は決まった金色。文字の色は目印の上で読みやすい方', () => {
		expect(dogRingColors('#808080').ring).toBe(HATASK_DOG_GAME.ringFallback);
		expect(dogRingColors('var(--hl-accent)').ring).toBe(HATASK_DOG_GAME.ringFallback);
		expect(dogRingColors('').ring).toBe(HATASK_DOG_GAME.ringFallback);
		expect(dogRingColors('rgb(255, 0, 0)').on).toBe('rgb(17, 17, 17)');
		expect(dogRingColors('rgb(0, 0, 40)').on).toBe('rgb(17, 17, 17)');
		expect(dogRingColors('rgb(255, 255, 0)').on).toBe('rgb(255, 255, 255)');
	});

	test('軌跡は弧（まっすぐでない）。はじめは前の場所、終わりは次の場所。同じ場所なら動かない', () => {
		const from = { x: 0, y: 0 }, to = { x: 200, y: 0 };
		expect(glidePoint(from, to, 0)).toEqual(from);
		expect(glidePoint(from, to, 1)).toEqual(to);
		expect(glidePoint(from, to, 2)).toEqual(to);
		const middle = glidePoint(from, to, 0.5);
		expect(middle.x).toBeGreaterThan(0);
		expect(middle.x).toBeLessThan(200);
		expect(Math.abs(middle.y)).toBeGreaterThan(10);
		expect(glidePath(from, to)).toBe('M 0 0 Q 100 -50 200 0');
		expect(glidePoint({ x: 5, y: 5 }, { x: 5, y: 5 }, 0.5)).toEqual({ x: 5, y: 5 });
	});
});
