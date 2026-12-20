/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { USER_ONLINE_THRESHOLD } from '@/const.js';
import OnlineUsersEndpoint, { meta } from '@/server/api/endpoints/hata/ui-v/online-users.js';

const NOW = Date.now();
const recent = (minAgo: number) => new Date(NOW - minAgo * 60_000);
const old = new Date(NOW - USER_ONLINE_THRESHOLD - 60_000);

type U = { id: string; lastActiveDate: Date | null; isSuspended: boolean; isDeleted: boolean; hideOnlineStatus: boolean };
const user = (id: string, lastActiveDate: Date | null, extra: Partial<U> = {}): U => ({ id, lastActiveDate, isSuspended: false, isDeleted: false, hideOnlineStatus: false, ...extra });

function fixture(opts: {
	users: U[];
	places?: Record<string, { floor: 1 | 2 | 3; roomId: string }>;
	myPlace?: { floor: 1 | 2 | 3; roomId: string; hidden: boolean } | null;
	blocking?: string[];
	blocked?: string[];
	hidden?: string[];
}) {
	// 最近使った人の問い合わせ（lastActiveDate の条件つき）と、UI V の人の問い合わせ（id）を、実際の問い合わせの形で分けて返す
	const placeIds = new Set(Object.keys(opts.places ?? {}));
	const usersRepository = {
		find: vi.fn(async (q: { where: { lastActiveDate?: unknown }; take: number }) => {
			const sorted = [...opts.users].sort((a, b) => (b.lastActiveDate?.getTime() ?? 0) - (a.lastActiveDate?.getTime() ?? 0));
			const rows = q.where.lastActiveDate != null
				? sorted.filter(u => u.lastActiveDate != null && u.lastActiveDate.getTime() > NOW - USER_ONLINE_THRESHOLD)
				: sorted.filter(u => placeIds.has(u.id));
			return rows.slice(0, q.take);
		}),
	};
	const presence = {
		listUiVPlaces: vi.fn().mockResolvedValue(new Map(Object.entries(opts.places ?? {}))),
		listUiVHiddenUserIds: vi.fn().mockResolvedValue(new Set(opts.hidden ?? [])),
		getPlace: vi.fn().mockResolvedValue(opts.myPlace ?? null),
	};
	const cacheService = {
		userBlockingCache: { fetch: vi.fn().mockResolvedValue(new Set(opts.blocking ?? [])) },
		userBlockedCache: { fetch: vi.fn().mockResolvedValue(new Set(opts.blocked ?? [])) },
	};
	const userEntityService = { packMany: vi.fn(async (us: string[]) => [...us].reverse().map(id => ({ id }))) };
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

	test('rooftop visitors are grouped by room independently of the lounge and study', async () => {
		const users = [user('a', recent(1)), user('b', recent(2)), user('c', recent(3))];
		const places = { a: { floor: 3, roomId: 'r3' }, b: { floor: 3, roomId: 'r4' }, c: { floor: 1, roomId: 'r1' } } as const;
		const roof = fixture({ users, places, myPlace: { floor: 3, roomId: 'r3', hidden: false } });
		const lounge = fixture({ users, places, myPlace: { floor: 1, roomId: 'r1', hidden: false } });
		await expect(roof.run()).resolves.toEqual([['b', 'other-roof'], ['c', 'lounge']]);
		await expect(lounge.run()).resolves.toEqual([['a', 'roof'], ['b', 'roof']]);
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
	});

	test('the repository calls are bounded: select, order and take, and UI V people are fetched by id separately', async () => {
		const f = fixture({
			users: [user('a', recent(1)), user('b', old)],
			places: { b: { floor: 1, roomId: 'r2' } },
			myPlace: { floor: 1, roomId: 'r1', hidden: false },
			blocking: ['z'], hidden: ['h'],
		});
		await f.run();
		expect(f.usersRepository.find).toHaveBeenCalledTimes(2);
		for (const [q] of f.usersRepository.find.mock.calls) {
			expect(q).toMatchObject({ take: 50, order: { lastActiveDate: { direction: 'DESC', nulls: 'LAST' } } });
			expect(Object.keys((q as { select: object }).select).sort()).toEqual(['hideOnlineStatus', 'id', 'isDeleted', 'isSuspended', 'lastActiveDate']);
		}
		const [recentQ, uiVQ] = f.usersRepository.find.mock.calls.map(c => c[0] as { where: Record<string, { value?: unknown; type?: string; child?: { value?: unknown } }> });
		expect(recentQ.where.lastActiveDate).toBeDefined();
		// 自分・ブロック・姿を見せない人は SQL で外す
		const notIn = (recentQ.where.id as { child?: { value?: string[] } }).child?.value ?? [];
		expect([...notIn].sort()).toEqual(['h', 'me', 'z']);
		expect(uiVQ.where.lastActiveDate).toBeUndefined();
		expect((uiVQ.where.id as { value?: string[] }).value).toEqual(['b']);
	});

	test('UI V people are not cut by the recent-user take; with 49 recent users an old UI V person is still the 50th', async () => {
		const recents = Array.from({ length: 49 }, (_, i) => user(`u${i}`, new Date(NOW - 1000 * (i + 1))));
		const f = fixture({
			users: [...recents, user('old', old)],
			places: { old: { floor: 1, roomId: 'r2' } },
			myPlace: { floor: 1, roomId: 'r1', hidden: false },
		});
		const res = await f.run();
		expect(res).toHaveLength(50);
		expect(res[49]).toEqual(['old', 'other-fire']);
		// 最近使った人が 50 人以上いるときは、並びのとおり古い UI V の人が 50 人目より後ろになる（lastActiveDate の新しい順の 50 人まで）
		const f2 = fixture({
			users: [...Array.from({ length: 60 }, (_, i) => user(`v${i}`, new Date(NOW - 1000 * (i + 1)))), user('old', old)],
			places: { old: { floor: 1, roomId: 'r2' } },
		});
		expect(await f2.run()).toHaveLength(50);
		expect(f2.usersRepository.find.mock.calls[1][0]).toMatchObject({ where: { id: expect.anything() } });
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

describe('hata/ui-v/online-users meta (A-M1)', () => {
	test('本体の画面からだけ呼べて（secure）、1 分に 30 回まで', () => {
		expect(meta).toMatchObject({ requireCredential: true, secure: true, kind: 'read:account', limit: { duration: 60_000, max: 30 } });
	});
});
