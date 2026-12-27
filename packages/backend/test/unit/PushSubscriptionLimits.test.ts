/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { FindOperator } from 'typeorm';
import { MAX_PUSH_SUBSCRIPTIONS, PushNotificationService } from '@/core/PushNotificationService.js';
import RegisterEndpoint, { meta as registerMeta } from '@/server/api/endpoints/sw/register.js';

type Row = { id: string; userId: string; endpoint: string; auth: string; publickey: string; sendReadMessage: boolean };

const row = (i: number, userId = 'owner'): Row => ({ id: `s${String(i).padStart(3, '0')}`, userId, endpoint: `https://push.example/${i}`, auth: 'AAAAAAAAAAAAAAAAAAAAAA', publickey: 'key', sendReadMessage: true });

function repository(rows: Row[]) {
	return {
		rows: () => rows,
		findOneBy: vi.fn(async (where: Partial<Row>) => rows.find(r => Object.entries(where).every(([k, v]) => r[k as keyof Row] === v)) ?? null),
		insert: vi.fn(async (r: Row) => { rows.push(r); }),
		find: vi.fn(async ({ where, take }: { where: { userId: string }; take: number }) =>
			rows.filter(r => r.userId === where.userId).sort((a, b) => a.id < b.id ? 1 : -1).slice(0, take)),
		findBy: vi.fn(async (where: { userId: string }) => rows.filter(r => r.userId === where.userId)),
		delete: vi.fn(async (where: { userId: string; id: FindOperator<string> }) => {
			rows = rows.filter(r => !(r.userId === where.userId && r.id < where.id.value));
		}),
	};
}

describe('Push の購読の数', () => {
	async function register(rows: Row[], i: number) {
		const repo = repository(rows);
		const push = { isValidEndpoint: () => true, refreshCache: vi.fn() };
		const api = new RegisterEndpoint({ swPublicKey: 'public' } as never, repo as never, { gen: () => row(i).id } as never, push as never);
		const { endpoint, auth, publickey } = row(i);
		const res = await api.exec({ endpoint, auth, publickey }, { id: 'owner' } as never, null, null);
		return { repo, res };
	}

	test('上限を超えたら古い物から消し、ほかの人の分には触らない', async () => {
		const others = [row(0, 'other')];
		const { repo, res } = await register([...others, ...Array.from({ length: MAX_PUSH_SUBSCRIPTIONS + 3 }, (_, i) => row(i))], 900);
		expect(res).toMatchObject({ state: 'subscribed' });
		const mine = repo.rows().filter(r => r.userId === 'owner').map(r => r.id);
		expect(mine).toHaveLength(MAX_PUSH_SUBSCRIPTIONS);
		expect(mine).toContain('s900');
		expect(mine).not.toContain('s000');
		expect(repo.rows().filter(r => r.userId === 'other')).toHaveLength(1);
	});

	test('上限までは消さない', async () => {
		const { repo } = await register([row(1), row(2)], 3);
		expect(repo.rows()).toHaveLength(3);
		expect(repo.delete).not.toHaveBeenCalled();
	});

	test('登録の回数にも上限がある', () => {
		expect(registerMeta).toMatchObject({ limit: { max: expect.any(Number), duration: expect.any(Number) } });
	});
});

