/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { EntityNotFoundError } from 'typeorm';
import { HatadyActivityService } from '@/core/HatadyActivityService.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import { HATADY_SUBJECT_TREND_MAX, HatadyService } from '@/core/HatadyService.js';
import { HatadyEntityService } from '@/core/entities/HatadyEntityService.js';
import ActivitiesEndpoint from '@/server/api/endpoints/hata/hatady/activities.js';
import BookShowEndpoint from '@/server/api/endpoints/hata/hatady/books/show.js';
import CollectionEndpoint from '@/server/api/endpoints/hata/hatady/collection.js';
import CommentsEndpoint from '@/server/api/endpoints/hata/hatady/comments.js';
import LogShowEndpoint from '@/server/api/endpoints/hata/hatady/logs/show.js';
import MediaCommentsEndpoint from '@/server/api/endpoints/hata/hatady/media/comments/list.js';
import SessionsListEndpoint from '@/server/api/endpoints/hata/hatady/media/sessions/list.js';
import SessionShowEndpoint from '@/server/api/endpoints/hata/hatady/media/sessions/show.js';
import WorksListEndpoint from '@/server/api/endpoints/hata/hatady/media/works/list.js';
import WorkShowEndpoint from '@/server/api/endpoints/hata/hatady/media/works/show.js';
import BooksEndpoint from '@/server/api/endpoints/hata/hatady/books.js';
import FollowingListEndpoint from '@/server/api/endpoints/hata/hatady/following/list.js';
import UserShowEndpoint from '@/server/api/endpoints/hata/hatady/users/show.js';

const viewer = { id: 'viewer' } as never;
const appToken = { permission: ['read:account'] } as never;
const flashToken = { permissions: ['read:account'] } as never;
const DAY = 86400000;

/** 問い合わせの組み立てだけを記録する。実際の絞り込みは *.postgres.test.ts で見る。 */
function recorder(rows: unknown[] = []) {
	const conditions: string[] = [];
	const query: Record<string, any> = { conditions };
	for (const method of ['where', 'andWhere']) query[method] = vi.fn((sql: string) => { conditions.push(sql); return query; });
	for (const method of ['leftJoin', 'orderBy', 'addOrderBy', 'limit', 'take', 'groupBy']) query[method] = vi.fn(() => query);
	query.getMany = vi.fn(async () => rows);
	query.getCount = vi.fn(async () => rows.length);
	query.hidesUnavailable = (column: string) => conditions.some(sql => sql.includes(`= ${column}`) && sql.includes('"isSuspended" = FALSE') && sql.includes('"isDeleted" = FALSE'));
	return query;
}

type State = { isSuspended: boolean; isDeleted: boolean };

function hatady(states: Record<string, Partial<State>> = {}, { staff = false, repositories = {} as Record<string, unknown> } = {}) {
	const findUserById = vi.fn(async (id: string): Promise<State> => ({ isSuspended: false, isDeleted: false, ...states[id] }));
	const empty = { fetch: vi.fn(async () => new Set<string>()) };
	const args = new Array(20).fill({});
	const service = new HatadyService(...args as unknown as ConstructorParameters<typeof HatadyService>);
	Object.assign(service, {
		cacheService: { findUserById, userMutingsCache: empty, userBlockingCache: empty, userBlockedCache: empty },
		userBlockingService: { checkBlocked: vi.fn(async () => false) },
		roleService: { isModerator: vi.fn(async () => staff) },
		...repositories,
	});
	return { service, findUserById };
}

