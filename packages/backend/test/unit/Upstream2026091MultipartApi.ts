/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ApiCallService } from '@/server/api/ApiCallService.js';
import { AuthenticationError } from '@/server/api/AuthenticateService.js';
import { LOCAL_DRIVE_UPLOAD_BUDGET } from '@/misc/resource-budget.js';

const createTemp = vi.hoisted(() => vi.fn());
vi.mock('@/misc/create-temp.js', () => ({ createTemp }));

const temporaryDirectories: string[] = [];
let service: ApiCallService;
let authenticate: ReturnType<typeof vi.fn>;

function reply() {
	return { code: vi.fn().mockReturnThis(), header: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis() };
}

function request(file: Readable & { truncated?: boolean }, fields: Record<string, unknown> = {}) {
	return {
		method: 'POST',
		file: vi.fn().mockResolvedValue({ file, fields, filename: 'upload.txt' }),
		headers: {},
		ip: '127.0.0.1',
	};
}

function endpoint(exec = vi.fn().mockResolvedValue({ ok: true })) {
	return { name: 'drive/files/create', meta: { requireFile: true }, params: { properties: {} }, exec };
}

async function tempPath(destinationIsDirectory = false) {
	const directory = await mkdtemp(join(tmpdir(), 'hataskey-multipart-api-'));
	temporaryDirectories.push(directory);
	const path = join(directory, 'upload');
	if (destinationIsDirectory) {
		const { mkdir } = await import('node:fs/promises');
		await mkdir(path);
	}
	const cleanup = vi.fn(() => rmSync(path, { recursive: true, force: true }));
	createTemp.mockResolvedValueOnce([path, cleanup]);
	return { path, cleanup };
}

beforeEach(() => {
	createTemp.mockReset();
	authenticate = vi.fn().mockResolvedValue([null, null, null]);
	service = new ApiCallService(
		{ rootUserId: 'root', enableIpLogging: false } as never,
		{ maxFileSize: 1024 } as never,
		{} as never,
		{ authenticate } as never,
		{ limit: vi.fn() } as never,
		{ getUserRoles: vi.fn(), getUserPolicies: vi.fn().mockResolvedValue({ maxFileSizeMb: 1, rateLimitFactor: 1 }), isModerator: vi.fn().mockResolvedValue(false) } as never,
		{ logger: { debug: vi.fn(), warn: vi.fn(), write: vi.fn() } } as never,
		{ startSpan: (_name: string, callback: () => unknown) => callback(), captureMessage: vi.fn() } as never,
		{ eval: vi.fn().mockResolvedValue(1) } as never,
	);
});

afterEach(async () => {
	service.dispose();
	await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, { recursive: true, force: true })));
});

describe('multipart API request lifecycle', () => {
	test('maps a client read failure to 400 and never calls the endpoint', async () => {
		const { path, cleanup } = await tempPath();
		const file = new PassThrough();
		file.on('error', () => {});
		file.destroy(new Error('client disconnected'));
		const ep = endpoint();
		const response = reply();

		await service.handleMultipartRequest(ep as never, request(file) as never, response as never);

		expect(response.code).toHaveBeenCalledWith(400);
		expect(response.send).toHaveBeenCalledOnce();
		expect(ep.exec).not.toHaveBeenCalled();
		expect(cleanup).toHaveBeenCalledOnce();
		expect(existsSync(path)).toBe(false);
	});

	test('maps a truncated part to 413 after reading and cleans up', async () => {
		const { path, cleanup } = await tempPath();
		const file = Object.assign(Readable.from(['too large']), { truncated: true });
		const ep = endpoint();
		const response = reply();

		await service.handleMultipartRequest(ep as never, request(file) as never, response as never);

		expect(response.code).toHaveBeenCalledWith(413);
		expect(response.send).toHaveBeenCalledOnce();
		expect(ep.exec).not.toHaveBeenCalled();
		expect(cleanup).toHaveBeenCalledOnce();
		expect(existsSync(path)).toBe(false);
	});

	test('keeps the upload readable until the endpoint completes, then cleans up', async () => {
		const { path, cleanup } = await tempPath();
		let release!: () => void;
		let reached!: () => void;
		const endpointReached = new Promise<void>(resolve => { reached = resolve; });
		const endpointReleased = new Promise<void>(resolve => { release = resolve; });
		const exec = vi.fn(async (_data, _user, _token, _flashToken, upload) => {
			expect(upload).toEqual({ name: 'upload.txt', path });
			expect(await readFile(upload.path, 'utf8')).toBe('complete upload');
			reached();
			await endpointReleased;
			return { ok: true };
		});
		const response = reply();
		const handling = service.handleMultipartRequest(
			endpoint(exec) as never,
			request(Readable.from(['complete upload']), { title: { value: 'a title' }, i: { value: 'token' } }) as never,
			response as never,
		);

		await endpointReached;
		expect(existsSync(path)).toBe(true);
		expect(cleanup).not.toHaveBeenCalled();
		expect(response.send).not.toHaveBeenCalled();
		release();
		await handling;

		expect(authenticate).toHaveBeenCalledWith('token');
		expect(exec.mock.calls[0][0]).toEqual({ title: 'a title' });
		expect(response.send).toHaveBeenCalledWith({ ok: true });
		expect(cleanup).toHaveBeenCalledOnce();
		expect(existsSync(path)).toBe(false);
	});

	test('propagates a destination write failure without calling the endpoint', async () => {
		const { path, cleanup } = await tempPath(true);
		const ep = endpoint();
		const response = reply();

		await expect(service.handleMultipartRequest(ep as never, request(Readable.from(['upload'])) as never, response as never))
			.rejects.toMatchObject({ code: 'EISDIR' });

		expect(ep.exec).not.toHaveBeenCalled();
		expect(response.send).not.toHaveBeenCalled();
		expect(cleanup).toHaveBeenCalledOnce();
		expect(existsSync(path)).toBe(false);
	});
});