describe('Push の送信', () => {
	const servers: http.Server[] = [];
	const services: PushNotificationService[] = [];
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		for (const s of services.splice(0)) s.dispose();
		for (const s of servers.splice(0)) {
			s.closeAllConnections();
			s.close();
		}
	});

	async function setup(rows: Row[], respond: http.RequestListener, url = 'https://example.invalid') {
		const server = http.createServer(respond);
		servers.push(server);
		await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
		const { port } = server.address() as AddressInfo;
		// 証明書を用意しないで済むよう、TLS だけを外して同じ要求を手元のサーバーに向ける
		const requests: http.ClientRequest[] = [];
		const agents: unknown[] = [];
		vi.spyOn(https, 'request').mockImplementation(((url: string, options: http.RequestOptions, callback: (res: http.IncomingMessage) => void) => {
			agents.push(options.agent);
			const req = http.request(`http://127.0.0.1:${port}${new URL(url).pathname}`, { ...options, agent: undefined }, callback);
			requests.push(req);
			return req;
		}) as never);
		const { generateVAPIDKeys } = (await import('web-push')).default;
		const vapid = generateVAPIDKeys();
		const repo = repository(rows.map(r => ({ ...r, publickey: vapid.publicKey })));
		const redis = { get: async () => null, set: async () => 'OK' };
		const agent = { name: 'checked agent' };
		const service = new PushNotificationService({ url } as never,
			{ enableServiceWorker: true, swPublicKey: vapid.publicKey, swPrivateKey: vapid.privateKey } as never,
			redis as never, repo as never, { getAgentForHttps: () => agent } as never);
		services.push(service);
		return { service, repo, requests, agents, agent };
	}

	const notification = { id: 'n', type: 'test' } as never;
	const closed = (req: http.ClientRequest) => new Promise<void>(resolve => { if (req.closed) resolve(); else req.once('close', () => resolve()); });

	test('1 度ずつ、確かめた agent で送る。登録済みの購読が多くても上限の数まで', async () => {
		const received: { method?: string; encoding?: string; auth?: string; size: number }[] = [];
		const f = await setup(Array.from({ length: MAX_PUSH_SUBSCRIPTIONS + 20 }, (_, i) => row(i)), (req, res) => {
			let size = 0;
			req.on('data', (c: Buffer) => { size += c.length; });
			req.on('end', () => {
				received.push({ method: req.method, encoding: req.headers['content-encoding'], auth: req.headers.authorization, size });
				res.writeHead(201).end();
			});
		});
		await f.service.pushNotification('owner', 'notification', notification);
		await vi.waitFor(() => expect(received).toHaveLength(MAX_PUSH_SUBSCRIPTIONS));
		await Promise.all(f.requests.map(closed));
		expect(f.requests).toHaveLength(MAX_PUSH_SUBSCRIPTIONS);
		expect(f.agents.every(a => a === f.agent)).toBe(true);
		expect(received[0]).toMatchObject({ method: 'POST', encoding: 'aes128gcm', auth: expect.stringMatching(/^vapid /) });
		expect(received[0].size).toBeGreaterThan(0);
	});

	test('サーバーの URL が http なら、例外にせず、購読も読まずに終える', async () => {
		const f = await setup([row(1)], (_req, res) => { res.writeHead(201).end(); }, 'http://localhost:3000');
		await expect(f.service.pushNotification('owner', 'notification', notification)).resolves.toBeUndefined();
		expect(f.repo.find).not.toHaveBeenCalled();
		expect(f.requests).toHaveLength(0);
	});

	test('応答の本文が続くときは、途中で切る', async () => {
		let sent = 0;
		const f = await setup([row(1)], (req, res) => {
			req.resume();
			res.writeHead(200);
			const chunk = Buffer.alloc(32 * 1024);
			const pump = () => {
				if (res.destroyed) return;
				sent += chunk.length;
				res.write(chunk, () => setImmediate(pump));
			};
			pump();
		});
		await f.service.pushNotification('owner', 'notification', notification);
		await vi.waitFor(() => expect(f.requests).toHaveLength(1));
		await closed(f.requests[0]);
		expect(f.requests[0].destroyed).toBe(true);
		expect(sent).toBeLessThan(64 * 1024 * 1024);
	});

	test('応答が無い相手とは、時間が来たら切る', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		let arrived!: () => void;
		const arrival = new Promise<void>(resolve => { arrived = resolve; });
		const f = await setup([row(1)], () => arrived());
		await f.service.pushNotification('owner', 'notification', notification);
		await arrival;
		await vi.advanceTimersByTimeAsync(9 * 1000);
		expect(f.requests[0].destroyed).toBe(false);
		await vi.advanceTimersByTimeAsync(2 * 1000);
		expect(f.requests[0].destroyed).toBe(true);
		await closed(f.requests[0]);
	});
});