describe('凍結・削除した利用者の Hatady の記録（AZ-08）', () => {
	const record = (userId: string, visibility = 'public') => ({ id: `r-${userId}`, userId, visibility }) as never;

	test.each([{ isSuspended: true }, { isDeleted: true }])('記録・本・作品・コメントは他人に見えず、本人とスタッフの確認では見える: %j', async state => {
		const { service } = hatady({ gone: state });
		const staff = hatady({ gone: state }, { staff: true }).service;
		const mediaOf = (hatadyService: HatadyService) => Object.assign(Object.create(HatadyMediaService.prototype), { hatadyService, hatadyFollowingsRepository: { existsBy: vi.fn(async () => true) } }) as HatadyMediaService;
		const checks: [string, (target: HatadyService, owner: string, who: string, staffAccess?: boolean) => Promise<boolean>][] = [
			['log', (target, owner, who, staffAccess) => target.canViewLog(record(owner), who, staffAccess)],
			['book', (target, owner, who, staffAccess) => target.canViewBook(record(owner), who, staffAccess)],
			['work', (target, owner, who, staffAccess) => mediaOf(target).canViewWork(record(owner), who, staffAccess)],
			['session', (target, owner, who, staffAccess) => mediaOf(target).canViewSession(record(owner), null, who, staffAccess)],
			['comment', (target, owner, who, staffAccess) => target.canAppearInTimeline(owner, who, staffAccess)],
		];
		for (const [name, check] of checks) {
			expect(await check(service, 'gone', 'viewer'), name).toBe(false);
			expect(await check(service, 'active', 'viewer'), name).toBe(true);
			expect(await check(service, 'gone', 'gone'), name).toBe(true);
			expect(await check(staff, 'gone', 'viewer', true), name).toBe(true);
			// スタッフでも、ふだんの一覧と同じ経路では見えない
			expect(await check(staff, 'gone', 'viewer'), name).toBe(false);
		}
	});

	test('同じ利用者を並べて判定しても読みは 1 回で、無い利用者は見せず、読みの失敗は見えない扱いにしない', async () => {
		const { service, findUserById } = hatady();
		await Promise.all(Array.from({ length: 50 }, () => service.canViewLog(record('active'), 'viewer')));
		expect(findUserById).toHaveBeenCalledOnce();
		findUserById.mockRejectedValueOnce(new EntityNotFoundError('user', {}));
		expect(await service.isUserUnavailable('missing')).toBe(true);
		findUserById.mockRejectedValueOnce(new Error('connection lost'));
		await expect(service.isUserUnavailable('active')).rejects.toThrow('connection lost');
		expect(await service.isUserUnavailable('active')).toBe(false);
	});

	test('公開の一覧は SQL で除き、本人の一覧とスタッフの確認では除かない', async () => {
		const run = async (scope: 'mine' | 'recent' | 'public' | 'following' | 'popular' | 'all') => {
			const logs = recorder(), sessions = recorder();
			const { service } = hatady({}, { staff: true });
			const activity = new HatadyActivityService(
				{ createQueryBuilder: () => logs } as never, { createQueryBuilder: () => sessions } as never, {} as never, service,
				{ getSessionEngagement: async () => new Map(), packSessions: async () => [] } as never, { packLogs: async () => [] } as never, {} as never,
			);
			await activity.list(viewer, { scope, limit: 10 });
			return [logs.hidesUnavailable('log."userId"'), sessions.hidesUnavailable('session."userId"')];
		};
		for (const scope of ['recent', 'public', 'following'] as const) expect(await run(scope), scope).toEqual([true, true]);
		expect(await run('popular')).toEqual([true, false]); // 人気は学習の記録だけ
		for (const scope of ['mine', 'all'] as const) expect(await run(scope), scope).toEqual([false, false]);
	});

	test('本棚・作品・コメント・通知の一覧も、スタッフの確認のほかは同じ条件で除く', async () => {
		const books = async (scope: string) => {
			const query = recorder();
			await new BooksEndpoint({ createQueryBuilder: () => query } as never, { packBooks: async () => [] } as never, hatady({}, { staff: true }).service).exec({ scope }, viewer, null, null);
			return query.hidesUnavailable('book."userId"');
		};
		expect([await books('recent'), await books('following'), await books('mine'), await books('all')]).toEqual([true, true, false, false]);

		const media = async (staff: boolean, run: (service: HatadyMediaService) => Promise<unknown>) => {
			const works = recorder(), comments = recorder();
			const service = Object.assign(Object.create(HatadyMediaService.prototype), {
				hatadyService: hatady({}, { staff }).service, hatadyFollowingsRepository: { existsBy: async () => false },
				worksRepository: { createQueryBuilder: () => works, findOneBy: async () => record('active') }, commentsRepository: { createQueryBuilder: () => comments },
			}) as HatadyMediaService;
			await run(service);
			return works.hidesUnavailable('work."userId"') || comments.hidesUnavailable('comment."userId"');
		};
		expect(await media(true, service => service.listWorks('viewer', 'viewer', { scope: 'recent', limit: 10 }))).toBe(true);
		expect(await media(true, service => service.listWorks('viewer', 'viewer', { scope: 'mine', limit: 10 }))).toBe(false);
		expect(await media(true, service => service.listWorks('viewer', 'viewer', { scope: 'all', limit: 10 }))).toBe(false);
		expect(await media(false, service => service.listComments('viewer', 'work', undefined, 10, undefined, true))).toBe(true);
		expect(await media(true, service => service.listComments('viewer', 'work', undefined, 10, undefined, true))).toBe(false);

		const comments = recorder(), notifications = recorder();
		const repositories = { hatadyCommentsRepository: { createQueryBuilder: () => comments }, hatadyNotificationsRepository: { createQueryBuilder: () => notifications } };
		await hatady({}, { staff: true, repositories }).service.getComments('log', 'viewer', true);
		expect(comments.hidesUnavailable('c."userId"')).toBe(false);
		const { service } = hatady({}, { repositories });
		await service.getComments('log', 'viewer', true);
		expect(comments.hidesUnavailable('c."userId"')).toBe(true);
		await service.getNotifications('viewer', { limit: 10 });
		expect(notifications.hidesUnavailable('n."notifierId"')).toBe(true);
		notifications.conditions.length = 0;
		expect(await service.getUnreadNotificationCount('viewer')).toBe(0);
		expect(notifications.hidesUnavailable('n."notifierId"')).toBe(true);
	});
});

