/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { AntennaService } from '@/core/AntennaService.js';
import { HataSpongeService, SPONGE_DAILY_PUBLISH_MAX, SPONGE_WORK_MAX } from '@/core/HataSpongeService.js';
import { HATASK_FLOWER_REMOVED_TODO_MAX, HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { HataskRankingService } from '@/core/HataskRankingService.js';
import { HatadyActivityService } from '@/core/HatadyActivityService.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import { HatadyService } from '@/core/HatadyService.js';
import { HatadyEntityService } from '@/core/entities/HatadyEntityService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { QueryService } from '@/core/QueryService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { ANTENNA_MAX_USERS } from '@/misc/antenna-limits.js';
import { MiAntenna, MiBlocking, MiUser, MiUserProfile } from '@/models/_.js';
import { MiHatadyBook } from '@/models/HatadyBook.js';
import { MiHatadyComment } from '@/models/HatadyComment.js';
import { MiHatadyLog } from '@/models/HatadyLog.js';
import { MiHatadyMediaComment } from '@/models/HatadyMediaComment.js';
import { MiHatadyMediaSession } from '@/models/HatadyMediaSession.js';
import { MiHatadyMediaWork } from '@/models/HatadyMediaWork.js';
import { MiHatadyNotification } from '@/models/HatadyNotification.js';
import { MiHataskEvent } from '@/models/HataskEvent.js';
import { MiHataskFlower } from '@/models/HataskFlower.js';
import BooksEndpoint from '@/server/api/endpoints/hata/hatady/books.js';
import TimelineEndpoint from '@/server/api/endpoints/hata/hatady/timeline.js';
import EventListEndpoint from '@/server/api/endpoints/hatask/events/list.js';
import EventRsvpEndpoint from '@/server/api/endpoints/hatask/events/rsvp.js';
import FlowerListEndpoint from '@/server/api/endpoints/hatask/flowers/list.js';
import FlowerSyncEndpoint from '@/server/api/endpoints/hatask/flowers/sync.js';

// SQLite や SQL の文字列で見ていた条件と上限を、本物の PostgreSQL で流して確かめる。
const NAMES = ['viewer', 'friend', 'blocked', 'blocker', 'suspended', 'deleted'] as const;
type Name = typeof NAMES[number];
const day = 24 * 60 * 60 * 1000;

let app: TestingModule;
let db: DataSource;
const users = {} as Record<Name, string>;
const id = () => genAidx(Date.now());
const insert = <T extends ObjectLiteral>(entity: EntityTarget<T>, row: object) => db.getRepository(entity).insert(row as never);
const as = (name: Name) => ({ id: users[name], host: null, isSuspended: false, isDeleted: false }) as never;
const nameOf = (userId: unknown) => NAMES.find(name => users[name] === userId);

beforeAll(async () => {
	app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
	await app.init();
	db = app.get(DI.db);
	for (const name of NAMES) {
		users[name] = id();
		await insert(MiUser, { id: users[name], username: name, usernameLower: name, isSuspended: name === 'suspended', isDeleted: name === 'deleted' });
		await insert(MiUserProfile, { userId: users[name], hataskFlowerVisibility: 'public' });
	}
	await insert(MiBlocking, { id: id(), blockerId: users.viewer, blockeeId: users.blocked });
	await insert(MiBlocking, { id: id(), blockerId: users.blocker, blockeeId: users.viewer });
}, 120000);
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => { await app?.close(); });

