/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { NotificationService } from '@/core/NotificationService.js';
import type { MiNotification } from '@/models/Notification.js';

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
	return { promise, resolve, reject };
}

const tick = () => new Promise<void>(resolve => { setImmediate(resolve); });

function makeService() {
	const entries: [string, string[]][] = [];
	const hidden = new Set<string>();
	let revision = 0;
	let sequence = 0;
	const redis = {
		xadd: vi.fn(async (_key: string, _maxlen: string, _approximate: string, _limit: string, entryId: string, _field: string, value: string) => {
			entries.push([entryId, ['data', value]]);
			return entryId;
		}),
		xrange: vi.fn(async (_key: string, start: string) => entries.filter(([entryId]) => entryId === start)),
		xrevrange: vi.fn(async () => [...entries].reverse()),
		get: vi.fn(async (key: string) => key.startsWith('notificationRevision:') ? String(revision) : null),
		incr: vi.fn(async () => ++revision),
		hexists: vi.fn(async () => 0),
		hgetall: vi.fn(async () => ({})),
	};
	const entity = {
		pack: vi.fn(async (notification: MiNotification) => ({ id: notification.id, type: notification.type })),
		// 数えるときの可視の判定。隠した通知は、判定した時点で除かれる。
		filterVisibleIds: vi.fn(async (notifications: MiNotification[]) => new Set(notifications.filter(x => !hidden.has(x.id)).map(x => x.id))),
	};
	const events = { publishMainStream: vi.fn() };
	const service = new NotificationService(
		{ perUserNotificationsMaxCount: 500 } as never, redis as never, {} as never, {} as never, {} as never, entity as never,
		{} as never,
		{ gen: () => `n${++sequence}`, parseFull: (id: string) => ({ date: 1000 + Number(id.slice(1)), additional: 0n }) } as never,
		events as never, { pushNotification: vi.fn() } as never,
		{ userProfileCache: { fetch: async () => ({ notificationRecieveConfig: {} }) } } as never, {} as never,
	);
	/** 通知が 1 件届いたのと同じように、stream に足してから版を進める。 */
	const arrive = async () => {
		const id = `n${++sequence}`;
		await redis.xadd('', '', '', '', `${1000 + sequence}-0`, 'data', JSON.stringify({ id, type: 'test' }));
		await redis.incr();
		return id;
	};
	const calculations = () => (service as unknown as { unreadCalculations: Map<string, unknown> }).unreadCalculations;
	const unreadEvents = () => events.publishMainStream.mock.calls.filter(([, type]) => type === 'unreadNotification')
		.map(([, , body]) => body as { id: string; unreadNotificationsCount: number; revision: string });
	return { service, redis, entity, hidden, arrive, calculations, unreadEvents };
}

/** packages/frontend/src/utility/notification-unread-state.ts と同じ受け方: 古い版と、同じ版の 2 つめを捨てる。 */
function acceptedCount(states: { unreadNotificationsCount: number; revision: string }[]) {
	let latest: { count: number; revision: bigint } | null = null;
	for (const state of states) {
		const revision = BigInt(state.revision);
		if (latest == null || revision > latest.revision) latest = { count: state.unreadNotificationsCount, revision };
	}
	return latest?.count;
}

