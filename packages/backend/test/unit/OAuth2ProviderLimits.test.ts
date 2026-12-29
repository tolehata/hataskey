/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemoryKVCache } from '@/misc/cache.js';
import { OAuth2ProviderService } from '@/server/oauth/OAuth2ProviderService.js';
import type { FastifyInstance } from 'fastify';

const page = vi.hoisted(() => ({ OAuthPage: vi.fn(async (_props: Record<string, any>) => '<html></html>') }));
vi.mock('@/server/web/views/oauth.js', () => page);
vi.mock('@/server/web/HtmlTemplateService.js', () => ({
	HtmlTemplateService: class {
		static async replyHtml(reply: any, html: Promise<string>) { return reply.header('Content-Type', 'text/html').send(await html); }
	},
}));

const CLIENT = 'http://localhost/client';
const REDIRECT = 'http://localhost/redirect';
const VERIFIER = 'v'.repeat(64);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

let server: FastifyInstance;
let service: OAuth2ProviderService;
let user: { id: string; token: string; isSuspended: boolean; isDeleted: boolean };
let client: Record<string, unknown>;
const send = vi.fn();
const limit = vi.fn();
const tokens = { insert: vi.fn(), delete: vi.fn() };
const events = { publishInternalEvent: vi.fn() };

beforeEach(async () => {
	// http の client_id を許し、名前解決をさせない（OAuth2ProviderService の試し用の分岐）
	vi.stubEnv('NODE_ENV', 'test');
	user = { id: 'alice', token: 'nativealice00000', isSuspended: false, isDeleted: false };
	client = { client_id: CLIENT, client_uri: 'http://localhost/', client_name: 'App', logo_uri: '/logo.png', redirect_uris: [REDIRECT] };
	send.mockReset().mockImplementation(async () => ({
		url: CLIENT, headers: new Headers({ 'content-type': 'application/json' }), json: async () => client,
	}));
	limit.mockReset().mockResolvedValue(null);
	tokens.insert.mockReset().mockResolvedValue(undefined);
	tokens.delete.mockReset().mockResolvedValue(undefined);
	events.publishInternalEvent.mockReset();
	page.OAuthPage.mockClear();
	page.OAuthPage.mockImplementation(async () => '<html></html>');
	const users = { findOneBy: async (where: { id?: string; token?: string }) => (where.id === user.id || where.token === user.token) ? { ...user } : null };
	const cache = { localUserByNativeTokenCache: { fetch: async (_key: string, fetcher: () => Promise<unknown>) => await fetcher() } };
	let n = 0;
	service = new OAuth2ProviderService({ url: 'http://hata.example' } as never, tokens as never, users as never, { gen: () => `token-id-${++n}` } as never,
		{ send } as never, cache as never, { getCommonData: async () => ({}) } as never,
		{ getLogger: () => ({ info: () => {}, error: () => {} }) } as never, { limit } as never, events as never);
	server = Fastify();
	server.register(service.createServer, { prefix: '/oauth' });
	server.register(service.createTokenServer, { prefix: '/oauth/token' });
	await server.ready();
});
afterEach(async () => {
	await server.close();
	service.dispose();
	vi.unstubAllEnvs();
});

const authorize = () => server.inject({ url: '/oauth/authorize', query: {
	client_id: CLIENT, redirect_uri: REDIRECT, response_type: 'code', scope: 'read:account', state: 'state', code_challenge: CHALLENGE, code_challenge_method: 'S256',
} });
const props = () => page.OAuthPage.mock.lastCall![0];
const post = (url: string, body: Record<string, string>) => server.inject({ method: 'POST', url, headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: new URLSearchParams(body).toString() });
const decide = () => post('/oauth/decision', { transaction_id: props().transactionId, login_token: user.token });
const exchange = (code: string) => post('/oauth/token', { grant_type: 'authorization_code', client_id: CLIENT, redirect_uri: REDIRECT, code, code_verifier: VERIFIER });

async function getCode(): Promise<string> {
	await authorize();
	return new URL((await decide()).headers.location!).searchParams.get('code')!;
}

describe('OAuth の認可の上限', () => {
	test('普通の認可は、そのまま通る', async () => {
		const page = await authorize();
		expect(page.statusCode, page.body).toBe(200);
		expect(props()).toMatchObject({ clientName: 'App', clientLogo: 'http://localhost/logo.png', scope: ['read:account'] });
		const code = new URL((await decide()).headers.location!).searchParams.get('code')!;
		const res = await exchange(code);
		expect(res.statusCode).toBe(200);
		expect(res.json()).toMatchObject({ token_type: 'Bearer', scope: 'read:account' });
	});

	test('IP ごとの回数を超えたら、アプリのページを取りに行かずに 429 で断る', async () => {
		limit.mockResolvedValue({ code: 'RATE_LIMIT_EXCEEDED', info: { remaining: 0, resetMs: Date.now() + 60_000 } });
		const res = await authorize();
		expect(res.statusCode).toBe(429);
		expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
		expect(limit.mock.calls[0][0]).toMatchObject({ duration: 600_000, max: 30 });
		expect(send).not.toHaveBeenCalled();
		expect(page.OAuthPage).not.toHaveBeenCalled();
	});

	test('長すぎる名前は切り、長すぎるロゴは出さず、redirect_uri の一覧は残さない', async () => {
		const set = vi.spyOn(MemoryKVCache.prototype, 'set');
		client.client_name = 'n'.repeat(100_000);
		client.logo_uri = `/${'l'.repeat(100_000)}`;
		client.redirect_uris = [REDIRECT, ...Array.from({ length: 1000 }, (_, i) => `http://localhost/${i}`)];
		expect((await authorize()).statusCode).toBe(200);
		expect(props().clientName).toBe('n'.repeat(256));
		expect(props().clientLogo).toBeUndefined();
		const stored = set.mock.lastCall![1];
		expect(JSON.stringify(stored).length).toBeLessThan(2000);
	});

	test('決定を待つ件数に上限がある', () => {
		const caches = vi.spyOn(MemoryKVCache.prototype, 'dispose');
		service.dispose();
		const limits = caches.mock.contexts.map(c => (c as unknown as { limit: number }).limit);
		expect(limits).toContain(10000);
	});
});

describe('OAuth と、削除の途中・凍結中のアカウント', () => {
	test.each([['isDeleted', 400], ['isSuspended', 403]] as const)('%s なら許可できない', async (state, status) => {
		await authorize();
		user[state] = true;
		const res = await decide();
		expect(res.statusCode).toBe(status);
		expect(res.headers.location).toBeUndefined();
	});

	test.each(['isDeleted', 'isSuspended'] as const)('許可したあとに %s になったら、トークンを出さない', async state => {
		const code = await getCode();
		user[state] = true;
		const res = await exchange(code);
		expect(res.statusCode).toBe(400);
		expect(res.json().error).toBe('invalid_grant');
		expect(tokens.insert).not.toHaveBeenCalled();
	});

	test('code が 2 度使われたら、出したトークンを消し、つないだままのストリームも切らせる', async () => {
		const code = await getCode();
		expect((await exchange(code)).statusCode).toBe(200);
		expect((await exchange(code)).statusCode).toBe(400);
		expect(tokens.delete).toHaveBeenCalledExactlyOnceWith({ id: 'token-id-1' });
		expect(events.publishInternalEvent).toHaveBeenCalledExactlyOnceWith('accessTokenRevoked', { id: 'token-id-1', userId: 'alice' });
	});
});
