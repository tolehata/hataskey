/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 通知文のテストと、本物の PostgreSQL・Redis を使う配信のテスト。
 * 配信のテストは、使い捨ての DB を用意して次の2つを指定したときだけ動く（なければ飛ばす）。
 *   HATASK_REMINDER_TEST_DB=postgres://postgres@host:5432/hatask_reminder_verify
 *   HATASK_REMINDER_TEST_REDIS=redis://host:6379
 * 本番・開発の DB を指定しないこと。DB 名は hatask_reminder_verify に限る。
 */

import { Redis } from 'ioredis';
import { DataSource, type EntityManager } from 'typeorm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { composeHataskReminder, HataskReminderProcessorService } from '@/queue/processors/HataskReminderProcessorService.js';
import { collectHataskEventReminders, collectHataskRsvpReminders, planHataskReminderDeliveries, type HataskReminderDelivery } from '@/misc/hatask-reminder.js';
import { refreshHataskReminderCursor, touchHataskRsvpCursors } from '@/core/hatask-reminder-cursor.js';
import { IdService } from '@/core/IdService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import { entities } from '@/postgres.js';
import { MiRegistryItem } from '@/models/RegistryItem.js';
import CommitEndpoint from '@/server/api/endpoints/hatask/planner/commit.js';
import BatchCommitEndpoint from '@/server/api/endpoints/hatask/planner/commit-batch.js';
import RsvpEndpoint from '@/server/api/endpoints/hatask/events/rsvp.js';
import UpdateEventEndpoint from '@/server/api/endpoints/hatask/events/update.js';
import { hashHataskEvent } from '@/server/api/endpoints/hatask/events/_shared.js';
import { MiHataskEvent } from '@/models/HataskEvent.js';
import { MiHataskRsvp } from '@/models/HataskRsvp.js';
import { MiUser } from '@/models/User.js';
import { HATASK_PLANNER_SHADOW_KEY, hashPlannerValue } from '@/server/api/endpoints/hatask/planner/_shared.js';
import { HataskReminderCursor1794873600000 } from '../../migration/1794873600000-hatask-reminder-cursor.js';
import { HataskRsvpReminderCursor1795564800000 } from '../../migration/1795564800000-hatask-rsvp-reminder-cursor.js';

// 未読の通知をプッシュするまでの2秒待ち。ここでは Redis に届いたかだけを見る
vi.mock('node:timers/promises', () => ({ setTimeout: () => new Promise(() => {}) }));

const databaseUrl = process.env.HATASK_REMINDER_TEST_DB;
const redisUrl = process.env.HATASK_REMINDER_TEST_REDIS;
const enabled = databaseUrl != null && redisUrl != null;

const event = {
	id: 'event-a', title: '定例', emoji: '💼', date: '2026-11-25', dateEnd: '2026-11-25', timeStart: '14:00', timeEnd: '15:00',
	allDay: false, notify: true, notifyTimings: ['15分前'], recurrence: { frequency: 'none', interval: 1 }, archivedAt: null,
};
const todo = { id: 'todo-a', text: '提出', done: false, due: '2026-11-25', time: '13:45', archivedAt: null };
/** 通知の時刻（日本時間 13:45） */
const fire = Date.parse('2026-11-25T04:45:00Z');
const hour = 3_600_000;

describe('通知文', () => {
	const deliver = (patch: object, late = false): HataskReminderDelivery => {
		const [delivery] = planHataskReminderDeliveries(collectHataskEventReminders([{ ...event, ...patch }], 'Asia/Tokyo', fire - 6 * hour, fire), fire - 6 * hour + 1);
		if (delivery.type !== 'single') throw new Error('unexpected');
		return { ...delivery, late };
	};

	test('予定', () => {
		expect(composeHataskReminder(deliver({}), 'ja-JP')).toEqual({ header: '定例', body: '15分前です（14:00〜15:00）', link: '/hatask?notice=calendar' });
		expect(composeHataskReminder(deliver({ timeEnd: '' }), 'ja-JP').body).toBe('15分前です（14:00）');
		expect(composeHataskReminder(deliver({ allDay: true }), 'ja-JP').body).toBe('15分前です（終日）');
		expect(composeHataskReminder(deliver({ title: '' }), 'ja-JP').header).toBeNull();
		expect(composeHataskReminder(deliver({}), 'en-US').body).toBe('15 minutes before (14:00-15:00)');
		expect(composeHataskReminder(deliver({}), 'zh-CN').body).toBe('提前15分钟提醒（14:00至15:00）');
	});

	test('参加する共有予定。終日は日付で伝える', () => {
		const shared = { id: 'e', ownerId: 'o', title: '花見', emoji: '🌸', date: '2026-11-25', timeStart: '14:00', timeEnd: '15:00', allDay: false, deliverable: true };
		const compose = (patch: object, now: number) => {
			const [delivery] = planHataskReminderDeliveries(collectHataskRsvpReminders([{ ...shared, ...patch }], new Map(), now - 60_000, now), now);
			return composeHataskReminder(delivery, 'ja-JP');
		};
		expect(compose({}, Date.parse('2026-11-25T04:30:00Z'))).toEqual({ header: '花見', body: '30分前です（14:00〜15:00）', link: '/hatask?notice=calendar' });
		expect(compose({}, Date.parse('2026-11-24T05:00:00Z')).body).toBe('1日前です（14:00〜15:00）');
		expect(compose({ allDay: true }, Date.parse('2026-11-24T23:30:00Z')).body).toBe('11/25（終日）の予定です');
		expect(composeHataskReminder({ type: 'batch', key: 'k', kind: 'rsvp', count: 6 }, null)).toEqual({ header: '予定の通知が6件あります', body: 'Hataskのカレンダーで確認できます', link: '/hatask?notice=calendar' });
	});

	test('遅れて届くときは「15分前」と書かない', () => {
		expect(composeHataskReminder(deliver({}, true), 'ja-JP').body).toBe('11/25（14:00〜15:00）の予定です');
		expect(composeHataskReminder(deliver({ allDay: true }, true), 'ja-JP').body).toBe('11/25（終日）の予定です');
	});

	test('題名の中の { } は置き換えず、長い題名は切る', () => {
		expect(composeHataskReminder(deliver({ title: '{timing}{range}' }), 'ja-JP').header).toBe('{timing}{range}');
		expect([...composeHataskReminder(deliver({ title: '🌸'.repeat(500) }), 'ja-JP').header ?? '']).toHaveLength(201);
	});

	test('ToDo とまとめ通知。未対応の言語は日本語', () => {
		const single = (reminder: object) => composeHataskReminder({ type: 'single', key: 'k', late: false, reminder } as HataskReminderDelivery, 'xx-XX');
		expect(single({ kind: 'todo', text: '提出', time: '13:45' })).toEqual({ header: '提出', body: 'ToDoの期日です（13:45）', link: '/hatask?notice=todo' });
		expect(single({ kind: 'todo-day', count: 4, texts: ['一', '二', '三'] })).toEqual({ header: '今日が期日のToDoが4件あります', body: '一 / 二 / 三', link: '/hatask?notice=todo' });
		expect(composeHataskReminder({ type: 'batch', key: 'k', kind: 'event', count: 6 }, null)).toEqual({ header: '予定の通知が6件あります', body: 'Hataskのカレンダーで確認できます', link: '/hatask?notice=calendar' });
		expect(composeHataskReminder({ type: 'batch', key: 'k', kind: 'todo', count: 7 }, null)).toEqual({ header: 'ToDoの通知が7件あります', body: 'HataskのToDoで確認できます', link: '/hatask?notice=todo' });
	});
});

