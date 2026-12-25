/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Global, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { queueTypes } from 'cherrypick-js';
import * as Bull from 'bullmq';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import { loadConfig } from '@/config.js';
import { QueueModule } from '@/core/QueueModule.js';
import { QUEUE_TYPES, QueueService } from '@/core/QueueService.js';
import { QueueProcessorService } from '@/queue/QueueProcessorService.js';
import { QueueLoggerService } from '@/queue/QueueLoggerService.js';
import { TelemetryService } from '@/core/telemetry/TelemetryService.js';
import { AutoRenoteService } from '@/core/AutoRenoteService.js';
import { CleanRemoteNotesProcessorService } from '@/queue/processors/CleanRemoteNotesProcessorService.js';
import { AutoDeleteNotesProcessorService } from '@/queue/processors/AutoDeleteNotesProcessorService.js';

// 分ける前の版が system に登録していた定義の写し
const OLD_DEFS: { name: string; pattern: string; tz?: string }[] = [
	{ name: 'tickCharts', pattern: '55 * * * *' },
	{ name: 'resyncCharts', pattern: '0 0 * * *' },
	{ name: 'cleanCharts', pattern: '0 0 * * *' },
	{ name: 'aggregateRetention', pattern: '0 0 * * *' },
	{ name: 'clean', pattern: '0 0 * * *' },
	{ name: 'checkHataskFlowers', pattern: '* * * * *' },
	{ name: 'checkAutoRenotes', pattern: '* * * * *' },
	{ name: 'checkHataskMoodReminders', pattern: '* * * * *' },
	{ name: 'refreshHataskRecap', pattern: '20 */3 * * *' },
	{ name: 'checkExpiredMutings', pattern: '*/5 * * * *' },
	{ name: 'bakeBufferedReactions', pattern: '0 0 * * *' },
	{ name: 'checkModeratorsActivity', pattern: '30 * * * *' },
	{ name: 'cleanRemoteNotes', pattern: '0 4 * * *' },
	{ name: 'autoDeleteNotes', pattern: '0 3 * * *' },
	{ name: 'sendNotificationEmailDigest', pattern: '0 8,12,20 * * *', tz: 'Asia/Tokyo' },
];
const MOVED = ['resyncCharts', 'cleanCharts', 'aggregateRetention', 'clean', 'cleanRemoteNotes', 'autoDeleteNotes'];
const REMAINING = OLD_DEFS.map(def => def.name).filter(name => !MOVED.includes(name));

// 分ける前の版の onModuleInit と同じ手順
async function oldModuleInit(queue: Bull.Queue): Promise<void> {
	for (const def of OLD_DEFS) {
		await queue.upsertJobScheduler(def.name, { pattern: def.pattern, immediately: false, ...(def.tz ? { tz: def.tz } : {}) }, {
			name: def.name,
			opts: { removeOnComplete: { age: 3600 * 24 * 7 }, removeOnFail: { age: 3600 * 24 * 7 } },
		});
	}
	for (const scheduler of await queue.getJobSchedulers()) {
		if (!OLD_DEFS.some(def => def.name === scheduler.key)) await queue.removeJobScheduler(scheduler.key);
	}
}

const schedulersOf = async (queue: Bull.Queue) => (await queue.getJobSchedulers())
	.map(({ key, name, pattern, tz, next }) => ({ key, name, pattern, tz, next })).sort((a, b) => a.key.localeCompare(b.key));
const keysOf = async (queue: Bull.Queue) => (await queue.getJobSchedulers()).map(s => s.key).sort();
const delayedOf = async (queue: Bull.Queue) => (await queue.getDelayed()).map(job => job.name).sort();
const waitingOf = async (queue: Bull.Queue) => (await queue.getWaiting()).map(job => job.name).sort();
const sorted = (names: string[]) => [...names].sort();

