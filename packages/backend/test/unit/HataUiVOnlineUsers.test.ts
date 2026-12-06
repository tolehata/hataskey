/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { USER_ONLINE_THRESHOLD } from '@/const.js';
import OnlineUsersEndpoint from '@/server/api/endpoints/hata/ui-v/online-users.js';

const NOW = Date.now();
const recent = (minAgo: number) => new Date(NOW - minAgo * 60_000);
const old = new Date(NOW - USER_ONLINE_THRESHOLD - 60_000);

type U = { id: string; lastActiveDate: Date | null; isSuspended: boolean; isDeleted: boolean; hideOnlineStatus: boolean };
const user = (id: string, lastActiveDate: Date | null, extra: Partial<U> = {}): U => ({ id, lastActiveDate, isSuspended: false, isDeleted: false, hideOnlineStatus: false, ...extra });

function fixture(opts: {
	users: U[];
	places?: Record<string, { floor: 1 | 2; roomId: string }>;
	myPlace?: { floor: 1 | 2; roomId: string; hidden: boolean } | null;
	blocking?: string[];
	blocked?: string[];
	hidden?: string[];
}) {
	const usersRepository = { find: vi.fn().mockResolvedValue(opts.users) };
	const presence = {
		listUiVPlaces: vi.fn().mockResolvedValue(new Map(Object.entries(opts.places ?? {}))),
		listUiVHiddenUserIds: vi.fn().mockResolvedValue(new Set(opts.hidden ?? [])),
		getPlace: vi.fn().mockResolvedValue(opts.myPlace ?? null),
	};
	const cacheService = {
		userBlockingCache: { fetch: vi.fn().mockResolvedValue(new Set(opts.blocking ?? [])) },
		userBlockedCache: { fetch: vi.fn().mockResolvedValue(new Set(opts.blocked ?? [])) },
	};
	const userEntityService = { packMany: vi.fn(async (us: { id: string }[]) => us.map(u => ({ id: u.id }))) };
	const endpoint = new OnlineUsersEndpoint(usersRepository as never, presence as never, cacheService as never, userEntityService as never);
	const run = async () => {
		const res = await endpoint.exec({}, { id: 'me' } as never, null, null);
		return res.users.map(r => [(r.user as { id: string }).id, r.place]);
	};
	return { run, usersRepository, presence, userEntityService };
}

