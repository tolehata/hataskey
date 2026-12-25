/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Global, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiFollowing, MiNote, MiPoll, MiPollVote, MiUser } from '@/models/_.js';
import { QueueModule } from '@/core/QueueModule.js';
import { QueueService } from '@/core/QueueService.js';
import { PollService } from '@/core/PollService.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { TelemetryService } from '@/core/telemetry/TelemetryService.js';
import { QueueProcessorService } from '@/queue/QueueProcessorService.js';
import { QueueLoggerService } from '@/queue/QueueLoggerService.js';
import type { DataSource } from 'typeorm';

/* eslint-disable @typescript-eslint/no-explicit-any -- 要る所だけを持つ代わりの物を渡す。 */

// アンケートの票数の更新を、本物の DB・Redis・BullMQ で確かめる。配送のキューには積まず、外へは何も送らない。
const PREFIX = 'pqu';
const NOTE = `${PREFIX}note`;
const ALICE = `${PREFIX}alice`;
const VOTERS = Array.from({ length: 12 }, (_, i) => `${PREFIX}v${i}`);
const INBOX = 'https://remote.example/inbox';

type Sent = { votes: number[]; to: string[]; actor: string };
type Process = { app: TestingModule; queue: QueueService; poll: PollService; redis: Redis.Redis };

let db: DataSource;
let config: ReturnType<typeof loadConfig>;
let redis: Redis.Redis;
let closers: (() => Promise<unknown>)[];
let sent: Sent[];
/** 送る直前に割り込む処理 */
let beforeSend: (() => Promise<void>) | null;
let voteCount: number;
const error = vi.fn();
const warn = vi.fn();
const publishNoteStream = vi.fn();

const clear = (entity: any, column = 'id') => db.getRepository(entity).createQueryBuilder().delete().where(`"${column}" LIKE :id`, { id: `${PREFIX}%` }).execute();
const clearNotes = async () => {
	await clear(MiPollVote);
	await clear(MiPoll, 'noteId');
	await clear(MiNote);
};
const sentKey = `questionUpdate:sent:${NOTE}`;
const reservedKey = `questionUpdate:reserved:${NOTE}`;
const getNote = () => db.getRepository(MiNote).findOneByOrFail({ id: NOTE });
const getVotes = async () => (await db.getRepository(MiPoll).findOneByOrFail({ noteId: NOTE })).votes;
const delayedJobs = async (p: Process) => (await p.queue.objectStorageQueue.getDelayed()).filter(job => job.name === 'deliverQuestionUpdate');

beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
	await clearNotes();
	await clear(MiUser);
	const name = (id: string) => ({ username: id, usernameLower: id });
	await db.getRepository(MiUser).insert([
		...[ALICE, ...VOTERS].map(id => ({ id, ...name(id), host: null })),
		{ id: `${PREFIX}r`, ...name(`${PREFIX}r`), host: 'remote.example', uri: 'https://remote.example/r', inbox: `${INBOX}/r`, sharedInbox: INBOX },
	]);
	await db.getRepository(MiFollowing).insert({
		id: `${PREFIX}f`, followerId: `${PREFIX}r`, followeeId: ALICE, followerHost: 'remote.example', followerInbox: `${INBOX}/r`, followerSharedInbox: INBOX,
	});
}, 60000);

afterAll(async () => {
	if (db == null) return;
	await clearNotes();
	await clear(MiFollowing);
	await clear(MiUser);
	await db.destroy();
});

beforeEach(async () => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const base = loadConfig();
	const prefix = `test-${randomUUID()}`;
	config = { ...base, redisForJobQueue: { ...base.redisForJobQueue, prefix }, redis: { ...base.redis, keyPrefix: `${prefix}:` } };
	closers = [];
	sent = [];
	beforeSend = null;
	voteCount = 0;
	error.mockReset();
	warn.mockReset();
	publishNoteStream.mockReset();
	redis = new Redis.Redis(config.redis);
	await db.getRepository(MiUser).update(ALICE, { isSuspended: false, isDeleted: false });
	await clearNotes();
	await db.getRepository(MiNote).insert({ id: NOTE, userId: ALICE, text: 'q', visibility: 'home', hasPoll: true, deliveryTargets: null });
	await db.getRepository(MiPoll).insert({
		noteId: NOTE, multiple: false, choices: ['a', 'b'], votes: [0, 0], noteVisibility: 'home', userId: ALICE, userHost: null, expiresAt: new Date(Date.now() + 1000 * 60 * 60),
	});
});