describe('multipart admission precedes persistence', () => {
	test('rejects an invalid bearer before parsing or creating a temporary file', async () => {
		authenticate.mockRejectedValueOnce(new AuthenticationError('Invalid token'));
		const input = { ...request(Readable.from(['attacker bytes'])), headers: { authorization: 'Bearer invalid' } };
		const response = reply();
		await service.handleMultipartRequest(endpoint() as never, input as never, response as never);
		expect(response.code).toHaveBeenCalledWith(401);
		expect(input.file).not.toHaveBeenCalled();
		expect(createTemp).not.toHaveBeenCalled();
	});

	test('rejects a missing pre-file body credential without persisting its file', async () => {
		const ep = { ...endpoint(), meta: { requireFile: true, requireCredential: true } };
		const response = reply();
		await service.handleMultipartRequest(ep as never, request(Readable.from(['large anonymous body'])) as never, response as never);
		expect(response.code).toHaveBeenCalledWith(401);
		expect(createTemp).not.toHaveBeenCalled();
	});

	test('rejects an authenticated token missing the upload scope before persistence', async () => {
		authenticate.mockResolvedValueOnce([{ id: 'user', isSuspended: false }, { permission: [] }, null]);
		const ep = { ...endpoint(), meta: { requireFile: true, requireCredential: true, kind: 'write:drive' } };
		const input = { ...request(Readable.from(['bytes'])), headers: { authorization: 'Bearer valid-but-read-only' } };
		const response = reply();
		await service.handleMultipartRequest(ep as never, input as never, response as never);
		expect(response.code).toHaveBeenCalledWith(403);
		expect(input.file).not.toHaveBeenCalled();
		expect(createTemp).not.toHaveBeenCalled();
	});

	test('an admitted pre-file body token still uploads and releases both reservations', async () => {
		await tempPath();
		authenticate.mockResolvedValueOnce([{ id: 'user', isSuspended: false }, null, null]);
		const ep = { ...endpoint(), meta: { requireFile: true, requireCredential: true, kind: 'write:drive' } };
		const response = reply();
		await service.handleMultipartRequest(ep as never, request(Readable.from(['file']), { i: { value: 'valid' } }) as never, response as never);
		expect(authenticate).toHaveBeenCalledWith('valid');
		expect(ep.exec).toHaveBeenCalledOnce();
		expect(response.send).toHaveBeenCalledWith({ ok: true });
		// The file itself is reserved from the local-user pool, never the federation ingest pool.
		const admissions = (service as unknown as { redisClient: { eval: ReturnType<typeof vi.fn> } }).redisClient.eval.mock.calls.filter(call => call[1] === 4);
		expect(admissions.map(call => call[2])).toEqual(['resource-budget:{multipart-ingress}:active', `resource-budget:{${LOCAL_DRIVE_UPLOAD_BUDGET.name}}:active`]);
		expect(admissions[1][4]).toBe(`resource-budget:{${LOCAL_DRIVE_UPLOAD_BUDGET.name}}:actor:${createHash('sha256').update('user').digest('hex')}`);
		expect(admissions[1].slice(8, 13)).toEqual([LOCAL_DRIVE_UPLOAD_BUDGET.concurrency, LOCAL_DRIVE_UPLOAD_BUDGET.actorConcurrency, 1024, LOCAL_DRIVE_UPLOAD_BUDGET.concurrency * 1024, LOCAL_DRIVE_UPLOAD_BUDGET.requestsPerMinute]);
	});
});

