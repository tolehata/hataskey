/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI V の居場所の保存（presence-store.ts）の細かい決まり。Redis は偽の client で、呼び方だけを確かめる。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { MemoryPresenceStore, RedisPresenceStore } from '@/core/hata-ui-v/presence-store.js';
import type { UiVSession } from '@/core/hata-ui-v/presence-store.js';

const session = (connId: string, lastPing: number): UiVSession => ({ userId: 'a', connId, floor: 1, hidden: true, roomId: 'r', lastPing, order: 1 });
const none = { setRooms: [], deleteRooms: [], setSessions: [], deleteSessions: [] };

afterEach(() => {
	vi.useRealTimers();
});

describe('touch（A-I2：消えた画面を見分ける）', () => {
	test('memory: まだある画面なら true（時刻は戻さない）、外された・知らない画面なら false', async () => {
		const store = new MemoryPresenceStore();
		await store.commit({ ...none, setSessions: [session('c', 100)] });
		expect(await store.touch('a', 'c', 200)).toBe(true);
		expect(await store.touch('a', 'c', 150)).toBe(true);
		expect((await store.listSessions('a'))[0].lastPing).toBe(200);
		expect(await store.touch('a', 'other', 300)).toBe(false);
		await store.commit({ ...none, deleteSessions: [{ userId: 'a', connId: 'c' }] });
		expect(await store.touch('a', 'c', 400)).toBe(false);
		expect(await store.listSessions('a')).toEqual([]);
	});

	test('Redis: ZADD XX GT CH で進め、変わらなかったときだけ ZSCORE で、ないのか同じ時刻なのかを見分ける', async () => {
		const zadd = vi.fn(async (..._args: unknown[]) => 1);
		const zscore = vi.fn(async (..._args: unknown[]): Promise<string | null> => null);
		const store = new RedisPresenceStore({ zadd, zscore } as never, 'p');
		expect(await store.touch('a', 'c', 200)).toBe(true);
		expect(zadd).toHaveBeenCalledWith('p:pings', 'XX', 'GT', 'CH', 200, 'a:c');
		expect(zscore).not.toHaveBeenCalled();
		zadd.mockResolvedValue(0);
		expect(await store.touch('a', 'c', 100)).toBe(false);
		expect(zscore).toHaveBeenCalledWith('p:pings', 'a:c');
		zscore.mockResolvedValue('200');
		expect(await store.touch('a', 'c', 150)).toBe(true);
	});
});

describe('全体のロック（A-I3：待つ間隔を延ばす）', () => {
	test('取れない間は 10→20→40→80→160→200→200… ms と間をあけて叩き、待った合計が 10 秒で投げる', async () => {
		vi.useFakeTimers();
		const set = vi.fn(async (..._args: unknown[]): Promise<string | null> => null);
		const store = new RedisPresenceStore({ set, eval: vi.fn(async () => 1) } as never, 'p');
		const fn = vi.fn(async () => 'done');
		const result = store.withLock(fn).catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(0);
		expect(set).toHaveBeenCalledTimes(1);
		expect(set).toHaveBeenCalledWith('p:lock', expect.any(String), 'PX', 10_000, 'NX');
		for (const [i, gap] of [10, 20, 40, 80, 160, 200, 200].entries()) {
			await vi.advanceTimersByTimeAsync(gap - 1);
			expect(set).toHaveBeenCalledTimes(i + 1);
			await vi.advanceTimersByTimeAsync(1);
			expect(set).toHaveBeenCalledTimes(i + 2);
		}
		await vi.advanceTimersByTimeAsync(10_000);
		const error = await result;
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toBe('Hataskey UI V presence lock unavailable');
		expect(fn).not.toHaveBeenCalled();
		// 待った合計は今までどおり 10 秒。叩く回数は 1000 回からずっと減る
		expect(set.mock.calls.length).toBe(55);
	});

	test('空いたら取って中身を行い、自分の鍵を外す', async () => {
		vi.useFakeTimers();
		const set = vi.fn(async (..._args: unknown[]): Promise<string | null> => null);
		set.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce('OK');
		const evalFn = vi.fn(async (..._args: unknown[]) => 1);
		const store = new RedisPresenceStore({ set, eval: evalFn } as never, 'p');
		const done = store.withLock(async () => 'done');
		await vi.advanceTimersByTimeAsync(30);
		expect(await done).toBe('done');
		expect(set).toHaveBeenCalledTimes(3);
		const token = set.mock.calls[2][1];
		expect(evalFn).toHaveBeenCalledWith(expect.any(String), 1, 'p:lock', token);
	});
});
