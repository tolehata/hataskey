/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as Bull from 'bullmq';
import * as Redis from 'ioredis';
import { In, type DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiDriveFile, MiNote, MiUser, MiUserNotePining, MiUserProfile } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import { QueueService } from '@/core/QueueService.js';
import { TelemetryService } from '@/core/telemetry/TelemetryService.js';
import { baseQueueOptions, QUEUE } from '@/queue/const.js';
import { QueueLoggerService } from '@/queue/QueueLoggerService.js';
import { QueueProcessorService } from '@/queue/QueueProcessorService.js';
import { ExportNotesProcessorService } from '@/queue/processors/ExportNotesProcessorService.js';
import { TruncateAccountProcessorService } from '@/queue/processors/TruncateAccountProcessorService.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- サービスの一部だけを差し替える。 */

// 投稿の全削除を、本物の DB・Redis・BullMQ の worker で動かす。外へは何も送らない（配送はキューに積むだけで、送る worker は動かさない）。
const PREFIX = 'trunc';
const alice = `${PREFIX}alice`;
const bob = `${PREFIX}bob`;
const HOUR = 1000 * 60 * 60;

const config = loadConfig();
const idService = new IdService(config);
let db: DataSource;

const clearNotesAndFiles = async () => {
	await db.getRepository(MiUserNotePining).delete({ userId: In([alice, bob]) });
	await db.getRepository(MiNote).delete({ userId: In([alice, bob]) });
	await db.getRepository(MiDriveFile).delete({ userId: In([alice, bob]) });
};
const clearUsers = () => db.getRepository(MiUser).delete({ id: In([alice, bob]) });

beforeAll(async () => {
	db = await createPostgresDataSource(config).initialize();
}, 60000);
afterAll(async () => {
	if (db == null) return;
	await clearNotesAndFiles();
	await clearUsers();
	await db.destroy();
});

async function insertNote(time: number, patch: Partial<MiNote> = {}) {
	const id = idService.gen(time);
	await db.getRepository(MiNote).insert({ id, userId: alice, text: 'a', visibility: 'public', localOnly: false, ...patch } as never);
	return id;
}

async function insertFile(time: number, userId = alice) {
	const id = idService.gen(time);
	await db.getRepository(MiDriveFile).insert({
		id, userId, md5: 'a'.repeat(32), name: 'a', type: 'image/png', size: 1, storedInternal: true, url: 'https://local.example/a',
	} as never);
	return id;
}

const noteIds = async (userId = alice) => (await db.getRepository(MiNote).find({ where: { userId }, select: { id: true }, order: { id: 1 } })).map(note => note.id);
const fileIds = async (userId = alice) => (await db.getRepository(MiDriveFile).find({ where: { userId }, select: { id: true }, order: { id: 1 } })).map(file => file.id);

