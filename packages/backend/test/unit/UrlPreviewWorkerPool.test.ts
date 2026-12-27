/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { URL_PREVIEW_BUDGET } from '@/misc/resource-budget.js';
import { URL_PREVIEW_WORKERS, UrlPreviewWorkerPool } from '@/server/web/UrlPreviewWorkerPool.js';

// 要約の代わりに、/stall には返事をせず、ほかにはすぐ返事をするスレッド。build した物は要らない
const workerUrl = new URL('data:text/javascript,' + encodeURIComponent(`
import { parentPort } from 'node:worker_threads';
parentPort.on('message', job => { if (job.url !== '/stall') parentPort.postMessage({ ok: true, summary: { title: job.url } }); });
parentPort.postMessage('ready');
`));

const pools: UrlPreviewWorkerPool[] = [];
afterEach(async () => {
	vi.useRealTimers();
	await Promise.all(pools.splice(0).map(pool => pool.close()));
});

function setup(concurrency: number) {
	const pool = new UrlPreviewWorkerPool({} as never, workerUrl, concurrency);
	pools.push(pool);
	const run = (url: string, actor: string, signal = new AbortController().signal) => pool.run({ url, timeout: 10_000 } as never, actor, signal);
	/** 止めるまでスレッドを使い続ける要約 */
	const hold = (actor: string) => {
		const controller = new AbortController();
		const done = run('/stall', actor, controller.signal).catch(() => {});
		return () => {
			controller.abort(new Error('stopped'));
			return done;
		};
	};
	return { run, hold, running: () => (pool as any).running.length as number, waiting: () => (pool as any).waiting.size as number };
}

describe('要約のスレッドの同時数', () => {
	test('全体の枠より小さく、1 人では埋められない数にする', () => {
		expect(URL_PREVIEW_WORKERS).toBeGreaterThanOrEqual(3);
		expect(URL_PREVIEW_WORKERS).toBeLessThanOrEqual(4);
		expect(URL_PREVIEW_WORKERS).toBeLessThan(URL_PREVIEW_BUDGET.concurrency);
	});

	test('満杯のときは待ち、空いたら続ける', async () => {
		const f = setup(2);
		const stops = [f.hold('a'), f.hold('b')];
		const waited = f.run('/page', 'c');
		expect(f.waiting()).toBe(1);
		expect(f.running()).toBe(2);
		await stops[0]();
		await expect(waited).resolves.toMatchObject({ title: '/page' });
		await stops[1]();
		expect(f.running()).toBe(0);
	});

	test('待っても空かなければ 429 にし、そのあとの要約は続けられる', async () => {
		const f = setup(2);
		const stops = [f.hold('a'), f.hold('b')];
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const refused = expect(f.run('/page', 'c')).rejects.toMatchObject({ statusCode: 429 });
		await vi.advanceTimersByTimeAsync(5_000);
		await refused;
		expect(f.waiting()).toBe(0);
		vi.useRealTimers();
		await Promise.all(stops.map(stop => stop()));
		await expect(f.run('/again', 'c')).resolves.toMatchObject({ title: '/again' });
	});

	test('1 人が並べても、ほかの人の分は空けておく', async () => {
		const f = setup(4);
		const stops = [f.hold('a'), f.hold('a'), f.hold('a')];
		expect(f.running()).toBe(2);
		await expect(f.run('/page', 'b')).resolves.toMatchObject({ title: '/page' });
		expect(f.waiting()).toBe(1);
		await Promise.all(stops.map(stop => stop()));
	});

	test('最小の数でも、1 人が 2 件を同時に取れ、ほかの人の分も残る', async () => {
		const f = setup(3);
		const stops = [f.hold('a'), f.hold('a')];
		expect(f.running()).toBe(2);
		await expect(f.run('/page', 'b')).resolves.toMatchObject({ title: '/page' });
		await Promise.all(stops.map(stop => stop()));
	});

	test('待っている間に枠を失ったら、待つのをやめる', async () => {
		const f = setup(2);
		const stops = [f.hold('a'), f.hold('b')];
		const controller = new AbortController();
		const waiting = expect(f.run('/page', 'c', controller.signal)).rejects.toThrow('lease lost');
		controller.abort(new Error('lease lost'));
		await waiting;
		expect(f.waiting()).toBe(0);
		await Promise.all(stops.map(stop => stop()));
	});
});