test('Hatady：凍結・削除・ブロックの相手の物は、どの一覧にも出ない', async () => {
	const now = new Date();
	const common = { createdAt: now, updatedAt: now };
	const targets = { log: id(), work: id() };
	await insert(MiHatadyLog, { id: targets.log, createdAt: now, studiedAt: now, userId: users.friend, title: 't', subject: 's', visibility: 'public', isPublic: true });
	await insert(MiHatadyMediaWork, { id: targets.work, ...common, userId: users.friend, kind: 'movie', title: 'w', visibility: 'public' });
	for (const name of NAMES) {
		const userId = users[name];
		await insert(MiHatadyBook, { id: id(), ...common, userId, title: name, visibility: 'public', coverColorIndex: 1 });
		await insert(MiHatadyLog, { id: id(), createdAt: now, studiedAt: now, userId, title: name, subject: 's', visibility: 'public', isPublic: true });
		await insert(MiHatadyMediaWork, { id: id(), ...common, userId, kind: 'movie', title: name, visibility: 'public' });
		await insert(MiHatadyMediaSession, { id: id(), ...common, userId, workId: null, kind: 'game_play', occurredAt: now, visibility: 'public' });
		await insert(MiHatadyComment, { id: id(), createdAt: now, logId: targets.log, userId, text: name });
		await insert(MiHatadyMediaComment, { id: id(), ...common, workId: targets.work, userId, text: name });
		await insert(MiHatadyNotification, { id: id(), createdAt: now, notifieeId: users.viewer, notifierId: userId, type: 'follow' });
	}
	await insert(MiHatadyNotification, { id: id(), createdAt: now, notifieeId: users.viewer, notifierId: null, type: 'goal' });

	const hatady = app.get(HatadyService);
	const media = app.get(HatadyMediaService);
	const names = (rows: { userId?: unknown }[]) => [...new Set(rows.map(row => nameOf(row.userId)))].sort();
	const books = new BooksEndpoint(app.get(DI.hatadyBooksRepository), app.get(HatadyEntityService), hatady);
	const timeline = new TimelineEndpoint(app.get(DI.hatadyLogsRepository), hatady, app.get(HatadyEntityService));

	expect(names(await media.listWorks(users.viewer, users.viewer, { scope: 'public', limit: 100 }))).toEqual(['friend', 'viewer']);
	expect(names(await media.listComments(users.viewer, targets.work, undefined, 100) as never)).toEqual(['friend', 'viewer']);
	expect(names(await hatady.getComments(targets.log, users.viewer))).toEqual(['friend', 'viewer']);
	expect(names(await books.exec({ scope: 'public', limit: 100 }, as('viewer'), null, null) as never)).toEqual(['friend', 'viewer']);
	expect(names(await timeline.exec({ type: 'recent', limit: 100 }, as('viewer'), null, null) as never)).toEqual(['friend', 'viewer']);
	const activities = await app.get(HatadyActivityService).list({ id: users.viewer } as MiUser, { scope: 'public', limit: 100 });
	// 記録（6 人分と 1 件）とセッション（6 人分）のうち、見えるのは friend 3 件と viewer 2 件
	expect(activities.items).toHaveLength(5);

	const notifications = await hatady.getNotifications(users.viewer, { limit: 100 });
	expect(notifications.map(row => nameOf(row.notifierId))).toEqual([undefined, 'friend', 'viewer']);
	expect(await hatady.getUnreadNotificationCount(users.viewer)).toBe(3);
});

test('Hatask の予定：一覧と参加の回答は、作者の凍結・削除とブロックを両方向で見る', async () => {
	const events = {} as Record<Name, string>;
	for (const name of NAMES) {
		events[name] = id();
		await insert(MiHataskEvent, { id: events[name], userId: users[name], title: name, date: '2099-01-01', createdAt: new Date(), visibility: name === 'deleted' ? 'specified' : 'public', visibleUserIds: name === 'deleted' ? [users.viewer] : [] });
	}
	const list = new EventListEndpoint(app.get(DI.hataskEventsRepository), app.get(DI.hataskRsvpsRepository), app.get(DI.usersRepository));
	const titles = async (name: Name, params = {}) => (await list.exec(params, as(name), null, null) as unknown as { title: string }[]).map(event => event.title).sort();
	for (const params of [{}, { includeExpired: true }]) {
		expect(await titles('viewer', params)).toEqual(['friend', 'viewer']);
		expect(await titles('blocked', params)).toEqual(['blocked', 'blocker', 'friend']);
	}

	const rsvp = new EventRsvpEndpoint(db, { gen: id } as never);
	await expect(rsvp.exec({ eventId: events.friend, status: 'going' }, as('viewer'), null, null)).resolves.toMatchObject({ status: 'going' });
	for (const name of ['blocked', 'blocker', 'suspended', 'deleted'] as const) {
		await expect(rsvp.exec({ eventId: events[name], status: 'going' }, as('viewer'), null, null)).rejects.toMatchObject({ code: 'NO_SUCH_EVENT' });
	}
});