describe('配信の失敗', () => {
	test('同じ行を一度の処理で二度取らず、失敗のログに内容を出さない', async () => {
		const logger = { error: vi.fn() };
		const query = vi.fn(async (sql: string, params: unknown[]) => {
			// 何度調べても時刻が来ている行
			if (sql.includes('FOR UPDATE')) return (params[1] as string[]).includes('alice:event') ? [] : [{ userId: 'alice', kind: 'event', processedUntil: new Date(0), failureCount: 0 }];
			throw new Error('秘密の予定');
		});
		const db = { transaction: async (run: (manager: unknown) => unknown) => await run({ query }), query: vi.fn() };
		const service = new HataskReminderProcessorService(db as never, {} as never, {} as never, { logger } as never);
		await service.process();
		expect(query.mock.calls.filter(([sql]) => sql.includes('FOR UPDATE'))).toHaveLength(2);
		expect(db.query).toHaveBeenCalledTimes(1);
		expect(logger.error).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(logger.error.mock.calls)).not.toContain('秘密');
	});

	test('次の時刻が進まなければ、書き込まずに失敗として待たせる', async () => {
		const logger = { error: vi.fn() };
		const writes: unknown[][] = [];
		const query = vi.fn(async (sql: string, params: unknown[]) => {
			if (sql.includes('FOR UPDATE')) return (params[1] as string[]).length > 0 ? [] : [{ userId: 'alice', kind: 'event', processedUntil: new Date(0), failureCount: 0 }];
			writes.push(params);
			return [];
		});
		const db = { transaction: async (run: (manager: unknown) => unknown) => await run({ query }), query: vi.fn() };
		const service = new HataskReminderProcessorService(db as never, {} as never, {} as never, { logger } as never);
		vi.spyOn(service as never as { deliver: () => Promise<number> }, 'deliver').mockResolvedValue(Date.now() - 1);
		await service.process();
		expect(writes).toEqual([]);
		expect(db.query).toHaveBeenCalledTimes(1);
		expect(logger.error.mock.calls[0][1]).toMatchObject({ error: 'RangeError' });
	});

	test('行を取る前の失敗（DB の停止など）は、ジョブの失敗にする', async () => {
		const db = { transaction: async () => { throw new Error('down'); }, query: vi.fn() };
		const service = new HataskReminderProcessorService(db as never, {} as never, {} as never, { logger: { error: vi.fn() } } as never);
		await expect(service.process()).rejects.toThrow('down');
		expect(db.query).not.toHaveBeenCalled();
	});
});