afterEach(async () => {
	for (const close of closers.reverse()) await close();
	const raw = new Redis.Redis({ ...config.redis, keyPrefix: undefined });
	const keys = await raw.keys(`${config.redisForJobQueue.prefix}:*`);
	if (keys.length > 0) await raw.del(...keys);
	raw.disconnect();
	redis.disconnect();
	vi.restoreAllMocks();
});

/** サーバーのプロセスを 1 つ用意する。Redis の接続もキューも、プロセスごとに別に持つ */
async function createProcess(): Promise<Process & { close: () => Promise<void> }> {
	const jobRedis = new Redis.Redis({ ...config.redisForJobQueue, keyPrefix: undefined, maxRetriesPerRequest: null });
	const ownRedis = new Redis.Redis(config.redis);
	@Global()
	@Module({
		providers: [{ provide: DI.config, useValue: config }, { provide: DI.redisForJobQueue, useValue: jobRedis }],
		exports: [DI.config, DI.redisForJobQueue],
	})
	class TestGlobalModule {}
	const app = await Test.createTestingModule({ imports: [TestGlobalModule, QueueModule], providers: [QueueService] }).compile();
	const queue = app.get(QueueService);
	const loggerService: any = { getLogger: () => ({ error, warn, createSubLogger: () => ({}) }) };
	const entities: any = { isLocalUser: (user: any) => user.host == null, isRemoteUser: (user: any) => user.host != null, genLocalUserUri: (id: string) => `https://local.example/users/${id}` };
	const renderer = Object.setPrototypeOf({
		config: { url: 'https://local.example' }, userEntityService: entities, addContext: (x: unknown) => x,
		renderNote: async () => ({ type: 'Question', to: [], cc: [], votes: await getVotes() }),
	}, ApRendererService.prototype);
	const deliverMany: any = async (user: any, activity: any, inboxes: Map<string, boolean>) => {
		await beforeSend?.();
		expect(activity.type).toBe('Update');
		sent.push({ votes: activity.object.votes, to: [...inboxes.keys()], actor: user.id });
	};
	const poll = new PollService(
		db.getRepository(MiUser) as any, db.getRepository(MiNote) as any, db.getRepository(MiPoll) as any, db.getRepository(MiPollVote) as any,
		entities, { gen: () => `${PREFIX}pv${voteCount++}` } as any, { deliverToRelays: vi.fn() } as any, { publishNoteStream } as any,
		{ checkBlocked: async () => false } as any, renderer,
		new ApDeliverManagerService(db.getRepository(MiFollowing) as any, entities, { deliverMany } as any, loggerService),
		ownRedis, queue, loggerService,
	);
	let closed = false;
	const close = async () => {
		if (closed) return;
		closed = true;
		await app.close();
		jobRedis.disconnect();
		ownRedis.disconnect();
	};
	closers.push(close);
	return { app, queue, poll, redis: ownRedis, close };
}

/** 本物の Worker を動かす。票数の更新のほかの処理は空 */
function startWorkers(p: Process) {
	const logger: Record<string, unknown> = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {}, succ: () => {} };
	logger.createSubLogger = () => logger;
	const known = new Map<unknown, unknown>([
		[QueueLoggerService, { logger }],
		[TelemetryService, { startSpan: (_name: string, fn: () => unknown) => fn(), captureMessage: () => {} }],
		[PollService, p.poll],
	]);
	const connection = new Redis.Redis({ ...config.redisForJobQueue, keyPrefix: undefined, maxRetriesPerRequest: null });
	const types = Reflect.getMetadata('design:paramtypes', QueueProcessorService) as unknown[];
	const args = types.map((type, i) => i === 0 ? config : i === 1 ? connection : known.get(type) ?? {});
	const workers = new (QueueProcessorService as unknown as new (...args: unknown[]) => QueueProcessorService)(...args);
	let stopped = false;
	const stop = async () => {
		if (stopped) return;
		stopped = true;
		await workers.stop();
		connection.disconnect();
	};
	closers.push(stop);
	void workers.start();
	return stop;
}

