/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

const grown = { emoji: '🌷', name: '花', progress: 0, startedAt: 1_000, totalMinutes: 2, targetMinutes: 480, lastGrowthAt: 121_000 };

/** 追跡を新しく読み込み、配られた花と全体の状態を集める。window に付いた受け手は stop で外す。 */
async function tracker() {
	vi.resetModules();
	const api = vi.mocked((await import('@/utility/misskey-api.js')).misskeyApi);
	const module = await import('./hatask-flower-growth.js');
	const v2 = await import('./hatask-flower-v2.js');
	vi.useFakeTimers();
	api.mockReset();
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	const growth: unknown[] = [], states: unknown[] = [];
	const onGrowth = (event: Event) => { growth.push((event as CustomEvent).detail); };
	const onState = (event: Event) => { states.push((event as CustomEvent).detail); };
	window.addEventListener(module.HATASK_FLOWER_GROWTH_EVENT, onGrowth);
	window.addEventListener(v2.HATASK_FLOWER_STATE_EVENT, onState);
	return {
		api, growth, states, start: module.startHataskFlowerGrowthTracker, seed: () => module.seedHataskFlowerGrowth(null),
		read: v2.getHataskFlowerState, pour: () => v2.pourHataskFlower('self'),
		stop: () => {
			window.removeEventListener(module.HATASK_FLOWER_GROWTH_EVENT, onGrowth);
			window.removeEventListener(v2.HATASK_FLOWER_STATE_EVENT, onState);
			warn.mockRestore();
			vi.useRealTimers();
		},
	};
}

describe('お花の毎分の同期', () => {
	test('最後に配った花を渡す。まだ無ければ読み始め、読めたら配る', async () => {
		const t = await tracker();
		try {
			const { currentHataskFlowerGrowth } = await import('./hatask-flower-growth.js');
			const light = { flower: { ...grown, id: 'f1' }, drops: 2 };
			t.api.mockResolvedValue(light);
			expect(currentHataskFlowerGrowth()).toBeNull();
			t.start();
			await vi.advanceTimersByTimeAsync(0);
			expect(t.api).toHaveBeenCalledTimes(1);
			expect(t.growth).toEqual([light.flower]);
			expect(currentHataskFlowerGrowth()).toEqual(light.flower);
			expect(t.api).toHaveBeenCalledTimes(1);
			// 水やりなどで届いた全体の状態の花が、毎分の同期より先に渡る
			const watered = { flower: { ...grown, id: 'f1', totalMinutes: 60 }, drops: 1, zukan: { entries: [] } };
			t.api.mockResolvedValue(watered);
			await t.read();
			expect(currentHataskFlowerGrowth()).toEqual(watered.flower);
		} finally { t.stop(); }
	});

	test('毎分の同期は軽い読みを使い、花だけを配って、画面の全体の状態は上書きしない', async () => {
		const t = await tracker();
		try {
			const light = { flower: { ...grown, id: 'f1', totalMinutes: 3 }, drops: 2 };
			t.api.mockResolvedValue(light);
			t.start();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(t.api.mock.calls.map(call => call[0])).toEqual(['hatask/flowers/state', 'hatask/flowers/state']);
			expect(t.api.mock.calls.every(call => (call[1] as Record<string, unknown>).growthOnly === true)).toBe(true);
			expect(t.growth).toEqual([light.flower, light.flower]);
			expect(t.states).toEqual([]);
		} finally { t.stop(); }
	});

	test('画面の状態と持ちしずくか花が食い違ったときだけ、全体を読み直して配る', async () => {
		const t = await tracker();
		try {
			const full = { flower: { ...grown, id: 'f1' }, drops: 2, zukan: { entries: [] } };
			const respond = (state: typeof full) => t.api.mockImplementation(async (_endpoint, params) => (params as { growthOnly?: boolean }).growthOnly ? { flower: state.flower, drops: state.drops } : state);
			respond(full);
			t.start();
			await t.read();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(t.states).toEqual([full]);

			for (const next of [{ ...full, drops: 1 }, { ...full, drops: 1, flower: { ...grown, id: 'f2' } }]) {
				respond(next);
				t.api.mockClear();
				await vi.advanceTimersByTimeAsync(120_000);
				// 食い違いに気付いた回だけ全体を読み、次の回は軽い読みだけに戻る。
				expect(t.api.mock.calls.map(call => (call[1] as { growthOnly?: boolean }).growthOnly === true)).toEqual([true, false, true]);
				expect(t.states.at(-1)).toEqual(next);
				expect(t.growth.at(-1)).toEqual(next.flower);
			}
			expect(t.states).toHaveLength(3);
		} finally { t.stop(); }
	});

	test('軽い読みの途中で水やりの結果が届いたら、遅れて着いた古い花を配らない', async () => {
		const t = await tracker();
		try {
			let resolve!: (value: unknown) => void;
			t.api.mockReturnValueOnce(new Promise(done => { resolve = done; }));
			t.start();
			const watered = { flower: { ...grown, id: 'f1', totalMinutes: 122 }, drops: 1 };
			t.api.mockResolvedValueOnce(watered);
			await t.pour();
			resolve({ flower: { ...grown, id: 'f1', totalMinutes: 2 }, drops: 2 });
			await vi.advanceTimersByTimeAsync(0);
			expect(t.growth).toEqual([watered.flower]);
			expect(t.states).toEqual([watered]);
		} finally { t.stop(); }
	});

	test('Hataskの画面を開いたら、全体の状態が 1 回届くまでは全体を読む', async () => {
		const t = await tracker();
		try {
			t.api.mockResolvedValueOnce({ flower: { ...grown, id: 'f1' }, drops: 2 });
			t.start();
			await vi.advanceTimersByTimeAsync(0);
			t.api.mockClear();
			const full = { flower: { ...grown, id: 'f1' }, drops: 2, zukan: { entries: [] } };
			t.api.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(full);
			t.seed();
			await vi.advanceTimersByTimeAsync(120_000);
			expect(t.api.mock.calls.map(call => (call[1] as { growthOnly?: boolean }).growthOnly === true)).toEqual([false, false, true]);
			expect(t.states).toEqual([full]);
		} finally { t.stop(); }
	});
});