describe.skipIf(!enabled)('本物の PostgreSQL と Redis', () => {
	let db: DataSource;
	let redis: Redis;
	let notification: NotificationService;
	const muted = new Set<string>();
	const idService = new IdService({ id: 'aidx' } as never);
	const logger = { error: vi.fn() };
	const events = { publishMainStream: vi.fn() };
	const flower = { onTodosCommitted: async () => ({}), onJournalCommitted: async () => undefined };
	let sequence = 0;

	const createProcessor = (service: unknown = notification, source: unknown = db) => new HataskReminderProcessorService(source as never, service as never, {} as never, { logger } as never);
	const registry = () => new RegistryApiService(flower as never, db.getRepository(MiRegistryItem) as never, idService, events as never);
	const commit = () => new CommitEndpoint(db, idService, flower as never);
	const batch = () => new BatchCommitEndpoint(db, idService, flower as never);

	async function createUser(host: string | null = null): Promise<string> {
		const id = `user${String(++sequence).padStart(6, '0')}`;
		await db.query('INSERT INTO "user" (id, username, "usernameLower", host) VALUES ($1::varchar, $1::varchar, $1::varchar, $2)', [id, host]);
		await db.query('INSERT INTO user_profile ("userId", lang) VALUES ($1, $2)', [id, 'ja-JP']);
		return id;
	}

	async function put(userId: string, key: string, value: unknown): Promise<void> {
		await db.query('INSERT INTO registry_item (id, "updatedAt", "userId", domain, scope, key, value) VALUES ($1, now(), $2, NULL, ARRAY[\'client\', \'hatask\'], $3, $4::jsonb)', [idService.gen(), userId, key, JSON.stringify(value)]);
	}

	async function revision(userId: string, key: string): Promise<string | null> {
		const row = await db.getRepository(MiRegistryItem).findOneBy({ userId, key });
		return row == null ? null : `${row.updatedAt.toISOString()}:${hashPlannerValue(row.value)}`;
	}

	async function save(userId: string, collection: 'events' | 'todos', value: object[]): Promise<void> {
		await commit().exec({ collection, expectedRevision: await revision(userId, collection), value } as never, { id: userId } as never, null, null);
	}

	async function cursor(userId: string, kind = 'event'): Promise<{ next: number | null; until: number; failures: number } | null> {
		const [row] = await db.query('SELECT * FROM hatask_reminder_cursor WHERE "userId" = $1 AND kind = $2', [userId, kind]);
		return row == null ? null : { next: row.nextFireAt?.getTime() ?? null, until: row.processedUntil.getTime(), failures: row.failureCount };
	}

	async function inbox(userId: string): Promise<{ customHeader: string; customBody: string; customLink: string }[]> {
		return (await redis.xrange(`notificationTimeline:${userId}`, '-', '+')).map(([, fields]) => JSON.parse(fields[1]));
	}

	const at = (time: number) => vi.setSystemTime(time);
	let eventSequence = 0;

	async function createEvent(ownerId: string, patch: Partial<MiHataskEvent> = {}): Promise<string> {
		const id = `shared${String(++eventSequence).padStart(6, '0')}`;
		await db.getRepository(MiHataskEvent).insert({ id, userId: ownerId, title: '花見', emoji: '🌸', date: '2026-11-25', dateEnd: '2026-11-25', timeStart: '14:15', timeEnd: '15:00', allDay: false, rsvp: true, visibility: 'public', visibleUserIds: [], createdAt: new Date(), ...patch });
		return id;
	}

	async function rsvp(eventId: string, userId: string, status: string): Promise<void> {
		await new RsvpEndpoint(db, idService).exec({ eventId, status } as never, { id: userId } as never, null, null);
	}

	async function updateEvent(eventId: string, ownerId: string, patch: object): Promise<void> {
		const current = await db.getRepository(MiHataskEvent).findOneByOrFail({ id: eventId });
		await new UpdateEventEndpoint(db, db.getRepository(MiHataskRsvp) as never, db.getRepository(MiUser) as never)
			.exec({ eventId, expectedRevision: hashHataskEvent(current), ...patch } as never, { id: ownerId } as never, null, null);
	}

	beforeAll(async () => {
		if (new URL(databaseUrl!).pathname !== '/hatask_reminder_verify') throw new Error('Use a disposable database named hatask_reminder_verify.');
		db = await new DataSource({ type: 'postgres', url: databaseUrl, entities, synchronize: true, dropSchema: true, logging: false, extra: { max: 20 } } as never).initialize();
		await db.query('DROP TABLE hatask_reminder_cursor');
		redis = new Redis(redisUrl!);
		await redis.flushdb();
		notification = new NotificationService(
			{ perUserNotificationsMaxCount: 500 } as never, redis, {} as never, {} as never, {} as never,
			{ pack: async (value: unknown) => value } as never, {} as never, idService, events as never, { pushNotification: vi.fn() } as never,
			{ userProfileCache: { fetch: async (id: string) => ({ notificationRecieveConfig: muted.has(id) ? { app: { type: 'never' } } : {} }) } } as never, {} as never,
		);
		// 移行前からいる人
		vi.useFakeTimers({ toFake: ['Date'], now: fire - 5 * hour });
		const local = await createUser();
		const remote = await createUser('remote.example');
		const todoOnly = await createUser();
		await put(local, 'events', [event]);
		await put(remote, 'events', [event]);
		await put(todoOnly, 'todos', [todo]);
		await new HataskReminderCursor1794873600000().up(db);
		expect(await db.query('SELECT "userId", kind FROM hatask_reminder_cursor')).toEqual([{ userId: local, kind: 'event' }]);
		await db.query('DELETE FROM hatask_reminder_cursor');
	}, 60_000);
	beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: fire - 5 * hour }); logger.error.mockClear(); });
	afterEach(async () => { await db.query('DELETE FROM hatask_reminder_cursor'); vi.useRealTimers(); });
	afterAll(async () => { notification.dispose(); redis.disconnect(); await db.destroy(); });

	test('移行の down で元に戻り、もう一度 up できる', async () => {
		const migration = new HataskReminderCursor1794873600000();
		await migration.down(db);
		expect(await db.query('SELECT to_regclass(\'hatask_reminder_cursor\') AS t')).toEqual([{ t: null }]);
		await migration.up(db);
		expect(await db.query('SELECT to_regclass(\'hatask_reminder_cursor\')::text AS t')).toEqual([{ t: 'hatask_reminder_cursor' }]);
	});

	test('移行で作った行は、過ぎた通知を届けずに次の時刻を計算する', async () => {
		const id = await createUser();
		await put(id, 'events', [{ ...event, id: 'past', timeStart: '09:30' }, event]);
		await db.query('INSERT INTO hatask_reminder_cursor ("userId", kind, "nextFireAt", "processedUntil") VALUES ($1, \'event\', $2, $2)', [id, new Date(fire - 4.5 * hour)]);
		at(fire - 4.5 * hour);
		await createProcessor().process();
		expect(await inbox(id)).toEqual([]);
		expect(await cursor(id)).toMatchObject({ next: fire, failures: 0 });
	});

	test('保存の4経路すべてで次の時刻が変わる', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		expect(await cursor(id)).toMatchObject({ next: fire });
		await batch().exec({ changes: [{ collection: 'events', expectedRevision: await revision(id, 'events'), value: [{ ...event, timeStart: '15:00' }] }, { collection: 'todos', expectedRevision: null, value: [todo] }] } as never, { id } as never, null, null);
		expect(await cursor(id)).toMatchObject({ next: fire + hour });
		expect(await cursor(id, 'todo')).toMatchObject({ next: null });
		await registry().set(id, null, ['client', 'hatask'], 'events', [{ ...event, timeStart: '16:00' }]);
		expect(await cursor(id)).toMatchObject({ next: fire + 2 * hour });
		await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: true });
		expect(await cursor(id, 'todo')).toMatchObject({ next: fire });
		await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: true, moodRemindTimeZone: 'America/New_York' });
		expect(await cursor(id)).toMatchObject({ next: Date.parse('2026-11-25T20:45:00Z') });
		expect(await cursor(id, 'todo')).toMatchObject({ next: Date.parse('2026-11-25T18:45:00Z') });
		await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: false, moodRemindTimeZone: 'America/New_York' });
		expect(await cursor(id, 'todo')).toMatchObject({ next: null });
		await save(id, 'events', []);
		expect(await cursor(id)).toMatchObject({ next: null });
	});

	test('関係のない設定の保存では計算し直さず、値と通知は今までどおり', async () => {
		const id = await createUser();
		await registry().set(id, null, ['client', 'hatask'], 'settings', { theme: 'a' });
		expect(await cursor(id)).toBeNull();
		events.publishMainStream.mockClear();
		await registry().set(id, null, ['client', 'hatask'], 'settings', { theme: 'b' });
		expect(await cursor(id)).toBeNull();
		expect((await db.getRepository(MiRegistryItem).findBy({ userId: id })).map(row => row.value)).toEqual([{ theme: 'b' }]);
		expect(events.publishMainStream).toHaveBeenCalledExactlyOnceWith(id, 'registryUpdated', { scope: ['client', 'hatask'], key: 'settings', value: { theme: 'b' } });
	});

	test('フォルダの保存では行を作らない', async () => {
		const id = await createUser();
		await commit().exec({ collection: 'folders', expectedRevision: null, value: [{ id: 'f', name: '仕事' }] } as never, { id } as never, null, null);
		expect(await db.query('SELECT 1 FROM hatask_reminder_cursor WHERE "userId" = $1', [id])).toEqual([]);
	});

	test('保存が取り消されたら、次の時刻も変わらない', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		const failing = new BatchCommitEndpoint(db, idService, { onTodosCommitted: async () => { throw new Error('flower'); } } as never);
		await expect(failing.exec({ changes: [{ collection: 'events', expectedRevision: await revision(id, 'events'), value: [] }, { collection: 'todos', expectedRevision: null, value: [todo] }] } as never, { id } as never, null, null)).rejects.toThrow();
		expect(await cursor(id)).toMatchObject({ next: fire });
	});

	test('画面を開かずに届き、二度は届かない', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		at(fire - 1);
		await createProcessor().process();
		expect(await inbox(id)).toEqual([]);
		at(fire);
		await createProcessor().process();
		await createProcessor().process();
		expect(await inbox(id)).toMatchObject([{ type: 'app', customHeader: '定例', customBody: '15分前です（14:00〜15:00）', customLink: '/hatask?notice=calendar' }]);
		expect(await cursor(id)).toEqual({ next: null, until: fire, failures: 0 });
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('繰り返しは次の回へ進む', async () => {
		const id = await createUser();
		await save(id, 'events', [{ ...event, recurrence: { frequency: 'daily', interval: 1 } }]);
		at(fire);
		await createProcessor().process();
		expect(await cursor(id)).toMatchObject({ next: fire + 24 * hour });
		at(fire + 24 * hour);
		await createProcessor().process();
		expect(await inbox(id)).toHaveLength(2);
	});

	test('過ぎた時刻の通知を後から設定しても届かない', async () => {
		const id = await createUser();
		at(fire + 60_000);
		await save(id, 'events', [event]);
		expect(await cursor(id)).toMatchObject({ next: null });
		at(fire + 120_000);
		await createProcessor().process();
		expect(await inbox(id)).toEqual([]);
	});

	test('ほかの予定があるときに、過ぎた時刻の通知を足しても届かない', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		at(fire - 3 * 60_000);
		await save(id, 'events', [event, { ...event, id: 'soon', title: '直前', timeStart: '13:55' }]);
		at(fire);
		await createProcessor().process();
		expect((await inbox(id)).map(item => item.customHeader)).toEqual(['定例']);
	});

	test('配信を待っている間に保存しても失わない', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		at(fire + 30_000);
		await save(id, 'events', [event, { ...event, id: 'event-b', timeStart: '18:00' }]);
		expect(await cursor(id)).toMatchObject({ next: fire });
		await createProcessor().process();
		expect((await inbox(id)).map(item => item.customHeader)).toEqual(['定例']);
		expect(await cursor(id)).toMatchObject({ next: fire + 4 * hour });
	});

	test('配信の直前に削除・アーカイブ・通知オフ・移動したら届かない', async () => {
		const ids: string[] = [];
		for (const value of [[], [{ ...event, archivedAt: '2026-11-25T00:00:00Z' }], [{ ...event, notify: false }], [{ ...event, timeStart: '20:00' }], [event]]) {
			const id = await createUser();
			await save(id, 'events', [event]);
			// 次の時刻の更新を通らない変更（モデレーションによる削除と同じ経路）
			await db.query('UPDATE registry_item SET value = $2::jsonb WHERE "userId" = $1 AND key = \'events\'', [id, JSON.stringify(value)]);
			ids.push(id);
		}
		at(fire);
		await createProcessor().process();
		// 最後の1人は陽性対照（変更なし）
		expect(await Promise.all(ids.map(async id => (await inbox(id)).length))).toEqual([0, 0, 0, 0, 1]);
	});

	test('ToDo は設定がオンのときだけ届き、完了したら届かない', async () => {
		const ids: string[] = [];
		for (const [settings, done] of [[{ todoRemind: true }, false], [{ todoRemind: true }, true], [{}, false]] as const) {
			const id = await createUser();
			await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: true });
			await save(id, 'todos', [todo]);
			await db.query('UPDATE registry_item SET value = $2::jsonb WHERE "userId" = $1 AND key = \'settings\'', [id, JSON.stringify(settings)]);
			await db.query('UPDATE registry_item SET value = $2::jsonb WHERE "userId" = $1 AND key = \'todos\'', [id, JSON.stringify([{ ...todo, done }])]);
			ids.push(id);
		}
		at(fire);
		await createProcessor().process();
		expect(await Promise.all(ids.map(async id => (await inbox(id)).map(item => item.customBody)))).toEqual([['ToDoの期日です（13:45）'], [], []]);
	});

	test('受信設定でミュート中なら届かず、処理済みになる', async () => {
		const id = await createUser();
		muted.add(id);
		await save(id, 'events', [event]);
		at(fire);
		await createProcessor().process();
		expect(await inbox(id)).toEqual([]);
		expect(await cursor(id)).toMatchObject({ next: null, failures: 0 });
	});

	test('凍結中は届かず、1日後に調べ直す', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		await db.query('UPDATE "user" SET "isSuspended" = true WHERE id = $1', [id]);
		at(fire);
		await createProcessor().process();
		expect(await inbox(id)).toEqual([]);
		expect(await cursor(id)).toMatchObject({ next: fire + 24 * hour });
	});

	test('アカウントを消すと行も消える', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		expect(await cursor(id)).not.toBeNull();
		await db.query('DELETE FROM "user" WHERE id = $1', [id]);
		expect(await cursor(id)).toBeNull();
	});

	describe('参加する共有予定', () => {
		const dayBefore = fire - 24 * hour;

		test('参加と答えた人にだけ、1日前と30分前に1件ずつ届く', async () => {
			at(dayBefore - hour);
			const owner = await createUser();
			const eventId = await createEvent(owner);
			const people = { going: await createUser(), maybe: await createUser(), declined: await createUser() };
			for (const [status, id] of Object.entries(people)) await rsvp(eventId, id, status);
			await rsvp(eventId, owner, 'going');
			await createProcessor().process();
			expect(await cursor(people.going, 'rsvp')).toMatchObject({ next: dayBefore + 15 * 60_000 + 15 * 60_000, failures: 0 });
			at(dayBefore + 30 * 60_000);
			await createProcessor().process();
			at(fire);
			await createProcessor().process();
			await createProcessor().process();
			expect((await inbox(people.going)).map(item => [item.customHeader, item.customBody])).toEqual([['花見', '1日前です（14:15〜15:00）'], ['花見', '30分前です（14:15〜15:00）']]);
			for (const id of [people.maybe, people.declined, owner]) expect(await inbox(id)).toEqual([]);
			expect(logger.error).not.toHaveBeenCalled();
		});

		test('通知の直前に届けられなくなったら届かない', async () => {
			const ids: Record<string, string> = {};
			const prepare = async (name: string, change: (owner: string, user: string, eventId: string) => Promise<unknown>) => {
				const owner = await createUser();
				const user = await createUser();
				const eventId = await createEvent(owner, name.startsWith('specified') ? { visibility: 'specified', visibleUserIds: [user] } : {});
				await rsvp(eventId, user, 'going');
				await change(owner, user, eventId);
				ids[name] = user;
			};
			const block = async (from: string, to: string) => await db.query('INSERT INTO blocking (id, "blockerId", "blockeeId") VALUES ($1, $2, $3)', [idService.gen(), from, to]);
			const mute = async (from: string, to: string, expiresAt: Date | null) => await db.query('INSERT INTO muting (id, "muterId", "muteeId", "expiresAt") VALUES ($1, $2, $3, $4)', [idService.gen(), from, to, expiresAt]);
			await prepare('control', async () => undefined);
			await prepare('specifiedControl', async () => undefined);
			await prepare('mutedExpired', async (owner, user) => await mute(user, owner, new Date(fire - 1)));
			await prepare('ownerMutesUser', async (owner, user) => await mute(owner, user, null));
			await prepare('declined', async (_owner, user, eventId) => await rsvp(eventId, user, 'declined'));
			await prepare('deleted', async (_owner, _user, eventId) => await db.getRepository(MiHataskEvent).delete(eventId));
			await prepare('specifiedRemoved', async (_owner, _user, eventId) => await db.query('UPDATE hatask_event SET "visibleUserIds" = \'{}\' WHERE id = $1', [eventId]));
			await prepare('rsvpOff', async (owner, _user, eventId) => await updateEvent(eventId, owner, { rsvp: false }));
			await prepare('ownerSuspended', async owner => await db.query('UPDATE "user" SET "isSuspended" = true WHERE id = $1', [owner]));
			await prepare('ownerDeleted', async owner => await db.query('UPDATE "user" SET "isDeleted" = true WHERE id = $1', [owner]));
			await prepare('blocked', async (owner, user) => await block(owner, user));
			await prepare('blocking', async (owner, user) => await block(user, owner));
			await prepare('muted', async (owner, user) => await mute(user, owner, null));
			await prepare('mutedUntil', async (owner, user) => await mute(user, owner, new Date(fire + hour)));
			await prepare('settingOff', async (_owner, user) => await put(user, 'settings', { rsvpRemind: false }));
			await createProcessor().process();
			at(fire);
			await createProcessor().process();
			expect(Object.fromEntries(await Promise.all(Object.entries(ids).map(async ([name, id]) => [name, (await inbox(id)).length])))).toEqual({
				control: 1, specifiedControl: 1, mutedExpired: 1, ownerMutesUser: 1,
				declined: 0, deleted: 0, specifiedRemoved: 0, rsvpOff: 0, ownerSuspended: 0, ownerDeleted: 0, blocked: 0, blocking: 0, muted: 0, mutedUntil: 0, settingOff: 0,
			});
		});

		test('日時を変えると新しい時刻で届き、変えたその場では届かない', async () => {
			at(fire - 5 * hour);
			const owner = await createUser();
			const user = await createUser();
			const eventId = await createEvent(owner);
			await rsvp(eventId, user, 'going');
			await createProcessor().process();
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: fire });
			// 1日前の通知の時刻（過去）も一緒に動く
			at(fire - 4 * hour);
			await updateEvent(eventId, owner, { timeStart: '12:15' });
			await createProcessor().process();
			expect(await inbox(user)).toEqual([]);
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: fire - 2 * hour });
			at(fire - 2 * hour);
			await createProcessor().process();
			at(fire);
			await createProcessor().process();
			expect((await inbox(user)).map(item => item.customBody)).toEqual(['30分前です（12:15〜15:00）']);
		});

		test('題名だけの変更では計算し直さない', async () => {
			const owner = await createUser();
			const user = await createUser();
			const eventId = await createEvent(owner);
			await rsvp(eventId, user, 'going');
			await createProcessor().process();
			await updateEvent(eventId, owner, { title: '月見' });
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: fire });
			at(fire);
			await createProcessor().process();
			expect((await inbox(user)).map(item => item.customHeader)).toEqual(['月見']);
		});

		test('参加と答えた時点で過ぎていた通知は届かない', async () => {
			const owner = await createUser();
			const user = await createUser();
			const eventId = await createEvent(owner);
			at(fire + 60_000);
			await rsvp(eventId, user, 'going');
			await createProcessor().process();
			expect(await inbox(user)).toEqual([]);
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: null });
		});

		test('設定を切り替えると止まり、戻すとその場では届かずに再開する', async () => {
			const owner = await createUser();
			const user = await createUser();
			await rsvp(await createEvent(owner), user, 'going');
			await rsvp(await createEvent(owner, { timeStart: '20:00' }), user, 'going');
			await createProcessor().process();
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: fire });
			const set = async (value: object) => await registry().set(user, null, ['client', 'hatask'], 'settings', value);
			await set({ rsvpRemind: false });
			await createProcessor().process();
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: null });
			at(fire + 60_000);
			await set({ rsvpRemind: true });
			await createProcessor().process();
			expect(await inbox(user)).toEqual([]);
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: Date.parse('2026-11-25T10:30:00Z') });
		});

		test('参加のない人が設定を変えても行を作らない', async () => {
			const user = await createUser();
			await registry().set(user, null, ['client', 'hatask'], 'settings', { rsvpRemind: false });
			expect(await cursor(user, 'rsvp')).toBeNull();
		});

		test('主催者が地域を変えると、参加者の時刻も変わる', async () => {
			const owner = await createUser();
			const user = await createUser();
			const eventId = await createEvent(owner);
			await rsvp(eventId, user, 'going');
			await createProcessor().process();
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: fire });
			await registry().set(owner, null, ['client', 'hatask'], 'settings', { moodRemindTimeZone: 'America/New_York' });
			await createProcessor().process();
			expect(await cursor(user, 'rsvp')).toMatchObject({ next: fire + 14 * hour });
		});

		test('移行で、これからの予定に参加と答えた人だけの行を作り、down で消す', async () => {
			const owner = await createUser();
			const users = { going: await createUser(), maybe: await createUser(), past: await createUser(), remote: await createUser('remote.example') };
			const today = new Date().toISOString().slice(0, 10);
			const now = new Date((await db.query('SELECT now() AS now'))[0].now).toISOString().slice(0, 10);
			const eventId = await createEvent(owner, { date: now > today ? now : today });
			const past = await createEvent(owner, { date: '2020-01-01' });
			for (const [id, target, status] of [[users.going, eventId, 'going'], [users.maybe, eventId, 'maybe'], [users.past, past, 'going'], [users.remote, eventId, 'going'], [owner, eventId, 'going']]) {
				await db.query('INSERT INTO hatask_rsvp (id, "eventId", "userId", status, "respondedAt") VALUES ($1, $2, $3, $4, now())', [idService.gen(), target, id, status]);
			}
			await db.query('DELETE FROM hatask_reminder_cursor');
			await db.query('DELETE FROM hatask_rsvp WHERE "eventId" <> ALL($1)', [[eventId, past]]);
			const migration = new HataskRsvpReminderCursor1795564800000();
			await migration.up(db);
			expect(await db.query('SELECT "userId", kind FROM hatask_reminder_cursor')).toEqual([{ userId: users.going, kind: 'rsvp' }]);
			await migration.down(db);
			expect(await db.query('SELECT 1 FROM hatask_reminder_cursor')).toEqual([]);
		});

		test('配信中に保存し直された人がいても、ほかの人の配信は進む', async () => {
			const owner = await createUser();
			const eventId = await createEvent(owner);
			const users = [await createUser(), await createUser(), await createUser()];
			for (const user of users) await rsvp(eventId, user, 'going');
			await createProcessor().process();
			at(fire);
			// 届けるたびに、その人の行をもう一度「時刻が来た」状態にする
			const busy = { createNotificationAsync: async (...args: Parameters<NotificationService['createNotificationAsync']>) => {
				const result = await notification.createNotificationAsync(...args);
				setImmediate(() => { void db.transaction(async manager => await touchHataskRsvpCursors(manager, [args[0]])); });
				return result;
			} };
			await createProcessor(busy).process();
			expect(await Promise.all(users.map(async user => (await inbox(user)).length))).toEqual([1, 1, 1]);
			expect(logger.error).not.toHaveBeenCalled();
		});

		test('参加・日時の変更・設定・配信が同時に走ってもデッドロックしない', async () => {
			const owners = [await createUser(), await createUser()];
			const eventIds = [await createEvent(owners[0]), await createEvent(owners[1])];
			const users = await Promise.all(Array.from({ length: 8 }, async () => await createUser()));
			for (const user of users) for (const eventId of eventIds) await rsvp(eventId, user, 'going');
			const results = await Promise.allSettled(Array.from({ length: 60 }, async (_, i) => {
				switch (i % 5) {
					case 0: return await rsvp(eventIds[i % 2], users[i % 8], 'going');
					case 1: return await db.transaction(async manager => await touchHataskRsvpCursors(manager, i % 2 === 0 ? users : [...users].reverse()));
					case 2: return await registry().set(owners[i % 2], null, ['client', 'hatask'], 'settings', { moodRemindTimeZone: i % 4 < 2 ? 'Asia/Tokyo' : 'Europe/London' });
					case 3: return await registry().set(users[i % 8], null, ['client', 'hatask'], 'settings', { rsvpRemind: i % 2 === 0, todoRemind: i % 3 === 0 });
					default: return await createProcessor().process();
				}
			}));
			expect(results.filter(result => result.status === 'rejected')).toEqual([]);
			expect(logger.error).not.toHaveBeenCalled();
		}, 30_000);
	});

	test('3つの worker が同時に動いても、30人に1件ずつ', async () => {
		const ids: string[] = [];
		for (let i = 0; i < 30; i++) {
			const id = await createUser();
			await save(id, 'events', [event]);
			ids.push(id);
		}
		at(fire);
		await Promise.all([createProcessor().process(), createProcessor().process(), createProcessor().process()]);
		expect(await Promise.all(ids.map(async id => (await inbox(id)).length))).toEqual(Array(30).fill(1));
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('配信後にコミットが失敗しても、再実行で二重に届かない', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		at(fire);
		const failing = {
			query: db.query.bind(db),
			transaction: async (run: (manager: unknown) => Promise<unknown>) => await db.transaction(async manager => await run(new Proxy(manager, {
				get: (target, key) => key !== 'query' ? Reflect.get(target, key) : async (sql: string, params: unknown[]) => {
					if (sql.startsWith('UPDATE hatask_reminder_cursor')) throw new Error('commit failed');
					return await target.query(sql, params);
				},
			}))),
		};
		await createProcessor(notification, failing).process();
		expect(await inbox(id)).toHaveLength(1);
		expect(await cursor(id)).toEqual({ next: fire + 120_000, until: fire - 5 * hour, failures: 1 });
		at(fire + 120_000);
		await createProcessor().process();
		expect(await inbox(id)).toHaveLength(1);
		expect(await cursor(id)).toMatchObject({ next: null, failures: 0 });
	});

	test('1人の失敗がほかの人を止めず、待っている間に保存しても失わない', async () => {
		const bad = await createUser();
		const good = await createUser();
		for (const id of [bad, good]) await save(id, 'events', [event]);
		at(fire);
		const failing = { createNotificationAsync: async (...args: Parameters<NotificationService['createNotificationAsync']>) => {
			if (args[0] === bad) throw new Error('秘密の予定');
			return await notification.createNotificationAsync(...args);
		} };
		await createProcessor(failing).process();
		expect(await inbox(good)).toHaveLength(1);
		expect(await cursor(bad)).toMatchObject({ failures: 1, next: fire + 120_000 });
		expect(JSON.stringify(logger.error.mock.calls)).not.toContain('秘密');

		at(fire + 60_000);
		await save(bad, 'events', [event, { ...event, id: 'event-b', timeStart: '18:00' }]);
		expect(await cursor(bad)).toMatchObject({ failures: 1, next: fire + 120_000, until: fire - 5 * hour });
		at(fire + 120_000);
		await createProcessor().process();
		// 2分遅れたので、日時だけの文になる
		expect((await inbox(bad)).map(item => item.customBody)).toEqual(['11/25（14:00〜15:00）の予定です']);
	});

	test('待ち時間は失敗のたびに延び、60分で止まる', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		const failing = { createNotificationAsync: async () => { throw new Error('x'); } };
		const waits: number[] = [];
		let now = fire;
		for (let i = 0; i < 4; i++) {
			at(now);
			await createProcessor(failing).process();
			const { next } = (await cursor(id))!;
			if (next == null) break;
			waits.push((next - now) / 60_000);
			now = next;
		}
		// 開始（15分後）を過ぎたら届けるものがなくなり、失敗も止まる
		expect(waits).toEqual([2, 4, 8, 16].slice(0, waits.length));
		await db.query('UPDATE hatask_reminder_cursor SET "failureCount" = 50, "nextFireAt" = $2, "processedUntil" = $3 WHERE "userId" = $1', [id, new Date(fire), new Date(fire - 60_000)]);
		at(fire);
		await createProcessor(failing).process();
		expect(await cursor(id)).toMatchObject({ failures: 51, next: fire + hour });
	});

	test('壊れた予定・重複した古い行があっても、読めるものは届く', async () => {
		const broken = await createUser();
		await save(broken, 'events', [event]);
		await db.query('UPDATE registry_item SET value = $2::jsonb WHERE "userId" = $1 AND key = \'events\'', [broken, JSON.stringify([null, 1, { id: 'x' }, event])]);
		const duplicated = await createUser();
		await save(duplicated, 'events', [event]);
		await put(duplicated, 'events', [null, event]);
		const notArray = await createUser();
		await save(notArray, 'events', [event]);
		await db.query('UPDATE registry_item SET value = \'{}\'::jsonb WHERE "userId" = $1 AND key = \'events\'', [notArray]);
		at(fire);
		await createProcessor().process();
		expect(await Promise.all([broken, duplicated, notArray].map(async id => (await inbox(id)).length))).toEqual([1, 1, 0]);
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('保存・設定・配信が同時に走っても、デッドロックせず次の時刻が正しい', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		await save(id, 'todos', [todo]);
		at(fire);
		const results = await Promise.allSettled(Array.from({ length: 40 }, async (_, i) => {
			switch (i % 4) {
				case 0: return await registry().set(id, null, ['client', 'hatask'], 'events', [{ ...event, timeStart: '20:00', n: i }]);
				case 1: return await registry().set(id, null, ['client', 'hatask'], 'todos', [{ ...todo, time: '20:00', n: i }]);
				case 2: return await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: i % 8 === 2 });
				default: return await createProcessor().process();
			}
		}));
		expect(results.filter(result => result.status === 'rejected')).toEqual([]);
		await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: false });
		await registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: true });
		await createProcessor().process();
		expect(await cursor(id)).toMatchObject({ next: Date.parse('2026-11-25T10:45:00Z'), failures: 0 });
		expect(await cursor(id, 'todo')).toMatchObject({ next: Date.parse('2026-11-25T11:00:00Z'), failures: 0 });
		expect(logger.error).not.toHaveBeenCalled();
	}, 30_000);

	/** lock を取ったまま run を始め、待たされることと、解放後に終わることを確かめる */
	async function expectWaits(lock: (manager: EntityManager) => Promise<unknown>, run: () => Promise<unknown>): Promise<void> {
		const locked = Promise.withResolvers<void>();
		const released = Promise.withResolvers<void>();
		const holder = db.transaction(async manager => {
			await lock(manager);
			locked.resolve();
			await released.promise;
		});
		await locked.promise;
		let finished = false;
		const running = run().then(() => { finished = true; });
		try {
			await new Promise(resolve => setTimeout(resolve, 200));
			expect(finished).toBe(false);
		} finally {
			released.resolve();
			await Promise.all([holder, running]);
		}
		expect(finished).toBe(true);
	}

	test('保存側は、配信中の行が終わるのを待ってから更新する', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		await expectWaits(
			manager => manager.query('SELECT 1 FROM hatask_reminder_cursor WHERE "userId" = $1 FOR UPDATE', [id]),
			() => db.transaction(async manager => await refreshHataskReminderCursor(manager, id, 'event', [], {})),
		);
		expect(await cursor(id)).toMatchObject({ next: null });
	});

	test('設定の保存は、予定・ToDo の保存が終わるのを待つ', async () => {
		for (const collection of ['events', 'todos']) {
			const id = await createUser();
			await expectWaits(
				manager => manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hatask-planner:${id}:${collection}`]),
				() => registry().set(id, null, ['client', 'hatask'], 'settings', { todoRemind: true }),
			);
			expect(await cursor(id, 'todo')).not.toBeNull();
		}
	});

	test('移行済みの印がある人の旧クライアントの保存は、次の時刻も変えない', async () => {
		const id = await createUser();
		await save(id, 'events', [event]);
		await put(id, HATASK_PLANNER_SHADOW_KEY, {});
		await expect(registry().set(id, null, ['client', 'hatask'], 'events', [])).rejects.toThrow();
		expect(await cursor(id)).toMatchObject({ next: fire });
	});
});