/** 票を入れ、呼び出し元と同じように、続けて更新を伝える */
async function vote(p: Process, voter: number, choice = 0) {
	const note = await getNote();
	await p.poll.vote({ id: VOTERS[voter] } as MiUser, note, choice);
	await p.poll.deliverQuestionUpdate(note);
}

/** 30 秒の残りを縮める */
const shorten = (ms: number) => redis.pexpire(sentKey, ms);

describe('アンケートの票数の更新', () => {
	test('1 票だけなら、すぐ 1 回だけ送り、予約は残さない', async () => {
		const p = await createProcess();
		await vote(p, 0);

		expect(sent).toEqual([{ votes: [1, 0], to: [INBOX], actor: ALICE }]);
		expect(await delayedJobs(p)).toEqual([]);
		expect(await redis.exists(reservedKey)).toBe(0);
		const rest = await redis.pttl(sentKey);
		expect(rest).toBeGreaterThan(25000);
		expect(rest).toBeLessThanOrEqual(30000);
		expect(error).not.toHaveBeenCalled();
	});

	test('続けて入った票は、別々のプロセスで受けても 1 つの予約になり、最後の票数を 1 回だけ送る', async () => {
		const processes = [await createProcess(), await createProcess()];
		const [p] = processes;
		await vote(p, 0);
		await Promise.all(VOTERS.slice(1, 9).map((_, i) => vote(processes[i % 2], i + 1, i % 2)));

		expect(sent).toHaveLength(1);
		// このサーバーの中の表示は、1 票ごとにすぐ伝える
		expect(publishNoteStream).toHaveBeenCalledTimes(9);
		const [job, ...others] = await delayedJobs(p);
		expect(others).toEqual([]);
		expect(job.data).toEqual({ noteId: NOTE });
		expect(job.delay).toBeGreaterThan(20000);
		expect(job.delay).toBeLessThanOrEqual(30000);
		expect(job.opts.attempts).toBe(5);

		// 30 秒がたった形にする
		await redis.del(sentKey);
		await job.promote();
		startWorkers(p);
		startWorkers(processes[1]);
		await vi.waitFor(() => expect(sent).toHaveLength(2), 10000);
		await sleep(300);

		expect(sent).toHaveLength(2);
		expect(sent[1].votes).toEqual([5, 4]);
		expect(sent[1].votes).toEqual(await getVotes());
		expect(await delayedJobs(p)).toEqual([]);
		// まとめて送ったあとも、次の 30 秒は送らない
		expect(await redis.pttl(sentKey)).toBeGreaterThan(25000);
		await vote(p, 9);
		expect(sent).toHaveLength(2);
		expect(await delayedJobs(p)).toHaveLength(1);
	});

	test('残り時間だけ待って、BullMQ の遅延のとおりに送る', async () => {
		const p = await createProcess();
		startWorkers(p);
		await vote(p, 0);
		await shorten(1000);
		const start = Date.now();
		await vote(p, 1);
		await vote(p, 2);
		await vi.waitFor(() => expect(sent).toHaveLength(2), 10000);

		expect(Date.now() - start).toBeGreaterThan(700);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [3, 0]]);
	});

	test('まとめた分を送っている最中に入った票も、次の 1 回で必ず送る', async () => {
		const p = await createProcess();
		startWorkers(p);
		await vote(p, 0);
		await shorten(200);

		let release!: () => void;
		const held = new Promise<void>(resolve => { release = resolve; });
		const sending = vi.fn(() => held);
		beforeSend = sending;
		await vote(p, 1);
		await vi.waitFor(() => expect(sending).toHaveBeenCalledOnce(), 10000);

		// ジョブはもう票数を読み終えて、実行中のまま
		await shorten(500);
		await vote(p, 2);
		beforeSend = null;
		release();
		await vi.waitFor(() => expect(sent).toHaveLength(3), 10000);
		await sleep(300);

		expect(sent.map(s => s.votes)).toEqual([[1, 0], [2, 0], [3, 0]]);
		expect(await delayedJobs(p)).toEqual([]);
	});

	test('ジョブが起きる直前にほかの票がすぐ送られていたら、続けて送らず、その 30 秒後へ回す', async () => {
		const p = await createProcess();
		await vote(p, 0);
		await vote(p, 1);
		const [first] = await delayedJobs(p);
		await redis.del(sentKey);
		await vote(p, 2);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [3, 0]]);

		await first.remove();
		await p.poll.processQuestionUpdateJob(NOTE);
		expect(sent).toHaveLength(2);
		const [second, ...others] = await delayedJobs(p);
		expect(others).toEqual([]);
		expect(second.delay).toBeGreaterThan(20000);

		// その 1 回で終わり、票が無ければ続かない
		await redis.del(sentKey);
		await second.remove();
		await p.poll.processQuestionUpdateJob(NOTE);
		expect(sent).toHaveLength(3);
		expect(await delayedJobs(p)).toEqual([]);
	});

	test('予約したまま再起動しても、最後の票数を送る', async () => {
		const before = await createProcess();
		await vote(before, 0);
		await shorten(300);
		await vote(before, 1);
		await before.close();
		expect(sent).toHaveLength(1);

		startWorkers(await createProcess());
		await vi.waitFor(() => expect(sent).toHaveLength(2), 10000);
		expect(sent[1].votes).toEqual([2, 0]);
	});

	test('締め切りを過ぎても、予約した最後の 1 回は送る', async () => {
		const p = await createProcess();
		await vote(p, 0);
		await vote(p, 1);
		await db.getRepository(MiPoll).update({ noteId: NOTE }, { expiresAt: new Date(Date.now() - 1000) });
		await redis.del(sentKey);
		await p.poll.processQuestionUpdateJob(NOTE);
		expect(sent.at(-1)?.votes).toEqual([2, 0]);
	});

	test.each([
		['ノートが消えていた', async () => { await clearNotes(); }],
		['作者が凍結されていた', async () => { await db.getRepository(MiUser).update(ALICE, { isSuspended: true }); }],
		['作者が削除の途中だった', async () => { await db.getRepository(MiUser).update(ALICE, { isDeleted: true }); }],
	])('待っている間に%sら、送らずに終える', async (_, change) => {
		const p = await createProcess();
		await vote(p, 0);
		await vote(p, 1);
		await change();
		await redis.del(sentKey);
		await p.poll.processQuestionUpdateJob(NOTE);
		expect(sent).toHaveLength(1);
		expect(error).not.toHaveBeenCalled();
	});

	test.each([
		{ userHost: 'remote.example' }, { localOnly: true }, { channelId: `${PREFIX}c` },
	])('%j のノートでは、DB も Redis も使わずに抜ける', async patch => {
		const p = await createProcess();
		const spies = [vi.spyOn((p.poll as any).notesRepository, 'findOneBy'), vi.spyOn((p.poll as any).usersRepository, 'findOneBy'), vi.spyOn(p.redis, 'set')];
		await p.poll.deliverQuestionUpdate({ id: NOTE, userHost: null, localOnly: false, channelId: null, ...patch });
		for (const spy of spies) expect(spy).not.toHaveBeenCalled();
		expect(sent).toEqual([]);
		expect(await delayedJobs(p)).toEqual([]);
	});

	test('予約の返事だけが失われて送り直されても、自分の予約だと分かり、ジョブを積む', async () => {
		const p = await createProcess();
		await vote(p, 0);
		const set = p.redis.set.bind(p.redis) as (...args: any[]) => Promise<'OK' | null>;
		const spy = vi.spyOn(p.redis, 'set').mockImplementation((async (...args: any[]) => {
			await set(...args);
			return await set(...args);
		}) as any);
		await vote(p, 1);
		expect(await delayedJobs(p)).toHaveLength(1);
		// ほかの票の予約は、自分の物と取り違えない
		await vote(p, 2);
		expect(await delayedJobs(p)).toHaveLength(1);
		spy.mockRestore();
		expect(sent).toHaveLength(1);
	});

	test('リレーへの配送だけが失敗しても、フォロワーのサーバーへ同じ更新を送り直さない', async () => {
		await db.getRepository(MiNote).update(NOTE, { visibility: 'public' });
		const p = await createProcess();
		const deliverToRelays = vi.fn(async () => { throw new Error('relay is broken'); });
		(p.poll as any).relayService = { deliverToRelays };
		startWorkers(p);
		await vote(p, 0);
		await shorten(200);
		await vote(p, 1);
		await vi.waitFor(() => expect(deliverToRelays).toHaveBeenCalledTimes(2), 10000);
		await sleep(300);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [2, 0]]);
		expect(await delayedJobs(p)).toEqual([]);
		expect(await redis.pttl(sentKey)).toBeGreaterThan(25000);
		expect(error).toHaveBeenCalledTimes(2);
	});

	test('Redis につながらない間も、待たずにすぐ送る', async () => {
		const p = await createProcess();
		const unreachable = new Redis.Redis({ ...config.redis, host: '127.0.0.1', port: 1 });
		unreachable.on('error', () => {});
		closers.push(async () => unreachable.disconnect());
		(p.poll as any).redisClient = unreachable;
		const start = Date.now();
		await vote(p, 0);
		await vote(p, 1);
		expect(Date.now() - start).toBeLessThan(2000);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [2, 0]]);
		expect(warn).toHaveBeenCalledTimes(2);
	});

	test('予約の返事が来なければすぐ送り、遅れて通った予約の印は残さない', async () => {
		const p = await createProcess();
		await vote(p, 0);
		const set = p.redis.set.bind(p.redis) as (...args: any[]) => Promise<'OK' | null>;
		vi.spyOn(p.redis, 'set').mockImplementation((async (...args: any[]) => {
			if (args[0] === reservedKey) await sleep(3500);
			return await set(...args);
		}) as any);
		await vote(p, 1);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [2, 0]]);
		await sleep(1000);
		expect(await redis.exists(reservedKey)).toBe(0);
		expect(await delayedJobs(p)).toEqual([]);
	}, 15000);

	test('ジョブを積めなければ、予約を戻してすぐ送る', async () => {
		const p = await createProcess();
		await vote(p, 0);
		vi.spyOn(p.queue, 'createQuestionUpdateJob').mockRejectedValueOnce(new Error('queue down'));
		await vote(p, 1);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [2, 0]]);
		expect(warn).toHaveBeenCalledOnce();
		expect(await redis.exists(reservedKey)).toBe(0);

		// 次の票は、また予約できる
		await vote(p, 2);
		expect(sent).toHaveLength(2);
		expect(await delayedJobs(p)).toHaveLength(1);
	});

	test('Redis が使えなければ、まとめずに 1 票ごとに送る', async () => {
		const p = await createProcess();
		p.redis.disconnect();
		await vote(p, 0);
		await vote(p, 1);
		expect(sent.map(s => s.votes)).toEqual([[1, 0], [2, 0]]);
		expect(error).not.toHaveBeenCalled();
	});

	test('予約の印だけが残っても、寿命が切れれば次の票で予約し直せる', async () => {
		const p = await createProcess();
		await vote(p, 0);
		await vote(p, 1);
		// 待っているジョブだけが失われた形
		for (const job of await delayedJobs(p)) await job.remove();
		const rest = await redis.pttl(reservedKey);
		expect(rest).toBeGreaterThan(30000);
		expect(rest).toBeLessThanOrEqual(60000);
		await redis.del(reservedKey);
		await vote(p, 2);
		expect(await delayedJobs(p)).toHaveLength(1);
	});

	test('すぐ送るのに失敗しても投げずに記録し、次の票を待たせない', async () => {
		const p = await createProcess();
		beforeSend = async () => { throw new Error('deliver failed'); };
		await expect(vote(p, 0)).resolves.toBeUndefined();
		expect(error).toHaveBeenCalledOnce();
		expect(error.mock.calls[0][0]).toMatchObject({ attributes: { noteId: NOTE }, error: new Error('deliver failed') });

		beforeSend = null;
		await vote(p, 1);
		expect(sent.map(s => s.votes)).toEqual([[2, 0]]);
	});

	test('ジョブの送信に失敗したら、BullMQ のやり直しで送れる', async () => {
		const p = await createProcess();
		await vote(p, 0);
		await vote(p, 1);
		await redis.del(sentKey);
		beforeSend = async () => { throw new Error('deliver failed'); };
		await expect(p.poll.processQuestionUpdateJob(NOTE)).rejects.toThrow('deliver failed');

		beforeSend = null;
		await p.poll.processQuestionUpdateJob(NOTE);
		expect(sent.at(-1)?.votes).toEqual([2, 0]);
	});
});
