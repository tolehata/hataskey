/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { StatusError } from '@/misc/status-error.js';
import type { EventLoopUtilization } from 'node:perf_hooks';
import type { SummalyResult } from '@misskey-dev/summaly';
import type { Config } from '@/config.js';
import type { UrlPreviewJob, UrlPreviewWorkerConfig, UrlPreviewWorkerMessage } from './url-preview-worker.js';

/** スレッドが起動して仕事を受けられるようになるまで待つ時間 */
const STARTUP_TIMEOUT = 15_000;
/** スレッドの中の時間切れが先に働くように、外からの打ち切りに足す余裕 */
const KILL_GRACE = 1_000;
/** 1 件の要約で、通信を待たずに計算し続けてよい時間の合計 */
const BUSY_LIMIT = 5_000;
const WATCH_INTERVAL = 100;
/** 使い終えたスレッドを、次の要約のために残しておく時間 */
const IDLE_TIMEOUT = 30_000;
/** 3MB ほどの普通のページを要約できる大きさ。使い切ったときは、そのスレッドだけが終わる（--max-old-space-size を付けて起動すると、そちらが優先される） */
const RESOURCE_LIMITS = { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32 };

/**
 * このプロセスで同時に動かすスレッドの数。重いページでは 1 つで 160MB と CPU 1 つ分を使うので、Redis の枠（全体の数）より小さくする。
 * 3 つあれば、1 人が 2 件を同時に取っても、ほかの人の分が 1 つ残る
 */
export const URL_PREVIEW_WORKERS = Math.min(4, Math.max(3, availableParallelism() - 1));
/** スレッドが空くのを待つ時間 */
const QUEUE_TIMEOUT = 5_000;

type PooledWorker = { worker: Worker; ready: boolean; idleTimer?: NodeJS.Timeout };

/**
 * よその HTML の解析は同期の処理で、細工されたページではとても長くかかることがある。
 * 1 件に 1 つのスレッドを使い、時間を超えたらスレッドごと終わらせる
 */
export class UrlPreviewWorkerPool {
	private readonly workers = new Set<PooledWorker>();
	private readonly idle: PooledWorker[] = [];
	/** 動いている要約を頼んだ人。1 件に 1 つ */
	private readonly running: string[] = [];
	private readonly waiting = new Set<{ actor: string; start: () => void }>();
	private closed = false;

	constructor(
		private readonly config: Config,
		private readonly workerUrl = new URL('./url-preview-worker.js', import.meta.url),
		private readonly concurrency = URL_PREVIEW_WORKERS,
	) {}

	/** actor は枠を数える鍵（budgetActorFromIp の値） */
	public async run(job: UrlPreviewJob, actor: string, signal: AbortSignal): Promise<SummalyResult> {
		await this.acquireSlot(actor, signal);
		try {
			return await this.summarize(job, signal);
		} finally {
			this.running.splice(this.running.indexOf(actor), 1);
			for (const waiter of this.waiting) {
				if (this.hasSlot(waiter.actor)) waiter.start();
			}
		}
	}

	/** Redis の枠の fairShare と同じく、混んできたら 1 人の上限を空きの数まで下げ、1 人で全部を埋められないようにする */
	private hasSlot(actor: string): boolean {
		return this.running.filter(other => other === actor).length < this.concurrency - this.running.length;
	}

	/** スレッドが空くまで待つ。空かなければ 429 */
	private async acquireSlot(actor: string, signal: AbortSignal): Promise<void> {
		if (this.hasSlot(actor)) {
			this.running.push(actor);
			return;
		}
		const { promise, resolve, reject } = Promise.withResolvers<void>();
		// 次に待つ人が数え直せるように、待っていた側が動き出す前に、待ちから外して数へ入れる
		const waiter = { actor, start: () => {
			this.waiting.delete(waiter);
			this.running.push(actor);
			resolve();
		} };
		const giveUp = (reason: unknown) => {
			this.waiting.delete(waiter);
			reject(reason);
		};
		const onAbort = () => giveUp(signal.reason);
		const timer = setTimeout(() => giveUp(new StatusError('Preview capacity exceeded', 429)), QUEUE_TIMEOUT);
		timer.unref();
		signal.addEventListener('abort', onAbort, { once: true });
		this.waiting.add(waiter);
		try {
			await promise;
		} finally {
			clearTimeout(timer);
			signal.removeEventListener('abort', onAbort);
		}
	}