describe('shared unread state calculation', () => {
	test('30 simultaneous notifications share the calculation and the client ends on the full count', async () => {
		const f = makeService();
		// 実物と同じく、Redis と DB の返事を待つ間に、ほかの通知の処理が進むようにする。
		const getNow = f.redis.get.getMockImplementation()!;
		f.redis.get.mockImplementation(async key => { await tick(); return getNow(key); });
		const judgeNow = f.entity.filterVisibleIds.getMockImplementation()!;
		f.entity.filterVisibleIds.mockImplementation(async notifications => { await tick(); return judgeNow(notifications); });
		await Promise.all(Array.from({ length: 30 }, () => f.service.createNotificationAsync('owner', 'test', {})));
		await vi.waitFor(() => expect(f.unreadEvents()).toHaveLength(30));
		expect(new Set(f.unreadEvents().map(x => x.id)).size).toBe(30);
		expect(acceptedCount(f.unreadEvents())).toBe(30);
		// 分け合わなければ、少なくとも 30 回になる。
		expect(f.entity.filterVisibleIds.mock.calls.length).toBeLessThanOrEqual(5);
		expect(f.calculations().size).toBe(0);
	});

	test('callers arriving during a calculation share one that starts afterwards, so nothing older than the call is returned', async () => {
		const f = makeService();
		const target = await f.arrive();
		const judged = deferred<void>();
		f.entity.filterVisibleIds.mockImplementationOnce(async notifications => {
			await judged.promise;
			return new Set(notifications.map(x => x.id));
		});
		const first = f.service.getUnreadNotificationState('owner');
		await vi.waitFor(() => expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(1));
		// ミュートなどでは版が進まない。このあとの問い合わせに、前から走っている計算の件数を返さない。
		f.hidden.add(target);
		const later = Array.from({ length: 10 }, () => f.service.getUnreadNotificationState('owner'));
		await tick();
		expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(1);
		judged.resolve();
		expect(await first).toEqual({ unreadNotificationsCount: 1, revision: '1' });
		for (const state of await Promise.all(later)) expect(state).toEqual({ unreadNotificationsCount: 0, revision: '1' });
		expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(2);
		expect(f.calculations().size).toBe(0);
	});

	test('calculations are never shared between users', async () => {
		const f = makeService();
		await f.arrive();
		await Promise.all(['a', 'b', 'c'].map(userId => f.service.getUnreadNotificationState(userId)));
		expect((f.entity.filterVisibleIds.mock.calls as unknown[][]).map(call => call[1]).sort()).toEqual(['a', 'b', 'c']);
	});

	test('stops after two recalculations while the revision keeps moving, labelled with the revision read before counting', async () => {
		const f = makeService();
		await f.arrive();
		f.entity.filterVisibleIds.mockImplementation(async notifications => {
			await f.arrive();
			return new Set(notifications.map(x => x.id));
		});
		// 3 回め（やり直しの 2 回め）は版 3 を読んでから 3 件を数え、その間に 4 件めが届いている。
		expect(await f.service.getUnreadNotificationState('owner')).toEqual({ unreadNotificationsCount: 3, revision: '3' });
		expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(3);
		// 最後に届いた通知の側の計算は必ず新しく数え、より新しい版を付けて返す。
		f.entity.filterVisibleIds.mockImplementation(async notifications => new Set(notifications.map(x => x.id)));
		expect(await f.service.getUnreadNotificationState('owner')).toEqual({ unreadNotificationsCount: 4, revision: '4' });
	});

	test('a notification arriving mid-calculation is counted by its own event, whichever finishes last', async () => {
		for (const slowFirst of [true, false]) {
			const f = makeService();
			await f.arrive();
			const release = deferred<void>();
			f.entity.filterVisibleIds.mockImplementationOnce(async notifications => {
				if (slowFirst) await release.promise;
				return new Set(notifications.map(x => x.id));
			});
			const states: { unreadNotificationsCount: number; revision: string }[] = [];
			const first = f.service.getUnreadNotificationState('owner').then(state => { states.push(state); });
			if (slowFirst) await vi.waitFor(() => expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(1));
			else await first;
			await f.arrive();
			// 版が違うので、遅い計算を待たずに終わる。
			await f.service.getUnreadNotificationState('owner').then(state => { states.push(state); });
			expect(states.at(-1)).toEqual({ unreadNotificationsCount: 2, revision: '2' });
			release.resolve();
			await first;
			expect(acceptedCount(states)).toBe(2);
			expect(f.calculations().size).toBe(0);
		}
	});

	test('a failed calculation does not fail or block those who come after it', async () => {
		const f = makeService();
		await f.arrive();
		const failure = deferred<Set<string>>();
		f.entity.filterVisibleIds.mockImplementationOnce(() => failure.promise);
		const first = f.service.getUnreadNotificationState('owner');
		await vi.waitFor(() => expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(1));
		const second = f.service.getUnreadNotificationState('owner');
		await tick();
		failure.reject(new Error('database unavailable'));
		await expect(first).rejects.toThrow('database unavailable');
		expect(await second).toEqual({ unreadNotificationsCount: 1, revision: '1' });
		expect(await f.service.getUnreadNotificationState('owner')).toEqual({ unreadNotificationsCount: 1, revision: '1' });
		expect(f.calculations().size).toBe(0);
	});

	test('a failed revision read does not leave a stale calculation behind', async () => {
		const f = makeService();
		await f.arrive();
		const judged = deferred<Set<string>>();
		f.entity.filterVisibleIds.mockImplementationOnce(() => judged.promise);
		const first = f.service.getUnreadNotificationState('owner');
		await vi.waitFor(() => expect(f.entity.filterVisibleIds).toHaveBeenCalledTimes(1));
		const second = f.service.getUnreadNotificationState('owner');
		const secondFailed = expect(second).rejects.toThrow('redis unavailable');
		await tick();
		f.redis.get.mockRejectedValue(new Error('redis unavailable'));
		judged.resolve(new Set(['n1']));
		await expect(first).rejects.toThrow('redis unavailable');
		await secondFailed;
		expect(f.calculations().size).toBe(0);
	});
});