test('Hatask の花：同期・一覧・順位は、サーバーに移る前の花と収穫記録のある花だけを数える', async () => {
	const now = Date.now();
	const ledgerAt = new Date(now - 2 * 60_000);
	await db.query('INSERT INTO hatask_drop_ledger("userId",source,"sourceId",day,title,"createdAt") VALUES($1,$2,$3,$4,$5,$6)', [users.viewer, 'todo', 'first', '2026-01-01', null, ledgerAt]);
	const flower = (clientFlowerId: string, at: number, name = clientFlowerId) => ({ clientFlowerId, emoji: '🌷', name, hanakotoba: '', harvestedAt: new Date(at).toISOString() });
	const sync = new FlowerSyncEndpoint(app.get(DI.hataskFlowersRepository), { gen: id } as never);
	const old = now - 3 * 60_000;
	expect(await sync.exec({ flowers: [flower('old', old), flower('forged', now - 60_000), flower('future', now + day)] }, as('friend'), null, null)).toEqual({ synced: 1 });
	// 同期済みの花は、名前だけが変わり、収穫の日時は最初のまま
	expect(await sync.exec({ flowers: [flower('old', now, 'renamed')] }, as('friend'), null, null)).toEqual({ synced: 1 });
	expect(await db.getRepository(MiHataskFlower).findBy({ userId: users.friend })).toEqual([expect.objectContaining({ clientFlowerId: 'old', name: 'renamed', harvestedAt: new Date(old) })]);
	// 前から入っていた、収穫記録の無い新しい花と、未来の日時の花
	for (const [key, at] of [['stored', now - 60_000], ['tomorrow', now + day]] as const) await insert(MiHataskFlower, { id: id(), userId: users.friend, ...flower(key, at), harvestedAt: new Date(at) });

	const list = new FlowerListEndpoint(app.get(DI.hataskFlowersRepository), app.get(DI.userProfilesRepository), app.get(DI.followingsRepository), app.get(QueryService), app.get(UserEntityService));
	const listed = JSON.stringify(await list.exec({}, as('viewer'), null, null));
	expect(listed).toContain('stored');
	expect(listed).not.toContain('tomorrow');

	const ranking = new HataskRankingService({ get: async () => null, set: async () => 'OK' } as never, app.get(DI.userProfilesRepository), {} as never, {} as never);
	const { scores } = await (ranking as never as { collectSnapshot: (key: string, period: string, now: Date) => Promise<{ scores: { userId: string; metric: string; value: number }[] }> }).collectSnapshot('key', 'month', new Date(now));
	const month = new Date(old).getMonth() === new Date(now).getMonth();
	expect(scores.filter(row => row.metric === 'flower')).toEqual(month ? [{ userId: users.friend, metric: 'flower', value: 1 }] : []);
});