	private async summarize(job: UrlPreviewJob, signal: AbortSignal): Promise<SummalyResult> {
		signal.throwIfAborted();
		if (this.closed) throw new StatusError('Preview service is shutting down', 503);
		const entry = this.idle.pop() ?? this.spawn();
		clearTimeout(entry.idleTimer);

		let reply: Exclude<UrlPreviewWorkerMessage, 'ready'>;
		try {
			reply = await this.execute(entry, job, signal);
		} catch (error) {
			// 呼び出し元が枠を返す前に、スレッドとその通信が止まるのを待つ
			await entry.worker.terminate();
			throw error;
		}

		this.idle.push(entry);
		entry.idleTimer = setTimeout(() => {
			this.forget(entry);
			void entry.worker.terminate();
		}, IDLE_TIMEOUT);
		entry.idleTimer.unref();

		if (!reply.ok) throw new Error(reply.message);
		return reply.summary;
	}

	public async close(): Promise<void> {
		this.closed = true;
		await Promise.all(Array.from(this.workers, entry => {
			clearTimeout(entry.idleTimer);
			return entry.worker.terminate();
		}));
	}

	private spawn(): PooledWorker {
		// 要約に要る設定だけを渡す
		const workerData: UrlPreviewWorkerConfig = {
			allowedPrivateNetworks: this.config.allowedPrivateNetworks,
			deliverJobConcurrency: this.config.deliverJobConcurrency,
			outgoingAddress: this.config.outgoingAddress,
			proxy: this.config.proxy,
			proxyBypassHosts: this.config.proxyBypassHosts,
			userAgent: this.config.userAgent,
		};
		const worker = new Worker(this.workerUrl, { workerData, resourceLimits: RESOURCE_LIMITS });
		const entry: PooledWorker = { worker, ready: false };
		this.workers.add(entry);
		// 待機中の異常終了を、プロセス全体の未処理の例外にしない
		worker.on('error', () => {});
		worker.once('exit', () => this.forget(entry));
		// 待機中のスレッドが、プロセスの終了を妨げないようにする
		worker.unref();
		return entry;
	}

	private forget(entry: PooledWorker): void {
		clearTimeout(entry.idleTimer);
		this.workers.delete(entry);
		const index = this.idle.indexOf(entry);
		if (index !== -1) this.idle.splice(index, 1);
	}

	/** 返事を受け取れたら解決する。スレッドを使い続けられない終わり方のときは reject する */
	private execute(entry: PooledWorker, job: UrlPreviewJob, signal: AbortSignal): Promise<Exclude<UrlPreviewWorkerMessage, 'ready'>> {
		const { worker } = entry;
		return new Promise((resolve, reject) => {
			let deadline = performance.now() + STARTUP_TIMEOUT;
			let baseline: EventLoopUtilization | undefined;

			const start = () => {
				entry.ready = true;
				baseline = worker.performance.eventLoopUtilization();
				deadline = performance.now() + job.timeout + KILL_GRACE;
				worker.postMessage(job);
			};
			const stop = () => {
				clearInterval(watchdog);
				signal.removeEventListener('abort', onAbort);
				worker.off('message', onMessage).off('error', fail).off('exit', onExit);
			};
			const fail = (error: unknown) => {
				stop();
				reject(error);
			};
			const onMessage = (message: UrlPreviewWorkerMessage) => {
				if (message === 'ready') {
					start();
				} else {
					stop();
					resolve(message);
				}
			};
			const onExit = () => fail(new Error('Preview worker exited'));
			const onAbort = () => fail(signal.reason);
			const watchdog = setInterval(() => {
				if (performance.now() > deadline) {
					fail(new Error('Preview worker deadline exceeded'));
				} else if (baseline && worker.performance.eventLoopUtilization(baseline).active > BUSY_LIMIT) {
					fail(new Error('Preview worker was busy for too long'));
				}
			}, WATCH_INTERVAL);

			signal.addEventListener('abort', onAbort, { once: true });
			worker.on('message', onMessage).on('error', fail).on('exit', onExit);
			if (entry.ready) start();
		});
	}
}
