/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mkdtemp, rm } from 'node:fs/promises';
import * as http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { getIpHash } from '@/misc/get-ip-hash.js';
import { ServerService } from '@/server/ServerService.js';
import type { FastifyInstance } from 'fastify';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const f of cleanup.splice(0).reverse()) await f();
});

/** 本物の ServerService を立ち上げる。/api/ip だけが、見えている request.ip を返す */
async function launch(config: object) {
	const nothing = { createServer: async () => {} };
	const api = { createServer: async (fastify: FastifyInstance) => { fastify.get('/ip', async request => ({ ip: request.ip ?? null })); } };
	const streaming = { attach: () => {}, detach: async () => {} };
	const logger = { getLogger: () => ({ error: (e: unknown) => { throw e; } }) };
	const service = new ServerService({ url: 'http://hata.example', host: 'hata.example', port: 0, ...config } as never, { allowExternalApRedirect: true } as never,
		{} as never, {} as never, {} as never, {} as never, api as never, nothing as never, streaming as never, nothing as never, nothing as never, nothing as never,
		nothing as never, nothing as never, nothing as never, {} as never, logger as never, { createServer: async () => {}, createTokenServer: async () => {} } as never, nothing as never);
	await service.launch();
	cleanup.push(() => service.dispose());
	return service.fastify;
}

async function seenIp(fastify: FastifyInstance, remoteAddress: string, forwardedFor?: string): Promise<string> {
	const res = await fastify.inject({ url: '/api/ip', remoteAddress, headers: forwardedFor == null ? {} : { 'x-forwarded-for': forwardedFor } });
	return res.json().ip;
}

describe('trustProxy の既定', () => {
	test('内部の網の前段が足した IP だけを使い、送り手が書いた値は使わない', async () => {
		const fastify = await launch({});
		for (const proxy of ['127.0.0.1', '::1', '10.0.0.2', '172.18.0.3', '192.168.1.2', '::ffff:172.18.0.3', 'fd00::2']) {
			expect(await seenIp(fastify, proxy, '203.0.113.77, 198.51.100.5')).toBe('198.51.100.5');
			expect(await seenIp(fastify, proxy, '203.0.113.77, 198.51.100.5, 10.0.0.9')).toBe('198.51.100.5');
		}
	});

	test('公開の IP から直接届いたときは、X-Forwarded-For を使わない', async () => {
		const fastify = await launch({});
		expect(await seenIp(fastify, '198.51.100.5', '203.0.113.77')).toBe('198.51.100.5');
	});

	test('設定にあれば、それをそのまま使う', async () => {
		const cdn = await launch({ trustProxy: ['loopback', '192.0.2.0/24'] });
		expect(await seenIp(cdn, '192.0.2.10', '203.0.113.77, 198.51.100.5')).toBe('198.51.100.5');
		const none = await launch({ trustProxy: false });
		expect(await seenIp(none, '127.0.0.1', '198.51.100.5')).toBe('127.0.0.1');
	});

	test('UNIX ソケットで待ち受けても request.ip が決まり、送り手が書いた値は使わない', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'hata-socket-'));
		cleanup.push(() => rm(dir, { recursive: true, force: true }));
		const socketPath = join(dir, 'server.sock');
		await launch({ socket: socketPath });
		const get = (forwardedFor: string) => new Promise<string>((resolve, reject) => {
			http.get({ socketPath, path: '/api/ip', agent: false, headers: { 'x-forwarded-for': forwardedFor } }, res => {
				let body = '';
				res.on('data', chunk => { body += chunk; });
				res.on('end', () => resolve(JSON.parse(body).ip));
			}).on('error', reject);
		});
		expect(await get('198.51.100.5')).toBe('198.51.100.5');
		expect(await get('203.0.113.77, 198.51.100.5')).toBe('198.51.100.5');
		expect(await get('203.0.113.77, 198.51.100.5, 172.18.0.3')).toBe('198.51.100.5');
		expect(await get('203.0.113.77, not-an-ip')).toBe('not-an-ip');
		expect(() => getIpHash('198.51.100.5')).not.toThrow();
	});
});