test('Hatask の ToDo の初出の記録：今の ToDo と、消した分の新しい順の上限だけを残す', async () => {
	const flowers = app.get(HataskFlowerV2Service);
	const extra = 50;
	await db.query('INSERT INTO hatask_flower_todo("userId",id,"createdAt") SELECT $1,\'old\'||i,$2::timestamptz + i * interval \'1 second\' FROM generate_series(1,$3::int) i', [users.viewer, new Date('2026-01-01T00:00:00Z'), HATASK_FLOWER_REMOVED_TODO_MAX + extra]);
	await db.query('INSERT INTO hatask_flower_todo("userId",id,"createdAt") VALUES($1,\'old1\',now())', [users.friend]);
	const todo = (key: string, done = false) => ({ id: key, text: key, done });
	const save = (previous: object[], next: object[]) => db.transaction(manager => flowers.onTodosCommitted(manager, users.viewer, previous as never, next as never));

	// いちばん古い old1 も、今の ToDo にあれば残る
	await save([], [todo('old1'), todo('new')]);
	const count = async (userId: string) => (await db.query('SELECT count(*)::int AS n, count(*) FILTER (WHERE id IN (\'old1\',\'new\'))::int AS kept, min("createdAt") FILTER (WHERE id NOT IN (\'old1\',\'new\')) AS oldest FROM hatask_flower_todo WHERE "userId"=$1', [userId]))[0];
	expect(await count(users.viewer)).toEqual({ n: HATASK_FLOWER_REMOVED_TODO_MAX + 2, kept: 2, oldest: new Date(Date.parse('2026-01-01T00:00:00Z') + (extra + 1) * 1000) });
	expect((await count(users.friend)).n).toBe(1);
	expect(await save([todo('old1'), todo('new')], [todo('old1', true), todo('new', true)])).toMatchObject({ old1: { granted: true }, new: { granted: false, why: 'young' } });
});

describe('スポンジ工房の公開の上限', () => {
	const mold = { width: 8, height: 6, data: Buffer.alloc(8 * 6 * 4, 77).toString('base64'), title: 'w', access: 'view' as const };
	const fill = (name: Name, count: number, createdAt: Date) => db.query('INSERT INTO hata_sponge_work(id,"authorId","createdAt",title,thumbnail,frame) SELECT $1||i,$2,$3,\'w\',\'{}\',\'{}\' FROM generate_series(1,$4::int) i', [`sp${name}`, users[name], createdAt, count]);
	const publish = async (name: Name, times: number) => {
		const results = await Promise.allSettled(Array.from({ length: times }, () => app.get(HataSpongeService).publish(as(name), mold, null, null)));
		return { ok: results.filter(result => result.status === 'fulfilled').length, codes: [...new Set(results.flatMap(result => result.status === 'rejected' ? [result.reason.code ?? String(result.reason)] : []))] };
	};

	test('同時に送っても、公開できる数の合計を超えない', async () => {
		await fill('viewer', SPONGE_WORK_MAX - 2, new Date(Date.now() - 2 * day));
		expect(await publish('viewer', 6)).toEqual({ ok: 2, codes: ['SPONGE_TOO_MANY_WORKS'] });
	});

	test('24 時間の数も、同時に送って超えない', async () => {
		await fill('friend', SPONGE_DAILY_PUBLISH_MAX - 1, new Date(Date.now() - 60_000));
		expect(await publish('friend', 4)).toEqual({ ok: 1, codes: ['RATE_LIMIT_EXCEEDED'] });
	});
});

test('アンテナ：引っ越しで、保存できる件数を超えて足さない', async () => {
	const antennas = { room: id(), full: id() };
	const base = { userId: users.viewer, lastUsedAt: new Date(), name: 'a', src: 'users', keywords: [], excludeKeywords: [], withFile: false };
	await insert(MiAntenna, { ...base, id: antennas.room, users: ['@friend'] });
	await insert(MiAntenna, { ...base, id: antennas.full, users: ['@friend', ...Array.from({ length: ANTENNA_MAX_USERS - 1 }, (_, i) => `@u${i}`)] });
	const service = app.get(AntennaService);
	vi.spyOn(service, 'getAntennas').mockImplementation(async () => await db.getRepository(MiAntenna).find());
	await service.onMoveAccount({ username: 'friend', host: null } as MiUser, { username: 'moved', host: 'remote.test' } as MiUser);
	const saved = async (antennaId: string) => (await db.getRepository(MiAntenna).findOneByOrFail({ id: antennaId })).users;
	expect(await saved(antennas.room)).toEqual(['@friend', '@moved@remote.test']);
	expect(await saved(antennas.full)).toHaveLength(ANTENNA_MAX_USERS);
});