describe('投稿の全削除', () => {
	let redis: Redis.Redis;
	let prefix: string;
	let closers: (() => Promise<unknown>)[];

	beforeEach(async () => {
		await clearNotesAndFiles();
		await clearUsers();
		for (const id of [alice, bob]) {
			await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id, host: null });
			await db.getRepository(MiUserProfile).insert({ userId: id, email: `${id}@local.example`, emailVerified: true });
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

	function setup(options: { deliverJobPerSec?: number; fanout?: number; deleteTime?: number } = {}) {
		const own = { ...config, deliverJobPerSec: options.deliverJobPerSec, redisForJobQueue: { ...config.redisForJobQueue, prefix } };
		const createQueue = (name: typeof QUEUE[keyof typeof QUEUE]) => {
			const queue = new Bull.Queue(name, baseQueueOptions(own, name, redis));
			closers.push(() => queue.close());
			return queue;
		};
		const queueService = Object.setPrototypeOf({
			config: own, deliverQueue: createQueue(QUEUE.DELIVER), dbQueue: createQueue(QUEUE.DB), redisForJobQueue: redis,
		}, QueueService.prototype) as QueueService;

		const logger: Record<string, any> = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), succ: vi.fn() };
		logger.createSubLogger = () => logger;
		const deleted: { id: string; at: number; userId: string; localOnly: boolean; renoteExists: boolean }[] = [];
		const deletedFiles: { id: string; at: number }[] = [];
		const deleteNote = vi.fn(async (user: MiUser, note: MiNote, quiet: boolean, deleter: MiUser) => {
			expect([quiet, deleter.id, note.userId]).toEqual([false, user.id, user.id]);
			deleted.push({
				id: note.id, at: Date.now(), userId: user.id, localOnly: note.localOnly,
				renoteExists: note.renoteId != null && await db.getRepository(MiNote).existsBy({ id: note.renoteId }),
			});
			if (options.deleteTime) await sleep(options.deleteTime);
			await db.getRepository(MiNote).delete({ id: note.id });
			if (!note.localOnly && options.fanout) {
				await queueService.deliverQueue.addBulk(Array.from({ length: options.fanout }, () => ({ name: 'a', data: {} as never })));
			}
		});
		const deleteFile = vi.fn(async (file: MiDriveFile) => {
			deletedFiles.push({ id: file.id, at: Date.now() });
			await db.getRepository(MiDriveFile).delete({ id: file.id });
		});
		const sendEmail = vi.fn(async () => {});
		const processor = new TruncateAccountProcessorService(
			db.getRepository(MiUser) as never, db.getRepository(MiUserProfile) as never, db.getRepository(MiNote) as never,
			db.getRepository(MiUserNotePining) as never, db.getRepository(MiDriveFile) as never,
			{ deleteFileSync: deleteFile } as never, { sendTemplateEmail: sendEmail } as never, { logger } as never, { delete: deleteNote } as never,
			own as never, redis, queueService, idService,
		);

		const captureMessage = vi.fn();
		const spanFailed = vi.fn();
		const exportNotes = vi.fn(async () => 'exported');
		/** 本物の QueueProcessorService の、db キューの worker だけを動かす */
		const startWorker = () => {
			const known = new Map<unknown, unknown>([
				[QueueLoggerService, { logger }],
				[TelemetryService, { captureMessage, startSpan: (_: string, fn: () => Promise<unknown>) => fn().catch(err => { spanFailed(err); throw err; }) }],
				[TruncateAccountProcessorService, processor],
				[ExportNotesProcessorService, { process: exportNotes }],
			]);
			const types = Reflect.getMetadata('design:paramtypes', QueueProcessorService) as unknown[];
			const args = types.map((type, i) => i === 0 ? own : i === 1 ? redis : known.get(type) ?? {});
			const service = new (QueueProcessorService as any)(...args) as QueueProcessorService;
			let stopping: Promise<void> | null = null;
			const stop = () => stopping ??= service.stop();
			closers.push(stop);
			void (service as any).dbQueueWorker.run();
			return { stop };
		};

		const { dbQueue, deliverQueue } = queueService;
		const jobs = () => dbQueue.getJobs(['active', 'waiting', 'delayed', 'failed', 'completed', 'prioritized']);
		const finished = (timeout = 20000) => vi.waitFor(async () => expect(await jobs()).toEqual([]), { timeout, interval: 20 });
		const jobOf = (userId = alice) => dbQueue.getJob(queueService.getTruncateAccountJobId(userId)) as Promise<Bull.Job>;
		const expectNoFailure = () => {
			expect(logger.error).not.toHaveBeenCalled();
			expect(captureMessage).not.toHaveBeenCalled();
			expect(spanFailed).not.toHaveBeenCalled();
		};
		/** 連合に出る投稿を消した間隔の最小 */
		const minInterval = (userId = alice) => {
			const times = deleted.filter(note => !note.localOnly && note.userId === userId).map(note => note.at);
			return Math.min(...times.slice(1).map((time, i) => time - times[i]));
		};
		return { queueService, dbQueue, deliverQueue, deleted, deletedFiles, deleteNote, deleteFile, sendEmail, captureMessage, spanFailed, exportNotes, startWorker, jobs, finished, jobOf, expectNoFailure, minInterval };
	}

	test('連合に出る投稿は 1 秒に 1 件ずつ消し、残す物を残し、ファイルは最後に消してメールを 1 通送る', async () => {
		const requestedAt = Date.now() - HOUR;
		const past = requestedAt - HOUR;
		const files = { pinned: await insertFile(past), direct: await insertFile(past), later: await insertFile(past), used: await insertFile(past), unused: await insertFile(past) };
		const laterFile = await insertFile(requestedAt + 1000);
		const others = [await insertNote(past, { userId: bob }), await insertFile(past, bob)];

		const pinned = await insertNote(past, { fileIds: [files.pinned] });
		await db.getRepository(MiUserNotePining).insert({ id: idService.gen(), userId: alice, noteId: pinned });
		const direct = await insertNote(past, { visibility: 'specified', fileIds: [files.direct] });
		const federated = [await insertNote(past, { fileIds: [files.used] }), await insertNote(past, { visibility: 'home' }), await insertNote(past, { visibility: 'followers' })];
		const local = await Promise.all(Array.from({ length: 25 }, () => insertNote(past + 1, { localOnly: true })));
		// 依頼と同じミリ秒の投稿は、依頼の後かもしれないので残す
		const later = [await insertNote(requestedAt), await insertNote(requestedAt + 1000, { fileIds: [files.later] })];

		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice }, requestedAt);
		env.startWorker();
		await env.finished();

		expect(env.deleted.map(note => note.id).sort()).toEqual([...federated, ...local].sort());
		expect(await noteIds()).toEqual([pinned, direct, ...later].sort());
		expect(env.minInterval()).toBeGreaterThanOrEqual(995);
		expect(await fileIds()).toEqual([files.pinned, files.direct, files.later, laterFile].sort());
		expect(env.deletedFiles.map(file => file.id).sort()).toEqual([files.used, files.unused].sort());
		expect(env.deletedFiles[0].at).toBeGreaterThanOrEqual(env.deleted.at(-1)!.at);
		expect([...await noteIds(bob), ...await fileIds(bob)]).toEqual(others);
		expect(env.sendEmail).toHaveBeenCalledExactlyOnceWith(`${alice}@local.example`, { kind: 'account-truncated' }, null);
		env.expectNoFailure();
	}, 30000);

	test('自分の投稿のリノートは、元の投稿より先に消す（取り消しを Undo で送れる）', async () => {
		const past = Date.now() - HOUR;
		const original = await insertNote(past);
		const renote = await insertNote(past + 1000, { text: null, renoteId: original, renoteUserId: alice });
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await env.finished();
		expect(env.deleted.map(({ id, renoteExists }) => ({ id, renoteExists }))).toEqual([{ id: renote, renoteExists: true }, { id: original, renoteExists: false }]);
	}, 30000);

	test('配送の待ちが多い間は連合に出る投稿を消さず、worker も空け、減ったら続ける', async () => {
		const past = Date.now() - HOUR;
		await insertNote(past);
		await insertNote(past);
		const local = await insertNote(past + 1, { localOnly: true });
		const env = setup({ deliverJobPerSec: 4 });
		// 5 件の待ちと、数えない再送待ち
		await env.deliverQueue.addBulk(Array.from({ length: 5 }, (_, i) => ({ name: 'a', data: {} as never, opts: i === 0 ? { priority: 1 } : {} })));
		await env.deliverQueue.addBulk(Array.from({ length: 50 }, () => ({ name: 'a', data: {} as never, opts: { delay: HOUR } })));
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();

		await vi.waitFor(async () => expect((await env.jobOf()).delay).toBeGreaterThan(1500), 5000);
		await env.dbQueue.add('exportNotes', {}, { removeOnComplete: true });
		await vi.waitFor(() => expect(env.exportNotes).toHaveBeenCalledOnce(), 1000);
		await sleep(2500);
		expect(env.deleted.map(note => note.id)).toEqual([local]);

		// 境目ちょうどまで減れば続ける
		await (await env.deliverQueue.getJobs('waiting'))[0].remove();
		await env.finished();
		expect(await noteIds()).toEqual([]);
		expect(env.sendEmail).toHaveBeenCalledOnce();
		env.expectNoFailure();
	}, 30000);

	test('待ちがとても多くても、30 秒より長くは休まない', async () => {
		await insertNote(Date.now() - HOUR);
		const env = setup({ deliverJobPerSec: 1 });
		await env.deliverQueue.addBulk(Array.from({ length: 200 }, () => ({ name: 'a', data: {} as never })));
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(async () => expect((await env.jobOf()).delay).toBe(30000), 5000);
		expect(env.deleted).toEqual([]);
	});

	test('投稿 1 件の連絡が多いときは、それが送り出されるまで次を消さない', async () => {
		for (let i = 0; i < 3; i++) await insertNote(Date.now() - HOUR);
		const env = setup({ deliverJobPerSec: 10, fanout: 30 });
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(() => expect(env.deleted).toHaveLength(1), 5000);
		await sleep(2500);
		expect(env.deleted).toHaveLength(1);
		await env.deliverQueue.drain();
		await vi.waitFor(() => expect(env.deleted).toHaveLength(2), 5000);
	}, 30000);

	test('ローカルだけの投稿が続いても 1 回の処理は数秒で区切り、ほかのジョブに順番を譲る', async () => {
		for (let i = 0; i < 12; i++) await insertNote(Date.now() - HOUR, { localOnly: true });
		const env = setup({ deleteTime: 300 });
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(() => expect(env.deleted.length).toBeGreaterThan(0), 5000);
		await env.dbQueue.add('exportNotes', {}, { removeOnComplete: true });
		await vi.waitFor(() => expect(env.exportNotes).toHaveBeenCalledOnce(), 3000);
		expect(env.deleted.length).toBeLessThan(12);
		await env.finished();
		expect(await noteIds()).toEqual([]);
		env.expectNoFailure();
	}, 30000);

	test('途中でサーバーを止めてもすぐに止まり、次に起動すると続きから 1 回ずつ消す', async () => {
		for (let i = 0; i < 4; i++) await insertNote(Date.now() - HOUR);
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });
		const worker = env.startWorker();
		await vi.waitFor(() => expect(env.deleted).toHaveLength(2), 5000);
		const stoppedAt = Date.now();
		await worker.stop();
		expect(Date.now() - stoppedAt).toBeLessThan(1000);
		expect(env.sendEmail).not.toHaveBeenCalled();
		expect(await noteIds()).toHaveLength(2);

		env.startWorker();
		await env.finished();
		expect(new Set(env.deleted.map(note => note.id)).size).toBe(4);
		expect(env.deleted).toHaveLength(4);
		expect(env.minInterval()).toBeGreaterThanOrEqual(995);
		expect(env.sendEmail).toHaveBeenCalledOnce();
		env.expectNoFailure();
	}, 30000);

	test('続けて依頼しても 1 つの処理のまま速くならず、消す範囲だけが広がる。終われば、また依頼できる', async () => {
		const now = Date.now();
		for (let i = 0; i < 3; i++) await insertNote(now - HOUR * 3);
		const between = await insertNote(now - HOUR * 2);
		const later = await insertNote(now - 1000);
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR * 2.5);
		env.startWorker();
		await vi.waitFor(() => expect(env.deleted).toHaveLength(1), 5000);
		await Promise.all([1, 2, 3].map(() => env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR)));
		// 遅れて届いた古い依頼で、範囲が狭まらない
		await env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR * 2.6);
		expect(await env.jobs()).toHaveLength(1);
		await env.finished();
		expect(env.deleted).toHaveLength(4);
		expect(env.deleted.map(note => note.id)).toContain(between);
		expect(env.minInterval()).toBeGreaterThanOrEqual(995);
		expect(await noteIds()).toEqual([later]);
		expect(env.sendEmail).toHaveBeenCalledOnce();

		await env.queueService.createTruncateAccountJob({ id: alice });
		await env.finished();
		expect(await noteIds()).toEqual([]);
		expect(env.sendEmail).toHaveBeenCalledTimes(2);
		env.expectNoFailure();
	}, 30000);

	test('最後の回の間に届いた依頼の分も消してから終わる', async () => {
		const now = Date.now();
		await insertFile(now - HOUR * 3);
		const between = await insertNote(now - HOUR * 2);
		const env = setup();
		let request: Promise<void> | undefined;
		env.deleteFile.mockImplementationOnce(async file => {
			await db.getRepository(MiDriveFile).delete({ id: file.id });
			// 依頼の側は今の回が終わるのを見届けるので、ここでは待たない
			request = env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR);
			await sleep(200);
		});
		await env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR * 2.5);
		env.startWorker();
		await env.finished();
		await request;
		// 見届ける側が、済んだ分をもう一度積まない
		expect(await env.jobs()).toEqual([]);
		expect(env.deleted.map(note => note.id)).toEqual([between]);
		expect(env.sendEmail).toHaveBeenCalledOnce();
	}, 30000);

	test('最後の読み直しのあと、終わる前に届いた依頼も失われない', async () => {
		const now = Date.now();
		const between = await insertNote(now - HOUR * 2);
		const env = setup();
		const profiles = db.getRepository(MiUserProfile);
		const read = profiles.findOneByOrFail.bind(profiles);
		let request: Promise<void> | undefined;
		const spy = vi.spyOn(profiles, 'findOneByOrFail').mockImplementationOnce(async where => {
			request = env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR);
			await sleep(300);
			return await read(where);
		});
		await env.queueService.createTruncateAccountJob({ id: alice }, now - HOUR * 2.5);
		env.startWorker();
		await vi.waitFor(() => expect(request).toBeDefined(), 5000);
		await request;
		await env.finished();
		spy.mockRestore();
		expect(env.deleted.map(note => note.id)).toEqual([between]);
		expect(env.sendEmail).toHaveBeenCalledTimes(2);
		env.expectNoFailure();
	}, 30000);

	test('別の人の処理は並んで進み、それぞれ 1 秒に 1 件を守る', async () => {
		for (const userId of [alice, bob]) for (let i = 0; i < 3; i++) await insertNote(Date.now() - HOUR, { userId });
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });
		await env.queueService.createTruncateAccountJob({ id: bob });
		env.startWorker();
		await env.finished();
		expect(env.deleted).toHaveLength(6);
		for (const userId of [alice, bob]) expect(env.minInterval(userId)).toBeGreaterThanOrEqual(995);
		expect(env.sendEmail).toHaveBeenCalledTimes(2);
	}, 30000);

	test('更新の前に積まれた古い形のジョブも、作られた時刻までを 1 つの流れで消す', async () => {
		const now = Date.now();
		for (let i = 0; i < 3; i++) await insertNote(now - HOUR * 2);
		const later = await insertNote(now - 1000);
		const env = setup();
		for (let i = 0; i < 2; i++) {
			await env.dbQueue.add('truncateAccount', { user: { id: alice } }, { timestamp: now - HOUR + i, removeOnComplete: true, removeOnFail: true });
		}
		env.startWorker();
		await env.finished();
		expect(env.deleted).toHaveLength(3);
		expect(env.minInterval()).toBeGreaterThanOrEqual(995);
		expect(await noteIds()).toEqual([later]);
		expect(env.sendEmail).toHaveBeenCalledOnce();
		env.expectNoFailure();
	}, 30000);

	test('処理の途中でプロセスが何度落ちても、打ち切られずに最後まで行く', async () => {
		for (let i = 0; i < 5; i++) await insertNote(Date.now() - HOUR);
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });

		for (let i = 1; i <= 3; i++) {
			// ジョブを取ったまま、鍵が切れた worker
			const dead = new Bull.Worker(QUEUE.DB, null, {
				...baseQueueOptions({ ...config, redisForJobQueue: { ...config.redisForJobQueue, prefix } }, QUEUE.DB, redis), stalledInterval: 20,
			});
			closers.push(() => dead.close(true));
			const taken = await vi.waitFor(async () => {
				const job = await dead.getNextJob('dead', { block: false });
				expect(job).toBeDefined();
				return job!;
			}, 5000);
			await redis.del(`${env.dbQueue.toKey(taken.id!)}:lock`);
			await vi.waitFor(async () => {
				await (dead as any).moveStalledJobsToWait();
				expect(await env.dbQueue.getActiveCount()).toBe(0);
			}, { timeout: 5000, interval: 30 });
			expect((await env.jobOf()).stalledCounter).toBe(1);

			const worker = env.startWorker();
			await vi.waitFor(() => expect(env.deleted.length).toBeGreaterThanOrEqual(i), 5000);
			await worker.stop();
			expect((await env.jobOf()).stalledCounter).toBe(0);
		}

		env.startWorker();
		await env.finished();
		expect(env.deleted).toHaveLength(5);
		expect(env.sendEmail).toHaveBeenCalledOnce();
		env.expectNoFailure();
	}, 60000);

	test('失敗したら記録し、間を空けて続きから進める。進めたら失敗の回数を数え直す', async () => {
		const past = Date.now() - HOUR;
		for (let i = 0; i < 3; i++) await insertNote(past);
		const env = setup();
		env.deleteNote.mockRejectedValueOnce(new Error('db down'));
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(() => expect(env.captureMessage).toHaveBeenCalledOnce(), 5000);
		await vi.waitFor(async () => expect((await env.jobOf()).attemptsMade).toBe(1), 5000);
		expect((await env.jobOf()).delay).toBe(10000);
		await (await env.jobOf()).promote();
		await vi.waitFor(() => expect(env.deleted).toHaveLength(1), 5000);
		await vi.waitFor(async () => expect(await (await env.jobOf()).getState()).toBe('delayed'), 5000);
		expect((await env.jobOf()).attemptsMade).toBe(0);
		await env.finished();
		expect(env.deleted).toHaveLength(3);
		expect(env.captureMessage).toHaveBeenCalledOnce();
		expect(env.sendEmail).toHaveBeenCalledOnce();
	}, 30000);

	test('毎回少し進んでから失敗しても、失敗の回数の上限で打ち切られない', async () => {
		for (let i = 0; i < 30; i++) await insertFile(Date.now() - HOUR);
		const env = setup();
		const run = env.deleteFile.getMockImplementation()!;
		let calls = 0;
		env.deleteFile.mockImplementation(async file => {
			if (++calls % 3 === 0) throw new Error('storage is busy');
			await run(file);
		});
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(async () => {
			await (await env.jobOf())?.promote().catch(() => {});
			expect(await env.jobs()).toEqual([]);
		}, { timeout: 20000, interval: 30 });
		expect(env.captureMessage.mock.calls.length).toBeGreaterThan(10);
		expect(await fileIds()).toEqual([]);
		expect(env.sendEmail).toHaveBeenCalledOnce();
	}, 30000);

	test('同じ所で失敗し続けたときは、上限で終わる', async () => {
		await insertFile(Date.now() - HOUR);
		const env = setup();
		env.deleteFile.mockRejectedValue(new Error('storage is broken'));
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(async () => {
			await (await env.jobOf())?.promote().catch(() => {});
			expect(await env.jobs()).toEqual([]);
		}, { timeout: 20000, interval: 30 });
		expect(env.captureMessage).toHaveBeenCalledTimes(10);
		expect(env.sendEmail).not.toHaveBeenCalled();
	}, 30000);

	test('メールを送ったあと、終わりを記録する前に落ちても、2 通目は送らない', async () => {
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });
		await (await env.jobOf()).updateProgress({ notified: true });
		env.startWorker();
		await env.finished();
		expect(env.sendEmail).not.toHaveBeenCalled();
		env.expectNoFailure();
	});

	test.each([
		['削除中になった', () => db.getRepository(MiUser).update(alice, { isDeleted: true })],
		['行ごと消えた', () => db.getRepository(MiUser).delete(alice)],
	])('途中でアカウントが%sら、失敗にせずに終わる', async (_, remove) => {
		for (let i = 0; i < 4; i++) await insertNote(Date.now() - HOUR);
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(() => expect(env.deleted).toHaveLength(1), 5000);
		await remove();
		await env.finished();
		expect(env.deleted.length).toBeLessThanOrEqual(2);
		expect(env.sendEmail).not.toHaveBeenCalled();
		env.expectNoFailure();
	}, 30000);

	test('凍結されている間は休み、解除されたら続ける', async () => {
		for (let i = 0; i < 2; i++) await insertNote(Date.now() - HOUR);
		await insertNote(Date.now() - HOUR, { localOnly: true });
		await db.getRepository(MiUser).update(alice, { isSuspended: true });
		const env = setup();
		await env.queueService.createTruncateAccountJob({ id: alice });
		env.startWorker();
		await vi.waitFor(async () => expect((await env.jobOf()).delay).toBe(HOUR), 5000);
		expect(env.deleted).toEqual([]);

		await db.getRepository(MiUser).update(alice, { isSuspended: false });
		await (await env.jobOf()).promote();
		await env.finished();
		expect(env.deleted).toHaveLength(3);
		expect(env.sendEmail).toHaveBeenCalledOnce();
		env.expectNoFailure();
	}, 30000);
});

describe('IdService.genTimePrefix', () => {
	test.each([['aid', 1], ['aidx', 1], ['meid', 1], ['meidg', 1], ['ulid', 1], ['objectid', 1000]])('%s: 前の時刻の ID だけが、JS でも DB でも小さくなる', async (method, unit) => {
		const service = new IdService({ id: method } as never);
		const time = Date.now() - HOUR;
		const until = service.genTimePrefix(time);
		const isBefore = async (id: string) => {
			const [{ before }] = await db.query('SELECT $1::varchar < $2::varchar AS before', [id, until]);
			expect(id < until).toBe(before);
			return before;
		};
		for (let i = 0; i < 50; i++) {
			expect(await isBefore(service.gen(time - unit))).toBe(true);
			expect(await isBefore(service.gen(time))).toBe(false);
			expect(await isBefore(service.gen(time + unit))).toBe(false);
		}
		expect(await isBefore(service.gen(time - HOUR * 24 * 3650))).toBe(true);
	});
});