describe('スタッフの確認の経路は本人のログインだけ（AZ-08）', () => {
	const record = { id: 'r', userId: 'owner', visibility: 'private' };

	/** スタッフが呼び、サービスに渡った「スタッフとして見る」の値を集める。 */
	function called() {
		const seen: unknown[] = [];
		const service = {
			canModerate: async () => true,
			getLog: async () => record, getBook: async () => record,
			canViewLog: async (_log: unknown, _me: string, staff: boolean) => { seen.push(staff); return true; },
			canViewBook: async (_book: unknown, _me: string, staff: boolean) => { seen.push(staff); return true; },
			getComments: async (_id: string, _me: string, staff: boolean) => { seen.push(staff); return []; },
			getBookLogs: async (...args: unknown[]) => { seen.push(args[4]); return []; },
			getBookmarks: async () => { seen.push(true); return []; }, getMemos: async () => { seen.push(true); return []; },
		} as never;
		const entity = {
			packLog: async (_log: unknown, _me: unknown, staff: boolean) => { seen.push(staff); return {}; },
			packLogs: async (_logs: unknown, _me: unknown, staff: boolean) => { seen.push(staff); return []; },
			packBookWithUser: async (_book: unknown, _me: unknown, staff: boolean) => { seen.push(staff); return {}; },
			packComments: async () => [], packBookmark: () => ({}), packMemo: () => ({}),
		} as never;
		const media = {
			showWork: async (_id: string, _me: string, staff: boolean) => { seen.push(staff); return {}; },
			showSession: async (_id: string, _me: string, staff: boolean) => { seen.push(staff); return {}; },
			listSessions: async (_me: string, options: { staffAccess: boolean }) => { seen.push(options.staffAccess); return []; },
			packSessions: async () => [],
			listComments: async (...args: unknown[]) => { seen.push(args[5]); return []; },
		} as never;
		return { seen, endpoints: {
			'comments': [new CommentsEndpoint(service, entity), { logId: 'r' }],
			'books/show': [new BookShowEndpoint(service, entity), { bookId: 'r' }],
			'logs/show': [new LogShowEndpoint({ findOneBy: async () => record } as never, service, entity), { logId: 'r' }],
			'media/works/show': [new WorkShowEndpoint(media), { workId: 'r' }],
			'media/sessions/show': [new SessionShowEndpoint(media), { sessionId: 'r' }],
			'media/sessions/list': [new SessionsListEndpoint(media), { workId: 'r' }],
			'media/comments/list': [new MediaCommentsEndpoint(media), { workId: 'r' }],
		} as Record<string, [{ exec: (...args: any[]) => Promise<unknown> }, object]> };
	}

	test.each(Object.keys(called().endpoints))('%s: アプリと Play のトークンではスタッフとして見せない', async name => {
		for (const [token, flash, staff] of [[null, null, true], [appToken, null, false], [null, flashToken, false]] as const) {
			const { seen, endpoints } = called();
			const [endpoint, params] = endpoints[name];
			await endpoint.exec(params, viewer, token, flash);
			expect(seen.length).toBeGreaterThan(0);
			expect(new Set(seen)).toEqual(new Set([staff]));
		}
	});

	test('scope: all は、アプリと Play のトークンでは一覧を読む前に断る', async () => {
		const list = vi.fn(async () => ({ items: [], nextCursor: null, hasMore: false })), listWorks = vi.fn(async () => []);
		const createQueryBuilder = vi.fn(() => recorder());
		const endpoints = [
			new ActivitiesEndpoint({ list } as never), new WorksListEndpoint({ listWorks, packWorks: async () => [] } as never),
			new BooksEndpoint({ createQueryBuilder } as never, { packBooks: async () => [] } as never, hatady({}, { staff: true }).service),
		] as { exec: (...args: any[]) => Promise<unknown> }[];
		for (const endpoint of endpoints) {
			await expect(endpoint.exec({ scope: 'all' }, viewer, null, flashToken)).rejects.toThrow();
			await expect(endpoint.exec({ scope: 'all' }, viewer, appToken, null)).rejects.toThrow();
			// 自分の一覧は今までどおり読める
			await expect(endpoint.exec({ scope: 'mine' }, viewer, null, flashToken)).resolves.toBeDefined();
			await expect(endpoint.exec({ scope: 'all' }, viewer, null, null)).resolves.toBeDefined();
		}
		expect(list).toHaveBeenCalledTimes(2);
		expect(listWorks).toHaveBeenCalledTimes(2);
	});

	test('まとめた一覧の scope: all も、アプリと Play のトークンでは読む前に断る', async () => {
		const listCollection = vi.fn(async () => ({ items: [], nextCursor: null }));
		const endpoint = new CollectionEndpoint({ listCollection } as never);
		await expect(endpoint.exec({ scope: 'all' }, viewer, null, flashToken)).rejects.toMatchObject({ code: 'NO_SUCH_HATADY_MEDIA' });
		await expect(endpoint.exec({ scope: 'all' }, viewer, appToken, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATADY_MEDIA' });
		expect(listCollection).not.toHaveBeenCalled();
		await expect(endpoint.exec({ scope: 'recent' }, viewer, appToken, null)).resolves.toBeDefined();
		await expect(endpoint.exec({ scope: 'all' }, viewer, null, null)).resolves.toBeDefined();
	});
});

describe('Hatady の通知の中身（AZ-08）', () => {
	test('ブロックの関係・凍結・削除の持ち主の題名と ID を出さず、自分の物とほかの人の物は出す', async () => {
		const pack = async (owner: string, state: Partial<State> = {}, blocked = false) => {
			const { service } = hatady({ [owner]: state });
			Object.assign(service, { userBlockingService: { checkBlocked: async () => blocked } });
			const row = { id: 'r', userId: owner, visibility: 'public', title: '題名' };
			const packer = Object.assign(Object.create(HatadyEntityService.prototype), {
				hatadyService: service, userEntityService: { packMany: async () => [{ id: 'actor' }] },
				hatadyLogsRepository: { findBy: async () => [row] }, hatadyCommentsRepository: { findBy: async () => [] },
				hatadyMediaWorksRepository: { findBy: async () => [{ ...row, kind: 'game' }], manager: { getRepository: () => ({ findBy: async () => [{ ...row, workSnapshot: { title: '題名', kind: 'game' } }] }) } },
			}) as HatadyEntityService;
			const base = { id: 'n', createdAt: new Date(), type: 'reply', notifierId: 'actor', isRead: false };
			const [log, work, session] = await packer.packNotifications([{ ...base, logId: 'r' }, { ...base, mediaWorkId: 'r' }, { ...base, mediaSessionId: 'r' }] as never, 'viewer');
			return [log.logId, log.logTitle, work.mediaWorkId, work.mediaTitle, session.mediaSessionId, session.mediaTitle];
		};
		const shown = ['r', '題名', 'r', '題名', 'r', '題名'], hidden = [null, null, null, null, null, null];
		expect(await pack('owner')).toEqual(shown);
		expect(await pack('owner', { isSuspended: true })).toEqual(hidden);
		expect(await pack('owner', { isDeleted: true })).toEqual(hidden);
		expect(await pack('owner', {}, true)).toEqual(hidden);
		expect(await pack('viewer', { isSuspended: true })).toEqual(shown);
	});
});

describe('Hatady のプロフィール（AZ-04・AZ-08）', () => {
	afterEach(() => { vi.useRealTimers(); });

	function show({ target = {}, staff = false, blocked = false, available = 5000 } = {}) {
		let served = 0;
		const list = vi.fn(async (_me: unknown, options: { limit: number; scope: string; sinceDate: number; untilDate?: number }) => {
			const items = Array.from({ length: Math.min(options.limit, available - served) }, (_, i) => ({ id: `a${served + i}` }));
			served += items.length;
			return { items, nextCursor: served < available ? `c${served}` : null, hasMore: served < available };
		});
		const endpoint = new UserShowEndpoint(
			{ findOneBy: async ({ id }: { id: string }) => ({ id, isSuspended: false, isDeleted: false, ...target }) } as never,
			{
				canModerate: async () => staff, isBlockedEitherDirection: async () => blocked, isFollowing: async () => true,
				getProfileAggregates: async () => ({ isFollowing: true }), getUserBooks: async () => [], getUserLogs: async () => [],
			} as never,
			{ packBooks: async () => [], packLogs: async () => [] } as never, { pack: async () => ({ id: 'owner' }) } as never,
			{ list } as never, { listWorks: async () => [], packWorks: async () => [] } as never,
		);
		return { list, exec: (params: object, token: unknown = null, flash: unknown = null) => endpoint.exec(params, viewer, token as never, flash as never) as Promise<{ activities: { id: string }[] }> };
	}

	test('最近の記録は 300 件で打ち切り、本人の今日の終わりまでにする', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T16:30:00Z') }); // JST では 26 日 1:30
		const { list, exec } = show();
		const result = await exec({ userId: 'owner', tzOffset: -540 });
		expect(result.activities.map(row => row.id)).toEqual(Array.from({ length: 300 }, (_, i) => `a${i}`));
		expect(list).toHaveBeenCalledTimes(3);
		const end = Date.parse('2026-12-27T00:00:00+09:00');
		for (const [, options] of list.mock.calls) expect(options).toMatchObject({ scope: 'following', sinceDate: end - 7 * DAY, untilDate: end - 1 });
	});

	test('上限より少なければ全件を返す', async () => {
		expect((await show({ available: 130 }).exec({ userId: 'owner' })).activities).toHaveLength(130);
	});

	test.each([{ isSuspended: true }, { isDeleted: true }])('凍結・削除した利用者は、本人とスタッフのほかには noSuchUser: %j', async target => {
		await expect(show({ target }).exec({ userId: 'owner' })).rejects.toMatchObject({ code: 'NO_SUCH_USER' });
		await expect(show({ target, staff: true }).exec({ userId: 'owner' }, appToken)).rejects.toMatchObject({ code: 'NO_SUCH_USER' });
		await expect(show({ target, staff: true }).exec({ userId: 'owner' }, null, flashToken)).rejects.toMatchObject({ code: 'NO_SUCH_USER' });
		await expect(show({ target, staff: true, available: 1 }).exec({ userId: 'owner' })).resolves.toMatchObject({ activities: [{ id: 'a0' }] });
		await expect(show({ target, available: 1 }).exec({})).resolves.toMatchObject({ activities: [{ id: 'a0' }] });
	});
});

describe('Hatady のフォロー・フォロワーの一覧（AZ-10）', () => {
	function following({ user = { isSuspended: false, isDeleted: false } as object | null, blocked = false, staff = false } = {}) {
		const getFollowingUserIds = vi.fn(async () => ['friend']), getFollowerUserIds = vi.fn(async () => ['friend']);
		const endpoint = new FollowingListEndpoint(
			{ findOneBy: async ({ id }: { id: string }) => user && { id, ...user }, findBy: async () => [{ id: 'friend' }] } as never,
			{ createQueryBuilder: () => recorder([{ followeeId: 'friend' }]) } as never,
			{ getFollowingUserIds, getFollowerUserIds, canModerate: async () => staff, isBlockedEitherDirection: async () => blocked } as never,
			{ packMany: async () => [{ id: 'friend' }] } as never,
		);
		return { getFollowingUserIds, getFollowerUserIds, exec: (params: object, token: unknown = null, flash: unknown = null) => endpoint.exec(params, viewer, token as never, flash as never) };
	}

	const list = [{ user: { id: 'friend' }, isFollowing: true, isMe: false }];

	test.each(['following', 'followers'])('%s: ブロックの関係・凍結・削除・存在しない相手は、つながりを読む前に noSuchUser', async type => {
		for (const options of [{ blocked: true }, { user: { isSuspended: true, isDeleted: false } }, { user: { isSuspended: false, isDeleted: true } }, { user: null }]) {
			const f = following(options);
			await expect(f.exec({ userId: 'owner', type }), JSON.stringify(options)).rejects.toMatchObject({ code: 'NO_SUCH_USER' });
			expect(f.getFollowingUserIds).not.toHaveBeenCalled();
			expect(f.getFollowerUserIds).not.toHaveBeenCalled();
		}
		expect(await following().exec({ userId: 'owner', type })).toEqual(list);
	});

	test('本人とスタッフは今までどおり見え、アプリと Play のトークンではスタッフ扱いにしない', async () => {
		expect(await following({ blocked: true }).exec({})).toEqual(list);
		expect(await following({ blocked: true }).exec({ userId: 'viewer' })).toEqual(list);
		expect(await following({ blocked: true, staff: true }).exec({ userId: 'owner' })).toEqual(list);
		await expect(following({ blocked: true, staff: true }).exec({ userId: 'owner' }, appToken)).rejects.toMatchObject({ code: 'NO_SUCH_USER' });
		await expect(following({ blocked: true, staff: true }).exec({ userId: 'owner' }, null, flashToken)).rejects.toMatchObject({ code: 'NO_SUCH_USER' });
	});
});

describe('Hatady の詳しい統計（AZ-01）', () => {
	type Row = { id: string; kind: string; occurredAt: Date; startedAt: string | null; seconds: number | null; subject: string; tag: string | null; tags: string[]; calories: number | null };
	const KINDS = ['study', 'movie', 'game', 'exercise', 'work', 'cooking'];
	const book = { select: () => book, where: () => book, andWhere: () => book, getRawMany: async () => [] } as Record<string, () => unknown>;

	function detail(rows: Row[], months: number, tz: number, kind = 'all') {
		const service = Object.create(HatadyService.prototype) as HatadyService;
		Object.assign(service, { hatadyLogsRepository: { findBy: async () => [] }, hatadyBooksRepository: { createQueryBuilder: () => book } });
		Object.defineProperty(service, 'summaryRecords', { value: async () => rows });
		return service.getStatsDetail('owner', months, tz, kind);
	}

	function sample(count: number, subjectOf: (i: number) => string): Row[] {
		return Array.from({ length: count }, (_, i) => ({
			id: `r${i}`, kind: KINDS[(i * 7) % KINDS.length], occurredAt: new Date(Date.now() - ((i * 37) % 800 - 40) * DAY - i * 1234567), startedAt: i % 3 === 0 ? '12:34' : null,
			seconds: i % 5 === 0 ? null : (i * 61) % 5000, subject: subjectOf(i), tag: null, tags: i % 2 === 0 ? ['effort', `t${i % 4}`] : [], calories: null,
		}));
	}

	// 直す前の数え方。分野と月の組ごとに全件を見直す。
	function reference(rows: Row[], months: string[], tz: number) {
		const monthOf = (row: Row) => new Date(row.occurredAt.getTime() - tz * 60000).toISOString().slice(0, 7);
		const sum = (part: Row[]) => part.reduce((total, row) => total + (row.seconds ?? 0), 0);
		return {
			monthlyTotals: months.map(month => { const part = rows.filter(row => monthOf(row) === month); return { month, seconds: sum(part), minutes: sum(part) / 60, count: part.length, timedCount: part.filter(row => row.seconds != null).length }; }),
			subjectTrend: [...new Set(rows.map(row => row.subject))].map(subject => ({ subject, monthly: months.map(month => { const seconds = sum(rows.filter(row => row.subject === subject && monthOf(row) === month)); return { month, seconds, minutes: seconds / 60 }; }) })),
			activityKinds: KINDS.map(kind => { const part = rows.filter(row => row.kind === kind); return { kind, count: part.length, seconds: sum(part), timedCount: part.filter(row => row.seconds != null).length }; }),
			traits: KINDS.map(kind => {
				const part = rows.filter(row => row.kind === kind);
				return { kind, genres: [...new Set(part.map(row => row.subject))].filter(name => name !== '').map(name => ({ name, tags: [...new Set(part.filter(row => row.subject === name).flatMap(row => row.tags))] })) };
			}),
		};
	}

	test.each([[1, 0, 'all'], [6, -540, 'all'], [24, 300, 'all'], [24, -540, 'study']] as const)('返す値と並びは前の数え方と同じ: %d か月・tz %d・%s', async (months, tz, kind) => {
		const rows = sample(400, i => ['数学', '英語', '', '読書', `分野${i % 9}`][i % 5]);
		const result = await detail(rows, months, tz, kind);
		const list = result.monthlyTotals.map(row => row.month);
		expect(list).toHaveLength(months);
		const since = Date.parse(`${list[0]}-01T00:00:00Z`) + tz * 60000;
		const target = rows.filter(row => row.occurredAt.getTime() >= since && (kind === 'all' || row.kind === kind));
		expect(target.length).toBeGreaterThan(5);
		expect(result).toMatchObject(reference(target, list, tz));
	});

	test('分野ごとの推移は、合計時間の長い 100 分野だけを、今までと同じ並びで返す', async () => {
		const extra = 20, count = HATADY_SUBJECT_TREND_MAX + extra;
		// 並べ替えの順と記録の順が違うように、時間の短い分野を間に混ぜる
		const secondsOf = (i: number) => i % 6 === 0 ? 1 : 1000 + i;
		const rows = Array.from({ length: count }, (_, i): Row => ({ id: `r${i}`, kind: 'study', occurredAt: new Date(), startedAt: null, seconds: secondsOf(i), subject: `s${i}`, tag: null, tags: [], calories: null }));
		const result = await detail(rows, 1, 0);
		expect(result.subjectTrend.map(row => row.subject)).toEqual(rows.filter((_, i) => i % 6 !== 0).map(row => row.subject));
		// ほかの集計は全件のまま
		expect(result.monthlyTotals[0]).toMatchObject({ count, seconds: rows.reduce((total, row) => total + row.seconds!, 0) });
	});

	test('分野がすべて違っても、1 件を見る回数は件数で増えない', async () => {
		const reads = async (count: number) => {
			let total = 0;
			const rows = sample(count, i => `s${i}`).map(row => {
				const { subject } = row;
				return Object.defineProperty(row, 'subject', { get: () => { total++; return subject; } });
			});
			await detail(rows, 24, 0);
			return total / count;
		};
		expect(await reads(400)).toBeLessThan(10);
		expect(await reads(800)).toBeLessThan(10);
	});
});
