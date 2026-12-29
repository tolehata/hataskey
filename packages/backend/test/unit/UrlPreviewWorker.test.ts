/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { UrlPreviewService } from '@/server/web/UrlPreviewService.js';
import { UrlPreviewWorkerPool } from '@/server/web/UrlPreviewWorkerPool.js';

// Worker は vitest の変換を通らないので、build した物を使う（pnpm test は先に build する）
const workerUrl = new URL('../../built/server/web/url-preview-worker.js', import.meta.url);

const page = '<title>Ordinary preview</title><meta property="og:description" content="text"><link rel="icon" href="/icon"><link type="application/json+oembed" href="/embed">';
const oembed = JSON.stringify({ version: '1.0', type: 'video', html: '<iframe src="https://video.example/embed/1" width="640" height="360"></iframe>' });
const config = { url: 'https://local.test', mediaProxy: 'https://local.test/proxy', userAgent: 'Preview test' };

describe.skipIf(!existsSync(workerUrl))('要約の処理を別のスレッドで動かす', () => {
	let server: Server;
	let origin: string;
	let requested: string[];
	let service: UrlPreviewService;
	let pool: UrlPreviewWorkerPool;

	beforeAll(async () => {
		server = createServer((request, response) => {
			requested.push(request.url!);
			if (request.url === '/stall') return;
			response.setHeader('content-type', 'text/html');
			response.end({
				'/page': page,
				'/embed': oembed,
				'/heavy': '<title>Heavy</title>' + '<b>'.repeat(40_000),
				'/large': '<title>Large</title>' + '<b></b>'.repeat(420_000),
				'/too-large': '<title>Too large</title>' + 'x'.repeat(5 * 1024 * 1024),
			}[request.url!] ?? '');
		});
		await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
		origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterAll(async () => {
		server.closeAllConnections();
		await new Promise(resolve => server.close(resolve));
	});

	beforeEach(() => {
		requested = [];
		service = new UrlPreviewService(
			config as never,
			{ urlPreviewEnabled: true, urlPreviewAllowRedirect: false, urlPreviewTimeout: 10_000 } as never,
			new HttpRequestService(config as never),
			{ isKeyWordIncluded: () => false } as never,
			{ getLogger: () => ({ info: vi.fn(), succ: vi.fn(), warn: vi.fn() }) } as never,
			{ eval: vi.fn().mockResolvedValue(1) } as never,
		);
		pool = new UrlPreviewWorkerPool(config as never, workerUrl);
		(service as any).workerPool = pool;
	});

	afterEach(async () => {
		vi.unstubAllEnvs();
		await service.onApplicationShutdown();
	});

	function handle(path: string) {
		const reply = { code: vi.fn(), header: vi.fn() };
		return { reply, result: service.handle({ query: { url: origin + path }, ip: '203.0.113.1' } as never, reply as never) };
	}

	/** work の間に、このスレッドのイベントループがいちばん長く止まった時間 */
	async function longestStall(work: Promise<unknown>): Promise<number> {
		let last = performance.now();
		let longest = 0;
		const timer = setInterval(() => {
			longest = Math.max(longest, performance.now() - last);
			last = performance.now();
		}, 10);
		await work;
		longest = Math.max(longest, performance.now() - last);
		clearInterval(timer);
		return longest;
	}

	test('ふつうのページは今までどおり要約でき、スレッドを使い回す', async () => {
		await expect(handle('/page').result).resolves.toMatchObject({
			title: 'Ordinary preview', description: 'text', url: `${origin}/page`, player: { url: 'https://video.example/embed/1' },
		});
		expect(requested).toEqual(expect.arrayContaining(['/page', '/embed', '/icon']));
		await expect(handle('/page?again').result).resolves.toBeDefined();
		expect((pool as any).workers.size).toBe(1);
	});

	test('入れ子の深いページでもサーバーは止まらず、次の要約ができる', async () => {
		expect(await longestStall(handle('/heavy').result)).toBeLessThan(1000);
		await expect(handle('/page').result).resolves.toMatchObject({ title: 'Ordinary preview' });
	});

	test('解析が終わらないときは、サーバーを止めずにスレッドを打ち切る', async () => {
		// 仕事を受け取ると、二度と返事をしないスレッド
		const endless = new URL(`data:text/javascript,${encodeURIComponent(`
			import { parentPort } from 'node:worker_threads';
			parentPort.on('message', () => { for (;;); });
			parentPort.postMessage('ready');
		`)}`);
		const stuck = new UrlPreviewWorkerPool(config as never, endless);
		(service as any).workerPool = stuck;
		try {
			const { reply, result } = handle('/heavy');
			const started = performance.now();
			expect(await longestStall(result)).toBeLessThan(1000);
			expect(performance.now() - started).toBeLessThan(20_000);
			expect(reply.code).toHaveBeenCalledWith(422);
			expect((stuck as any).workers.size).toBe(0);
		} finally {
			await stuck.close();
			(service as any).workerPool = pool;
		}
		await expect(handle('/page').result).resolves.toMatchObject({ title: 'Ordinary preview' });
	});

	test('上限に近い大きさのページで失敗しても、サーバーは動き続ける', async () => {
		expect(await longestStall(handle('/large').result)).toBeLessThan(1000);
		await expect(handle('/page').result).resolves.toMatchObject({ title: 'Ordinary preview' });
	});

	test('上限より大きいページは読まない', async () => {
		const { reply, result } = handle('/too-large');
		await result;
		expect(reply.code).toHaveBeenCalledWith(422);
	});

	test('本番ではスレッドの中でもプライベート IP への接続を断つ', async () => {
		vi.stubEnv('NODE_ENV', 'production');
		const { reply, result } = handle('/page');
		await result;
		expect(reply.code).toHaveBeenCalledWith(422);
		expect(requested).toEqual([]);
	});

	test('枠を失ったとき・終了するときは、通信中のスレッドを止める', async () => {
		const job = { url: `${origin}/stall`, lang: 'ja-JP', userAgent: 'test', followRedirects: false, contentLengthRequired: false, timeout: 10_000, maxBytes: 1024 };
		const controller = new AbortController();
		const aborted = expect(pool.run(job, 'actor', controller.signal)).rejects.toThrow('lease lost');
		await vi.waitFor(() => expect(requested).toHaveLength(1), 10_000);
		controller.abort(new Error('lease lost'));
		await aborted;
		expect((pool as any).workers.size).toBe(0);

		const closing = expect(pool.run(job, 'actor', new AbortController().signal)).rejects.toThrow('Preview worker exited');
		await vi.waitFor(() => expect(requested).toHaveLength(2), 10_000);
		await pool.close();
		await closing;
		await expect(pool.run(job, 'actor', new AbortController().signal)).rejects.toMatchObject({ statusCode: 503 });
	});
});