describe('未ログインで受け口を埋められないようにする', () => {
	function redisEval() {
		return (service as unknown as { redisClient: { eval: ReturnType<typeof vi.fn> } }).redisClient.eval;
	}

	test('同じ IPv6 /64 の別のアドレスは 1 人として数え、5 件目を断る', async () => {
		const active = new Map<string, number>();
		redisEval().mockImplementation(async (_script: string, keyCount: number, ...args: unknown[]) => {
			const actor = String(args[2]);
			const count = active.get(actor) ?? 0;
			if (keyCount === 3) active.set(actor, count - 1);
			else if (count >= Number(args[7])) return 0;
			else active.set(actor, count + 1);
			return 1;
		});
		const { promise: stalled, resolve: finish } = Promise.withResolvers<undefined>();
		const send = (ip: string) => {
			const response = reply();
			const handling = service.handleMultipartRequest(endpoint() as never, { ...request(Readable.from([])), file: vi.fn(() => stalled), ip } as never, response as never);
			return { response, handling };
		};
		const held = [1, 2, 3, 4].map(host => send(`2001:db8::${host}`));
		const refused = send('2001:db8::5');
		await refused.handling;
		expect(refused.response.code).toHaveBeenCalledWith(429);
		const other = send('2001:db8:0:1::1');
		// 混んできたら 1 人の上限を下げる枠（fairShare）として頼む
		expect(redisEval().mock.calls[0].slice(8, 14)).toEqual([16, 4, 0, 0, 60, 1]);
		finish(undefined);
		await Promise.all([...held, other].map(({ handling }) => handling));
		expect(other.response.code).toHaveBeenCalledExactlyOnceWith(400);
		expect([...active.values()].every(count => count === 0)).toBe(true);
	});

	test('未ログインのアップロードの枠も /64 で数える', async () => {
		const actors: unknown[] = [];
		for (const ip of ['2001:db8::1', '2001:db8::2']) {
			await tempPath();
			await service.handleMultipartRequest(endpoint() as never, { ...request(Readable.from(['file'])), ip } as never, reply() as never);
			actors.push(redisEval().mock.calls.findLast(call => call[1] === 4 && String(call[2]).includes(LOCAL_DRIVE_UPLOAD_BUDGET.name))![4]);
		}
		expect(actors[0]).toBe(actors[1]);
	});

	describe('締め切り', () => {
		let fastify: ReturnType<typeof Fastify>;
		let parsing: Promise<void>;
		let handled: Promise<void>;
		const ep = endpoint();
		const CRLF = '\r\n';
		const part = (name: string, value: string) => `--b${CRLF}Content-Disposition: form-data; name="${name}"${CRLF}${CRLF}${value}`;

		beforeEach(async () => {
			ep.exec.mockClear();
			const started = Promise.withResolvers<void>();
			const finished = Promise.withResolvers<void>();
			parsing = started.promise;
			handled = finished.promise;
			fastify = Fastify();
			await fastify.register(multipart);
			fastify.post('/', async (req: FastifyRequest, res: FastifyReply) => {
				const parse = req.file.bind(req);
				req.file = (...args: Parameters<typeof parse>) => { started.resolve(); return parse(...args); };
				await service.handleMultipartRequest(ep as never, req as never, res as never).finally(() => finished.resolve());
				return res;
			});
			await fastify.listen({ port: 0, host: '127.0.0.1' });
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		});

		afterEach(async () => {
			vi.useRealTimers();
			await fastify.close();
		});

		function open(headers: Record<string, string> = {}) {
			const address = fastify.server.address() as { port: number };
			const client = httpRequest({ host: '127.0.0.1', port: address.port, method: 'POST', path: '/', agent: false, headers: { 'content-type': 'multipart/form-data; boundary=b', ...headers } });
			const result = new Promise<number | 'closed'>(resolve => {
				client.on('response', response => { response.resume(); resolve(response.statusCode!); });
				client.on('error', () => resolve('closed'));
			});
			let settled = false;
			void result.then(() => { settled = true; });
			return { client, result, isSettled: () => settled };
		}

		async function until(condition: () => boolean) {
			while (!condition()) await new Promise(resolve => setImmediate(resolve));
		}

		test('認証が済まないまま止まった要求は 10 秒で切り、枠を返す', async () => {
			const { client, result, isSettled } = open();
			client.write(part('i', 'tok'));
			await parsing;
			await vi.advanceTimersByTimeAsync(9_999);
			await new Promise(resolve => setImmediate(resolve));
			expect(isSettled()).toBe(false);
			await vi.advanceTimersByTimeAsync(1);
			expect(await result).toBe('closed');
			await handled;
			expect(authenticate).not.toHaveBeenCalled();
			expect(redisEval().mock.calls.map(call => call[1])).toEqual([4, 3]);
		});

		test.each([
			['本文の i', {}, part('i', 'token') + CRLF],
			['Bearer', { authorization: 'Bearer token' }, ''],
		])('%s で認証が済んだら、遅い回線でも 120 秒まで待つ', async (_name, headers, credential) => {
			await tempPath();
			authenticate.mockResolvedValue([{ id: 'user', isSuspended: false }, null, null]);
			const { client, result, isSettled } = open(headers);
			client.write(credential + `--b${CRLF}Content-Disposition: form-data; name="file"; filename="a.txt"${CRLF}${CRLF}first`);
			await until(() => redisEval().mock.calls.length === 2 && createTemp.mock.calls.length === 1);
			await vi.advanceTimersByTimeAsync(110_000);
			await new Promise(resolve => setImmediate(resolve));
			expect(isSettled()).toBe(false);
			client.end(`second${CRLF}--b--${CRLF}`);
			expect(await result).toBe(200);
			expect(authenticate).toHaveBeenCalledExactlyOnceWith('token');
			expect(ep.exec).toHaveBeenCalledOnce();
		});
	});
});
