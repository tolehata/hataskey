/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import * as Bull from 'bullmq';
import * as Redis from 'ioredis';
import { In, type DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiNote, MiNoteFavorite, MiUser } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import { QueueService } from '@/core/QueueService.js';
import { TelemetryService } from '@/core/telemetry/TelemetryService.js';
import { baseQueueOptions, QUEUE } from '@/queue/const.js';
import { QueueLoggerService } from '@/queue/QueueLoggerService.js';
import { QueueProcessorService } from '@/queue/QueueProcessorService.js';
import { AutoDeleteNotesProcessorService } from '@/queue/processors/AutoDeleteNotesProcessorService.js';
import { CleanProcessorService } from '@/queue/processors/CleanProcessorService.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- サービスの一部だけを差し替える。 */

// ノート自動削除を、本物の DB・Redis・BullMQ の worker で動かす。外へは何も送らない。
const alice = 'autodelalice';
const bob = 'autodelbob';
const carol = 'autodelcarol';
const users = [alice, bob, carol];
const DAY = 1000 * 60 * 60 * 24;

const config = loadConfig();
const idService = new IdService(config);
let db: DataSource;
let redis: Redis.Redis;
let prefix: string;
let closers: (() => Promise<unknown>)[];

beforeAll(async () => { db = await createPostgresDataSource(config).initialize(); }, 60000);
afterAll(async () => {
	if (db == null) return;
	await db.getRepository(MiUser).delete({ id: In(users) });
	await db.destroy();
});
beforeEach(async () => {
	await db.getRepository(MiUser).delete({ id: In(users) });
	// carol は自動削除を使わない
	for (const id of users) {
		await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id, host: null, autoDeleteNotesAfterDays: id === carol ? null : 7 });
	}
	prefix = `test-${randomUUID()}`;
	redis = new Redis.Redis({ ...config.redisForJobQueue, keyPrefix: undefined, maxRetriesPerRequest: null });
	closers = [];
});
afterEach(async () => {
	for (const close of closers.reverse()) await close();
	const keys = await redis.keys(`${prefix}:*`);
	if (keys.length > 0) await redis.del(...keys);
	redis.disconnect();
});

async function insertNote(daysAgo: number, patch: Partial<MiNote> = {}) {
	const id = idService.gen(Date.now() - daysAgo * DAY);
	await db.getRepository(MiNote).insert({ id, userId: alice, text: 'a', visibility: 'public', localOnly: false, ...patch } as never);
	return id;
}

const noteIds = async () => (await db.getRepository(MiNote).find({ where: { userId: In(users) }, select: { id: true } })).map(note => note.id).sort();

function setup(options: { deliverJobPerSec?: number; fail?: string } = {}) {
	const own = { ...config, deliverJobPerSec: options.deliverJobPerSec, redisForJobQueue: { ...config.redisForJobQueue, prefix } };
	const createQueue = (name: typeof QUEUE[keyof typeof QUEUE]) => {
		const queue = new Bull.Queue(name, baseQueueOptions(own, name, redis));
		closers.push(() => queue.close());
		return queue;
	};
	const queueService = Object.setPrototypeOf({
		config: own, deliverQueue: createQueue(QUEUE.DELIVER), systemDailyQueue: createQueue(QUEUE.SYSTEM_DAILY),
	}, QueueService.prototype) as QueueService;
	const logger: Record<string, any> = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), succ: vi.fn() };
	logger.createSubLogger = () => logger;

	const deleted: { id: string; at: number; localOnly: boolean }[] = [];
	const deleteNote = vi.fn(async (user: MiUser, note: MiNote, quiet: boolean, deleter: MiUser) => {
		// 削除をほかのサーバーに伝えるのは quiet でないとき。宛先を選ぶのに要る列もそろっている
		expect([quiet, deleter.id, note.userId, user.host]).toEqual([false, user.id, user.id, null]);
		expect(note).toMatchObject({ visibility: expect.any(String), mentionedRemoteUsers: expect.any(String), visibleUserIds: expect.any(Array) });
		if (note.id === options.fail) throw new Error('fail');
		deleted.push({ id: note.id, at: Date.now(), localOnly: note.localOnly });
		await db.getRepository(MiNote).delete({ id: note.id });
	});
	const processor = new AutoDeleteNotesProcessorService(
		own as never, db.getRepository(MiUser) as never, db.getRepository(MiNote) as never,
		idService, { logger } as never, { delete: deleteNote } as never, queueService,
	);
	const clean = vi.fn(async () => {});
	const known = new Map<unknown, unknown>([
		[QueueLoggerService, { logger }],
		[TelemetryService, { captureMessage: vi.fn(), startSpan: (_: string, fn: () => Promise<unknown>) => fn() }],
		[AutoDeleteNotesProcessorService, processor],
		[CleanProcessorService, { process: clean }],
	]);
	const types = Reflect.getMetadata('design:paramtypes', QueueProcessorService) as unknown[];
	const service = new (QueueProcessorService as any)(...types.map((type, i) => i === 0 ? own : i === 1 ? redis : known.get(type) ?? {}));
	closers.push(() => service.stop());
	void service.systemDailyQueueWorker.run();

	const queue = queueService.systemDailyQueue;
	const kick = () => queue.add('autoDeleteNotes', {}, { removeOnComplete: true });
	const finished = () => vi.waitFor(async () => {
		expect(await queue.getJobs(['active', 'waiting', 'delayed', 'prioritized'])).toEqual([]);
	}, { timeout: 20000, interval: 20 });
	const minInterval = () => {
		const times = deleted.filter(note => !note.localOnly).map(note => note.at);
		return Math.min(...times.slice(1).map((time, i) => time - times[i]));
	};
	return { queue, deliverQueue: queueService.deliverQueue, deleted, deleteNote, clean, logger, kick, finished, minInterval };
}