describe('hata/ui-v/online-users', () => {
	test('recently active people are hataskey; UI V people show where they are', async () => {
		const f = fixture({
			users: [user('a', recent(1)), user('b', recent(2)), user('c', recent(3)), user('d', recent(4)), user('e', recent(5))],
			places: { b: { floor: 1, roomId: 'r2' }, c: { floor: 2, roomId: 'r9' }, d: { floor: 2, roomId: 'r8' } },
			myPlace: { floor: 1, roomId: 'r1', hidden: false },
		});
		await expect(f.run()).resolves.toEqual([['a', 'hataskey'], ['b', 'other-fire'], ['c', 'upper'], ['d', 'upper'], ['e', 'hataskey']]);
	});

	test('caller on 2F sees 1F people as lounge and 2F people in other rooms as other-study', async () => {
		const f = fixture({
			users: [user('a', recent(1)), user('b', recent(2))],
			places: { a: { floor: 1, roomId: 'r2' }, b: { floor: 2, roomId: 'r9' } },
			myPlace: { floor: 2, roomId: 'r8', hidden: false },
		});
		await expect(f.run()).resolves.toEqual([['a', 'lounge'], ['b', 'other-study']]);
	});

	test('people in the caller own room are left out (same fire, same study)', async () => {
		const f1 = fixture({
			users: [user('a', recent(1)), user('b', recent(2))],
			places: { a: { floor: 1, roomId: 'r1' }, b: { floor: 1, roomId: 'r2' } },
			myPlace: { floor: 1, roomId: 'r1', hidden: false },
		});
		await expect(f1.run()).resolves.toEqual([['b', 'other-fire']]);
		const f2 = fixture({
			users: [user('a', recent(1)), user('b', recent(2))],
			places: { a: { floor: 2, roomId: 'r8' }, b: { floor: 2, roomId: 'r9' } },
			myPlace: { floor: 2, roomId: 'r8', hidden: false },
		});
		await expect(f2.run()).resolves.toEqual([['b', 'other-study']]);
	});

	test('a hidden caller is classified by their own floor and room', async () => {
		const f = fixture({
			users: [user('a', recent(1)), user('b', recent(2))],
			places: { a: { floor: 2, roomId: 'r8' }, b: { floor: 1, roomId: 'r1' } },
			myPlace: { floor: 2, roomId: 'r8', hidden: true },
		});
		await expect(f.run()).resolves.toEqual([['b', 'lounge']]);
	});

	test('a caller who is not in UI V is treated as 1F with no room', async () => {
		const f = fixture({
			users: [user('a', recent(1)), user('b', recent(2))],
			places: { a: { floor: 1, roomId: 'r1' }, b: { floor: 2, roomId: 'r8' } },
			myPlace: null,
		});
		await expect(f.run()).resolves.toEqual([['a', 'other-fire'], ['b', 'upper']]);
	});

	test('a UI V person counts as online even when lastActiveDate is older than the threshold', async () => {
		const f = fixture({
			users: [user('a', old), user('b', null)],
			places: { a: { floor: 1, roomId: 'r2' }, b: { floor: 1, roomId: 'r3' } },
			myPlace: { floor: 1, roomId: 'r1', hidden: false },
		});
		await expect(f.run()).resolves.toEqual([['a', 'other-fire'], ['b', 'other-fire']]);
		// 候補の取り方: 最近使った人、または UI V にいる人
		const where = f.usersRepository.find.mock.calls[0][0].where as Record<string, unknown>[];
		expect(where).toHaveLength(2);
	});

	test('a person who is not in UI V and not recently active is left out', async () => {
		const f = fixture({ users: [user('a', old)] });
		await expect(f.run()).resolves.toEqual([]);
	});

	test('leaves out the caller', async () => {
		const f = fixture({ users: [user('me', recent(0)), user('a', recent(1))] });
		await expect(f.run()).resolves.toEqual([['a', 'hataskey']]);
	});

	test('leaves out people blocked by the caller and people who block the caller', async () => {
		const f = fixture({
			users: [user('a', recent(1)), user('b', recent(2)), user('c', recent(3))],
			places: { a: { floor: 1, roomId: 'r2' } },
			blocking: ['a'], blocked: ['b'],
		});
		await expect(f.run()).resolves.toEqual([['c', 'hataskey']]);
	});

	test('leaves out hideOnlineStatus people even when they are in UI V', async () => {
		const f = fixture({
			users: [user('a', recent(1), { hideOnlineStatus: true }), user('b', recent(2), { hideOnlineStatus: true }), user('c', recent(3))],
			places: { a: { floor: 1, roomId: 'r2' } },
		});
		await expect(f.run()).resolves.toEqual([['c', 'hataskey']]);
	});

	test('leaves out suspended and deleted people', async () => {
		const f = fixture({
			users: [user('a', recent(1), { isSuspended: true }), user('b', recent(2), { isDeleted: true }), user('c', recent(3))],
			places: { a: { floor: 1, roomId: 'r2' }, b: { floor: 1, roomId: 'r3' } },
		});
		await expect(f.run()).resolves.toEqual([['c', 'hataskey']]);
	});

	test('a hidden UI V user who is also recently active does not appear at all', async () => {
		const f = fixture({ users: [user('a', recent(1)), user('b', recent(2))], places: {}, hidden: ['a'] });
		await expect(f.run()).resolves.toEqual([['b', 'hataskey']]);
	});

	test('most recently active first, up to 50', async () => {
		const users = Array.from({ length: 60 }, (_, i) => user(`u${i}`, new Date(NOW - i * 1000)));
		const shuffled = [...users].reverse();
		const f = fixture({ users: shuffled });
		const res = await f.run();
		expect(res).toHaveLength(50);
		expect(res.map(r => r[0])).toEqual(users.slice(0, 50).map(u => u.id));
		expect(f.userEntityService.packMany).toHaveBeenCalledTimes(1);
	});
});