describe('systemDaily queue', () => {
	let redis: Redis.Redis;
	let config: ReturnType<typeof loadConfig>;
	let modules: TestingModule[];
	let closers: (() => Promise<unknown>)[];

	beforeEach(() => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const base = loadConfig();
		config = { ...base, redisForJobQueue: { ...base.redisForJobQueue, prefix: `test-${randomUUID()}` } };
		redis = new Redis.Redis({ ...base.redisForJobQueue, keyPrefix: undefined, maxRetriesPerRequest: null });
		modules = [];
		closers = [];
	});

	afterEach(async () => {
		vi.useRealTimers();
		for (const close of closers.reverse()) await close();
		for (const module of modules) await module.close();
		const keys = await redis.keys(`${config.redisForJobQueue.prefix}:*`);
		if (keys.length > 0) await redis.del(...keys);
		redis.disconnect();
	});

	// 新しい版のプロセスを 1 つ用意する。init するまで onModuleInit は走らない
	async function createProcess(): Promise<{ app: TestingModule; service: QueueService }> {
		@Global()
		@Module({
			providers: [{ provide: DI.config, useValue: config }, { provide: DI.redisForJobQueue, useValue: redis }],
			exports: [DI.config, DI.redisForJobQueue],
		})
		class TestGlobalModule {}
		const app = await Test.createTestingModule({ imports: [TestGlobalModule, QueueModule], providers: [QueueService] }).compile();
		modules.push(app);
		return { app, service: app.get(QueueService) };
	}

	// 処理の中身だけを差し替えた、本物の Worker
	function createWorkers(processors: Map<unknown, unknown>): QueueProcessorService {
		const logger: Record<string, unknown> = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {}, succ: () => {} };
		logger.createSubLogger = () => logger;
		const known = new Map<unknown, unknown>([
			[QueueLoggerService, { logger }],
			[TelemetryService, { startSpan: (_name: string, fn: () => unknown) => fn(), captureMessage: () => {} }],
			...processors,
		]);
		const types = Reflect.getMetadata('design:paramtypes', QueueProcessorService) as unknown[];
		const args = types.map((type, i) => i === 0 ? config : i === 1 ? redis : known.get(type) ?? {});
		const workers = new (QueueProcessorService as unknown as new (...args: unknown[]) => QueueProcessorService)(...args);
		closers.push(() => workers.stop());
		return workers;
	}

	test('古い版の登録から移すと、どの処理も 1 つだけ、同じ時刻で登録される', async () => {
		const { app, service } = await createProcess();
		await oldModuleInit(service.systemQueue);
		await service.systemQueue.upsertJobScheduler('retiredJob', { pattern: '0 0 * * *' }, { name: 'retiredJob' });
		const before = (await schedulersOf(service.systemQueue)).filter(s => s.key !== 'retiredJob');
		expect(before.map(s => s.key)).toEqual(sorted(OLD_DEFS.map(def => def.name)));

		await app.init();

		expect(await keysOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect(await keysOf(service.systemDailyQueue)).toEqual(sorted(MOVED));
		expect(await delayedOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect(await delayedOf(service.systemDailyQueue)).toEqual(sorted(MOVED));

		// 分をまたいでも比べられるよう、毎分・5 分ごとの次回だけは時刻を比べない
		const comparable = (list: typeof before) => list.map(s => (s.pattern === '* * * * *' || s.pattern === '*/5 * * * *') ? { ...s, next: null } : s);
		const after = [...await schedulersOf(service.systemQueue), ...await schedulersOf(service.systemDailyQueue)].sort((a, b) => a.key.localeCompare(b.key));
		expect(comparable(after)).toEqual(comparable(before));
	});

	test('何度起動しても、同時に起動しても、互いの登録を消さず増やさない', async () => {
		const processes = [await createProcess(), await createProcess(), await createProcess()];
		const { service } = processes[0];
		await oldModuleInit(service.systemQueue);
		// 別の処理が自分で登録しているキューは触らない
		await service.hataskReminderQueue.upsertJobScheduler('hatask-reminder', { pattern: '0 0 1 1 *' }, { name: 'reminder' });
		await Promise.all(processes.map(({ app }) => app.init()));
		await service.onModuleInit();

		expect(await keysOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect(await keysOf(service.systemDailyQueue)).toEqual(sorted(MOVED));
		expect(await delayedOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect(await delayedOf(service.systemDailyQueue)).toEqual(sorted(MOVED));
		expect(await keysOf(service.hataskReminderQueue)).toEqual(['hatask-reminder']);
	});

	test('古い版があとから起動しても新しいキューは消えず、次の新しい版の起動で元に戻る', async () => {
		const { app, service } = await createProcess();
		await app.init();
		await oldModuleInit(service.systemQueue);
		expect(await keysOf(service.systemQueue)).toEqual(sorted(OLD_DEFS.map(def => def.name)));
		expect(await keysOf(service.systemDailyQueue)).toEqual(sorted(MOVED));

		await service.onModuleInit();
		expect(await keysOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect(await delayedOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect(await delayedOf(service.systemDailyQueue)).toEqual(sorted(MOVED));
	});

	test('止まっている間に過ぎた回は、分ける前の再起動と同じ扱いで、まとめて流さない', async () => {
		const { app, service } = await createProcess();
		const oldQueue = new Bull.Queue('system', { connection: redis, prefix: `${config.redisForJobQueue.prefix}:old` });
		closers.push(() => oldQueue.close());
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 1000 * 60 * 60 * 24 * 3 });
		await oldModuleInit(service.systemQueue);
		await oldModuleInit(oldQueue);
		vi.useRealTimers();
		expect((await service.systemQueue.getDelayed()).every(job => job.timestamp + job.delay < Date.now())).toBe(true);

		await oldModuleInit(oldQueue);
		await app.init();

		const pending = [...await service.systemQueue.getJobs(), ...await service.systemDailyQueue.getJobs()];
		const pendingOld = await oldQueue.getJobs();
		expect(sorted(pending.map(job => job.name))).toEqual(sorted(pendingOld.map(job => job.name)));
		expect(sorted(pending.map(job => job.name))).toEqual(sorted(OLD_DEFS.map(def => def.name)));
		expect(pending.every(job => job.timestamp + job.delay > Date.now() - 60000)).toBe(true);
		expect(await waitingOf(service.systemQueue)).toEqual([]);
		expect(await waitingOf(service.systemDailyQueue)).toEqual([]);
	});

	test('更新の前に積まれて待っていた日次処理は、失われず 1 回だけ動き、登録は戻らない', async () => {
		const { app, service } = await createProcess();
		await oldModuleInit(service.systemQueue);
		const left = (await service.systemQueue.getDelayed()).find(job => job.name === 'cleanRemoteNotes')!;
		await left.promote();
		await app.init();
		expect(await waitingOf(service.systemQueue)).toEqual(['cleanRemoteNotes']);

		const cleanRemoteNotes = vi.fn(async () => {});
		const workers = createWorkers(new Map([[CleanRemoteNotesProcessorService, { process: cleanRemoteNotes }]]));
		void workers.start();
		await vi.waitFor(async () => expect(await service.systemQueue.getCompletedCount()).toBe(1), 10000);
		await sleep(300);

		expect(cleanRemoteNotes).toHaveBeenCalledOnce();
		expect(await keysOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect((await delayedOf(service.systemQueue)).filter(name => MOVED.includes(name))).toEqual([]);
		expect(await delayedOf(service.systemDailyQueue)).toEqual(sorted(MOVED));
	});

	test('古い版のプロセスが日次処理を動かしている間に更新しても、終わったあとに登録は戻らない', async () => {
		const { app, service } = await createProcess();
		await oldModuleInit(service.systemQueue);
		let release!: () => void;
		const held = new Promise<void>(resolve => { release = resolve; });
		const oldWorker = new Bull.Worker('system', async job => { if (job.name === 'cleanRemoteNotes') await held; }, {
			connection: redis, prefix: `${config.redisForJobQueue.prefix}:queue:system`,
		});
		closers.push(() => oldWorker.close());
		await (await service.systemQueue.getDelayed()).find(job => job.name === 'cleanRemoteNotes')!.promote();
		await vi.waitFor(async () => expect(await service.systemQueue.getActiveCount()).toBe(1), 10000);

		await app.init();
		release();
		await vi.waitFor(async () => expect(await service.systemQueue.getActiveCount()).toBe(0), 10000);
		await sleep(300);

		expect(await keysOf(service.systemQueue)).toEqual(sorted(REMAINING));
		expect((await delayedOf(service.systemQueue)).filter(name => MOVED.includes(name))).toEqual([]);
		expect(await delayedOf(service.systemDailyQueue)).toEqual(sorted(MOVED));
	});

	test('長い日次処理の間も毎分の処理は進み、日次処理どうしは重ならない', async () => {
		const { service } = await createProcess();
		let release!: () => void;
		const held = new Promise<void>(resolve => { release = resolve; });
		const cleanRemoteNotes = vi.fn(() => held);
		const autoDeleteNotes = vi.fn(async () => {});
		const checkAutoRenotes = vi.fn(async () => {});
		const workers = createWorkers(new Map<unknown, unknown>([
			[CleanRemoteNotesProcessorService, { process: cleanRemoteNotes }],
			[AutoDeleteNotesProcessorService, { process: autoDeleteNotes }],
			[AutoRenoteService, { process: checkAutoRenotes }],
		]));
		closers.push(async () => release());
		void workers.start();

		await service.systemDailyQueue.add('cleanRemoteNotes', {});
		await vi.waitFor(() => expect(cleanRemoteNotes).toHaveBeenCalledOnce(), 10000);
		await service.systemDailyQueue.add('autoDeleteNotes', {});
		for (let i = 1; i <= 3; i++) {
			await service.systemQueue.add('checkAutoRenotes', {});
			await vi.waitFor(async () => expect(await service.systemQueue.getCompletedCount()).toBe(i), 10000);
		}
		expect(checkAutoRenotes).toHaveBeenCalledTimes(3);
		expect(autoDeleteNotes).not.toHaveBeenCalled();
		expect(await waitingOf(service.systemDailyQueue)).toEqual(['autoDeleteNotes']);

		// 分ける前の形（同じ system に積む）では、毎分の処理が待たされる
		await service.systemQueue.add('cleanRemoteNotes', {});
		await vi.waitFor(() => expect(cleanRemoteNotes).toHaveBeenCalledTimes(2), 10000);
		await service.systemQueue.add('checkAutoRenotes', {});
		await sleep(500);
		expect(checkAutoRenotes).toHaveBeenCalledTimes(3);

		release();
		await vi.waitFor(() => {
			expect(checkAutoRenotes).toHaveBeenCalledTimes(4);
			expect(autoDeleteNotes).toHaveBeenCalledOnce();
		}, 10000);
	});

	test('停止の処理は、動いている日次処理が終わるのを待つ', async () => {
		const { service } = await createProcess();
		let release!: () => void;
		const held = new Promise<void>(resolve => { release = resolve; });
		const cleanRemoteNotes = vi.fn(() => held);
		const workers = createWorkers(new Map([[CleanRemoteNotesProcessorService, { process: cleanRemoteNotes }]]));
		void workers.start();
		await service.systemDailyQueue.add('cleanRemoteNotes', {});
		await vi.waitFor(() => expect(cleanRemoteNotes).toHaveBeenCalledOnce(), 10000);

		let stopped = false;
		const stopping = workers.stop().then(() => { stopped = true; });
		await sleep(300);
		expect(stopped).toBe(false);
		release();
		await stopping;
		expect(await service.systemDailyQueue.getCompletedCount()).toBe(1);
	});

	test('管理画面の一覧と操作で新しいキューを扱え、画面側の一覧とそろっている', async () => {
		const { service } = await createProcess();
		expect([...queueTypes]).toEqual([...QUEUE_TYPES]);
		expect((await service.queueGetQueues()).map(queue => queue.name)).toEqual([...QUEUE_TYPES]);

		await service.systemDailyQueue.add('clean', {}, { jobId: 'job' });
		expect((await service.queueGetJobs('systemDaily', ['wait'])).map(job => job.name)).toEqual(['clean']);
		expect((await service.queueGetQueue('systemDaily')).name).toBe('systemDaily');
		await service.queuePause('systemDaily');
		expect(await service.systemDailyQueue.isPaused()).toBe(true);
		expect(await service.systemQueue.isPaused()).toBe(false);
		await service.queueResume('systemDaily');
		await service.queueRemoveJob('systemDaily', 'job');
		expect(await service.systemDailyQueue.getWaitingCount()).toBe(0);
	});
});