test('期間を過ぎた投稿だけを、全員分を合わせて 1 秒に 1 件ずつ、新しい順に、ふつうの削除の処理で消す', async () => {
	const old = [await insertNote(10), await insertNote(9, { visibility: 'specified' })];
	const bobs = await insertNote(8, { userId: bob });
	const local = await Promise.all(Array.from({ length: 25 }, () => insertNote(20, { localOnly: true })));
	const kept = [await insertNote(6), await insertNote(100, { userId: carol })];
	const env = setup();
	await env.kick();
	await env.finished();
	expect(env.deleted.filter(note => !note.localOnly).map(note => note.id)).toEqual([old[1], old[0], bobs]);
	expect(env.deleted).toHaveLength(3 + local.length);
	expect(await noteIds()).toEqual(kept.sort());
	expect(env.minInterval()).toBeGreaterThanOrEqual(995);
	expect(env.logger.error).not.toHaveBeenCalled();
}, 30000);

test('お気に入りの保護・凍結・1 件の失敗では、その分だけを残す', async () => {
	const favorite = await insertNote(10, { localOnly: true });
	await db.getRepository(MiNoteFavorite).insert({ id: idService.gen(), userId: carol, noteId: favorite });
	await db.getRepository(MiUser).update(alice, { autoDeleteKeepFavorites: true });
	const failed = await insertNote(11, { localOnly: true });
	await insertNote(12, { localOnly: true });
	const suspended = await insertNote(10, { userId: bob, localOnly: true });
	await db.getRepository(MiUser).update(bob, { isSuspended: true });
	const env = setup({ fail: failed });
	await env.kick();
	await env.finished();
	expect(await noteIds()).toEqual([favorite, failed, suspended].sort());
	expect(env.deleteNote).toHaveBeenCalledTimes(2);
	expect(env.logger.error).toHaveBeenCalledOnce();
}, 30000);

test('続いている間は、次の日の起動が重なっても速くならず、ほかの日次処理もふさがず、設定を止めれば止まる', async () => {
	for (let i = 0; i < 6; i++) await insertNote(10);
	const env = setup();
	await env.kick();
	await vi.waitFor(() => expect(env.deleted).toHaveLength(1), 5000);
	await env.kick();
	await env.queue.add('clean', {}, { removeOnComplete: true });
	await vi.waitFor(() => expect(env.clean).toHaveBeenCalledOnce(), 900);
	await vi.waitFor(() => expect(env.deleted).toHaveLength(3), 5000);
	await db.getRepository(MiUser).update(alice, { autoDeleteNotesAfterDays: null });
	await env.finished();
	expect(env.deleted).toHaveLength(3);
	expect(env.minInterval()).toBeGreaterThanOrEqual(995);
}, 30000);

test('配送の待ちが多い間は、連合に出る投稿を消さない', async () => {
	await insertNote(10);
	const local = await insertNote(9, { localOnly: true });
	const env = setup({ deliverJobPerSec: 4 });
	await env.deliverQueue.addBulk(Array.from({ length: 5 }, () => ({ name: 'a', data: {} as never })));
	await env.kick();
	await sleep(2500);
	expect(env.deleted.map(note => note.id)).toEqual([local]);
	await env.deliverQueue.drain();
	await env.finished();
	expect(await noteIds()).toEqual([]);
}, 30000);
