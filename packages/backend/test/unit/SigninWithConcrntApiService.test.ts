/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import * as OTPAuth from 'otpauth';
import { QueryFailedError } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { WebAuthnService } from '@/core/WebAuthnService.js';
import { verifyTotp } from '@/core/hata-concrnt-signin/second-factor.js';
import { LogManager } from '@/logging/LogManager.js';
import { envOption } from '@/env.js';
import { logManager } from '@/logging/logging-runtime.js';
import { IdentifiableError } from '@/misc/identifiable-error.js';
import type { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';
import { ApiServerService } from '@/server/api/ApiServerService.js';
import { SigninService } from '@/server/api/SigninService.js';
import { SigninWithConcrntApiService } from '@/server/api/SigninWithConcrntApiService.js';
import { HataConcrntCallbackService } from '@/server/HataConcrntCallbackService.js';
import { registerHttpAccessLog } from '@/server/http-access-log.js';
import { createFakeConcrntApp, tamperSignature } from './helpers/concrnt-fake-app.js';
import type { FakeConcrntApp } from './helpers/concrnt-fake-app.js';
import { FakeRows } from './helpers/concrnt-fake-rows.js';
import { FakeRedis } from './helpers/fake-redis.js';

// API の一覧は重く、ここでは使わない。登録の仕方（前置き・フック・解析）は本物の ApiServerService で確かめる
vi.mock('@/server/api/endpoints.js', () => ({ default: [] }));

const IDS = {
	unavailable: 'b15a57c7-50dd-474d-a475-1e964d32878b',
	requestExpired: '844e17d8-d336-4e51-b4c8-261573aec72c',
	proofExpired: 'eb3ea5f0-0356-4771-824d-01361da2e05b',
	suspended: 'e03a5f46-d309-4865-9b69-56282d94e1eb',
	incorrectTotp: 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f',
	incorrectPasskey: '93b86c4b-72f9-40eb-9815-798928603d1e',
	rateLimit: '22d05606-fbcf-421a-a2db-b32610dcfd1b',
	invalidParam: '3d81ceae-475f-4600-b2a8-2bc116157532',
	internal: '5d37dbcb-891e-41ca-a3d6-e690c97775ac',
};
const SEC = 1000;
const FORM = 'application/x-www-form-urlencoded';
const GOOD_CODE = 'good-totp-code';
// WebAuthnService.verifyAuthentication：チャレンジが無い・知らない鍵・検証の失敗
const PASSKEY_FAILURES = ['2d16e51c-007b-4edd-afd2-f7dd02c947f6', '36b96a7d-b547-412d-aeed-2d611cdc8cdc', 'b18c89a7-5b5e-4cec-bb5b-0419f332d430'];
const CREDENTIAL = { id: 'key-1', type: 'public-key', response: { signature: 'passkey-signature-value' } };

type Json = Record<string, any>;
type TestUser = { id: string; username: string; name: string | null; host: string | null; isDeleted: boolean; isSuspended: boolean; token: string };

describe('SigninWithConcrntApiService', () => {
	let server: FastifyInstance;
	let fake: FakeRedis;
	let rows: FakeRows;
	let users: Map<string, TestUser>;
	let profiles: Map<string, { userId: string; twoFactorEnabled: boolean; email: null }>;
	let keys: Map<string, number>;
	let meta: { enableConcrntSignin: boolean };
	let app: FakeConcrntApp;
	let service: HataConcrntSigninService;
	let signinService: SigninService;
	let profileRepo: { findOneByOrFail: (where: { userId: string }) => Promise<unknown> };
	let signins: { success: boolean; userId: string }[];
	let logs: string[];
	let secrets: Set<string>;
	const limiter = { limit: vi.fn() };
	const userAuth = { twoFactorAuthenticate: vi.fn() };
	const webAuthn = { verifyAuthentication: vi.fn(), initiateAuthentication: vi.fn() };
	const notify = { createNotification: vi.fn() };
	const oldSignin = { signin: vi.fn() };
	const oldPasskey = { signin: vi.fn() };

	const previousQuiet = envOption.quiet;
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-17T00:00:00Z'));
		for (const f of [limiter.limit, userAuth.twoFactorAuthenticate, webAuthn.verifyAuthentication, webAuthn.initiateAuthentication, notify.createNotification, oldSignin.signin, oldPasskey.signin]) f.mockReset();
		limiter.limit.mockResolvedValue(null);
		userAuth.twoFactorAuthenticate.mockImplementation(async (_profile: unknown, token: string) => {
			if (token !== GOOD_CODE) throw new Error('authentication failed'); // UserAuthService と同じ
		});
		webAuthn.verifyAuthentication.mockResolvedValue(true);
		webAuthn.initiateAuthentication.mockResolvedValue({ challenge: 'challenge', allowCredentials: [] });
		oldSignin.signin.mockImplementation(async (request, reply) => { reply.code(200); return { old: 'flow', body: request.body }; });
		oldPasskey.signin.mockImplementation(async (request, reply) => { reply.code(200); return { old: 'passkey', body: request.body }; });

		fake = new FakeRedis();
		rows = new FakeRows();
		users = new Map(['alice', 'bob'].map(id => [id, { id, username: id, name: `${id} さん`, host: null, isDeleted: false, isSuspended: false, token: `native-token-of-${id}` }]));
		profiles = new Map(['alice', 'bob'].map(id => [id, { userId: id, twoFactorEnabled: false, email: null }]));
		keys = new Map();
		meta = { enableConcrntSignin: true };
		app = createFakeConcrntApp();
		signins = [];
		logs = [];
		secrets = new Set([...users.values()].map(u => u.token).concat(GOOD_CODE, CREDENTIAL.response.signature));

		// 記録した行は、アプリのログも Access log も全部ここに集める
		const backend = { write: (r: unknown) => { logs.push(JSON.stringify(r)); }, writeAccess: (r: unknown) => { logs.push(JSON.stringify(r)); } };
		logManager.setBackend(backend);
		envOption.quiet = false;
		const accessManager = new LogManager(backend, { isQuiet: () => false, isVerbose: () => false, getNodeEnv: () => 'development' });
		accessManager.configure({ access: { statusClasses: ['2xx', '3xx', '4xx', '5xx'], bodies: { request: true, response: true } } });

		let ids = 0;
		const config = { url: 'https://hata.example', maxFileSize: 1000 } as never;
		const idService = { gen: () => `id${++ids}` } as never;
		const usersRepository = { findOneBy: async ({ id }: { id: string }) => users.has(id) ? { ...users.get(id)! } : null } as never;
		profileRepo = { findOneByOrFail: async ({ userId }) => ({ ...profiles.get(userId)! }) };
		const userProfilesRepository = profileRepo as never;
		const signinsRepository = {
			insert: async (row: typeof signins[number]) => { signins.push(row); },
			insertOne: async (row: typeof signins[number]) => { signins.push(row); return row; },
		} as never;
		const manager = { getRepository: () => rows } as unknown as EntityManager;
		service = new HataConcrntSigninService(
			config, meta as never, fake as never,
			{ transaction: async (fn: (m: EntityManager) => Promise<unknown>) => await fn(manager) } as unknown as DataSource,
			rows as never, usersRepository, idService,
		);
		signinService = new SigninService(
			signinsRepository, userProfilesRepository, { pack: async (r: unknown) => r } as never, {} as never,
			notify as never, idService, { publishMainStream: () => {} } as never,
		);
		vi.spyOn(signinService, 'signin');
		const loggerService = new LoggerService();
		const concrntApi = new SigninWithConcrntApiService(
			config, userProfilesRepository,
			{ countBy: async ({ userId }: { userId: string }) => keys.get(userId) ?? 0 } as never,
			signinsRepository, idService, limiter as never, signinService, userAuth as never, webAuthn as never, service, loggerService,
		);
		const apiServer = new ApiServerService(
			{} as never, config, {} as never, {} as never, {} as never, {} as never, {} as never,
			oldSignin as never, oldPasskey as never, concrntApi,
		);

		server = Fastify({ trustProxy: true, logger: false });
		registerHttpAccessLog(server, accessManager);
		server.register(apiServer.createServer, { prefix: '/api' });
		server.register(new HataConcrntCallbackService(service, loggerService).createServer);
		// SPA の代わり
		server.register((spa, _options, done) => {
			spa.addHook('onRequest', (_request, reply, next) => { reply.header('X-Frame-Options', 'DENY'); next(); });
			spa.get('*', async (_request, reply) => { reply.type('text/html; charset=utf-8'); return '<html>spa</html>'; });
			spa.post('/other-form', async request => ({ body: request.body ?? null }));
			done();
		});
		await server.ready();
	});

	afterEach(async () => {
		envOption.quiet = previousQuiet;
		await settle();
		await server.close();
		vi.restoreAllMocks();
		vi.useRealTimers();
		// どの試しでも、渡した・受け取った秘密の値は、どのログにも出ない
		const all = logs.join('\n');
		for (const secret of secrets) expect(all.includes(secret), 'a secret value is in the log').toBe(false);
	});

	const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };

	function remember(value: unknown): void {
		if (value == null || typeof value !== 'object') return;
		for (const [k, v] of Object.entries(value)) {
			if (typeof v === 'object') remember(v);
			else if (typeof v === 'string' && v.length >= 20 && (/token/i.test(k) || k === 'i')) for (const part of v.split('.')) secrets.add(part);
		}
	}

	async function raw(path: string, payload: unknown, headers: Record<string, string> = {}): Promise<LightMyRequestResponse> {
		const res = await server.inject({ method: 'POST', url: `/api/signin-with-concrnt/${path}`, payload: payload as never, headers });
		// 誤りも含めて、どの応答も残させない
		expect(res.headers['cache-control']).toBe('no-store');
		expect(res.headers['content-type']).toMatch(/^application\/json/);
		return res;
	}

	async function call(path: string, body: Json): Promise<{ code: number; body: Json; id?: string }> {
		remember(body);
		const res = await raw(path, body);
		const json = res.json();
		remember(json);
		if (res.statusCode !== 200) expect(Object.keys(json)).toEqual(['error']);
		return { code: res.statusCode, body: json, id: json.error?.id };
	}

	const callback = async (payload: string, contentType = FORM) => {
		const res = await server.inject({ method: 'POST', url: '/signin/concrnt', payload, headers: { 'content-type': contentType } });
		expect(res.headers['cache-control']).toBe('no-store');
		// 公式アプリは fetch で送る。この許可が無いと、処理が成功してもアプリには「TypeError: Load failed」と出る
		expect(res.headers['access-control-allow-origin']).toBe('*');
		expect(res.headers['access-control-allow-credentials']).toBeUndefined();
		expect(res.body).toBe('');
		return res;
	};
	const form = (params: Record<string, string>) => { remember(params); return new URLSearchParams(params).toString(); };
	const start = async (body: Json = {}) => {
		const res = await call('start', { purpose: 'signin', ...body });
		expect(res.code).toBe(200);
		return res.body;
	};
	const approve = async (started: Json, claims = {}) => {
		expect((await callback(form({ id_token: app.approve(started.postUri, { name: 'ふゆ', ...claims }) }))).statusCode).toBe(204);
	};
	const status = (started: Json) => call('status', { pollToken: started.pollToken });
	const approved = async (body: Json = {}) => {
		const started = await start(body);
		await approve(started);
		return started;
	};
	const exchange = async (started: Json, browserToken?: unknown) => call('exchange', { id_token: app.approve(started.fragmentUri), ...(browserToken !== undefined ? { browserToken } : {}) });
	const link = (userId = 'alice', a = app) => service.link(userId, { ccid: a.ccid, name: null, domain: null });
	const attach = () => service.attachApplication({ getRepository: () => rows } as unknown as EntityManager, 'a1', { ccid: app.ccid, name: null, domain: null });
	const enable2fa = (passkeys = 0) => { profiles.get('alice')!.twoFactorEnabled = true; keys.set('alice', passkeys); };
	const second = (proofToken: string, answer: Json) => call('second-factor', { proofToken, ...answer });
	const recorded = async () => { await settle(); return signins.filter(s => s.success).length; };
	const signedIn = (extra: Json) => ({ status: 'signed-in', signinResponse: { finished: true, id: 'alice', i: 'native-token-of-alice' }, ...extra });

	describe('start', () => {
		test('signin は fragmentUri と browserToken も返し、apply は返さない', async () => {
			expect(Object.keys(await start()).sort()).toEqual(['browserToken', 'displayCode', 'exp', 'fragmentUri', 'pollToken', 'postUri']);
			expect(Object.keys(await start({ purpose: 'apply' })).sort()).toEqual(['displayCode', 'exp', 'pollToken', 'postUri']);
		});

		test('画面はログイン中だと i も付けて送る。知らない項目は無視する', async () => {
			expect((await call('start', { purpose: 'signin', i: 'native-token-of-bob' })).code).toBe(200);
		});

		test.each<[string, unknown]>([
			['目的なし', {}], ['link', { purpose: 'link' }], ['大文字', { purpose: 'Signin' }], ['配列の目的', { purpose: ['signin'] }],
			['知らない mode', { purpose: 'signin', mode: 'replace' }], ['null の mode', { purpose: 'signin', mode: null }], ['数の mode', { purpose: 'apply', mode: 1 }],
			['数の returnTo', { purpose: 'signin', returnTo: 5 }], ['物の returnTo', { purpose: 'signin', returnTo: { a: 1 } }],
		])('%s は 400 で、要求を作らない', async (_, body) => {
			expect(await call('start', body as Json)).toMatchObject({ code: 400, id: IDS.invalidParam });
			expect(fake.dump()).toEqual({});
		});

		test('mode が無ければ switch。add はそのまま返る。returnTo は自分のサイトのパスだけ', async () => {
			await link();
			for (const [body, expected] of [
				[{}, { returnTo: '/', mode: 'switch' }],
				[{ mode: 'switch', returnTo: '/notes/1?a=b#c' }, { returnTo: '/notes/1?a=b#c', mode: 'switch' }],
				[{ mode: 'add', returnTo: '//evil.example' }, { returnTo: '/', mode: 'add' }],
			] as const) {
				expect((await status(await approved(body))).body).toEqual(signedIn(expected));
			}
		});

		test('置いてある returnTo が書き換わっていても、答えるときにもう一度確かめる', async () => {
			await link();
			const started = await approved({ returnTo: '/rewritten-later' });
			for (const [key, value] of Object.entries(fake.dump())) {
				if (value.includes('/rewritten-later')) await fake.set(key, value.replaceAll('/rewritten-later', '//evil.example'), 'EX', 60);
			}
			expect((await status(started)).body).toEqual(signedIn({ returnTo: '/', mode: 'switch' }));
		});
	});

	describe('本文の形', () => {
		const PATHS = ['start', 'status', 'exchange', 'confirm', 'second-factor', 'second-factor-challenge'];

		test.each(PATHS)('%s：物でない本文・違う型は 400', async path => {
			for (const payload of ['null', '[]', '5', '"text"', 'true', '', '{', '{"__proto__":{"a":1}}']) {
				const res = await raw(path, payload, { 'content-type': 'application/json' });
				expect([payload, res.statusCode, res.json().error.id]).toEqual([payload, 400, IDS.invalidParam]);
			}
			const bad: Record<string, Json[]> = {
				start: [{ purpose: 1 }],
				status: [{}, { pollToken: 5 }, { pollToken: null }, { pollToken: ['a'] }, { pollToken: '' }],
				exchange: [{ id_token: 5 }, { id_token: ['a'] }, { error: {}, nonce: 'n' }, { error: 'access_denied', nonce: 5 }, { id_token: 'a', browserToken: 5 }],
				confirm: [{}, { proofToken: 5 }, { proofToken: { a: 1 } }, { proofToken: '' }],
				'second-factor-challenge': [{}, { proofToken: 5 }, { proofToken: null }, { proofToken: '' }],
				'second-factor': [
					{}, { proofToken: 'a' }, { token: '1' }, { proofToken: 5, token: '1' }, { proofToken: 'a', token: 5 }, { proofToken: 'a', credential: 'x' },
					{ proofToken: 'a', credential: null }, { proofToken: 'a', credential: [] }, { proofToken: 'a', credential: {} }, { proofToken: 'a', credential: { id: { a: 1 } } },
					{ proofToken: 'a', token: '1', credential: CREDENTIAL },
				],
			};
			for (const body of bad[path]) expect([body, await call(path, body)]).toMatchObject([body, { code: 400, id: IDS.invalidParam }]);
		});

		test('JSON の文字列だけの本文に秘密の値を入れて送っても、ログに出ない', async () => {
			secrets.add('raw-body-secret-value');
			for (const payload of ['"raw-body-secret-value"', '["raw-body-secret-value"]', '{"pollToken":"raw-body-secret-value",']) {
				expect((await raw('status', payload, { 'content-type': 'application/json' })).statusCode).toBe(400);
			}
		});

		test('大きすぎる本文は 413', async () => {
			expect((await raw('exchange', { id_token: 'x'.repeat(70_000) })).statusCode).toBe(413);
		});

		const refused = ['text/plain', 'text/plain;charset=UTF-8', 'text/plain; application/json', FORM, 'multipart/form-data; boundary=x', 'application/jsonp', 'application/ld+json', 'application/json, text/plain', ''];
		test.each(refused)('Content-Type が「%s」なら 415 で、承認は使われずに残る', async contentType => {
			await link();
			const headers = { 'content-type': contentType };
			const send = async (path: string, body: Json) => {
				remember(body);
				const res = await raw(path, JSON.stringify(body), headers);
				expect([path, res.statusCode]).toEqual([path, 415]);
				expect(typeof res.json().error.id).toBe('string');
			};
			await send('start', { purpose: 'signin' });
			expect(limiter.limit).not.toHaveBeenCalled();

			const a = await approved();
			await send('status', { pollToken: a.pollToken });
			expect((await status(a)).body.status).toBe('signed-in');

			const b = await start();
			const id_token = app.approve(b.fragmentUri);
			await send('exchange', { id_token, browserToken: b.browserToken });
			expect((await call('exchange', { id_token, browserToken: b.browserToken })).body.status).toBe('signed-in');

			const elsewhere = (await exchange(await start())).body;
			await send('confirm', { proofToken: elsewhere.proofToken });
			expect((await call('confirm', { proofToken: elsewhere.proofToken })).body.status).toBe('signed-in');

			enable2fa();
			const { body } = await status(await approved());
			await send('second-factor', { proofToken: body.proofToken, token: GOOD_CODE });
			await send('second-factor-challenge', { proofToken: body.proofToken });
			expect(userAuth.twoFactorAuthenticate).not.toHaveBeenCalled();
			expect((await second(body.proofToken, { token: GOOD_CODE })).code).toBe(200);
		});

		test('Content-Type が無ければ 415。charset と大文字は受ける', async () => {
			const res = await server.inject({ method: 'POST', url: '/api/signin-with-concrnt/start' });
			expect([res.statusCode, res.headers['cache-control']]).toEqual([415, 'no-store']);
			for (const contentType of ['application/json; charset=utf-8', 'Application/JSON', 'application/json ;charset="UTF-8"']) {
				expect((await raw('start', '{"purpose":"signin"}', { 'content-type': contentType })).statusCode).toBe(200);
			}
		});
	});

	describe('status', () => {
		test('承認前と知らない pollToken は pending', async () => {
			expect(await status(await start())).toMatchObject({ code: 200, body: { status: 'pending' } });
			expect((await status(await start({ purpose: 'apply' }))).body).toEqual({ status: 'pending' });
			expect((await call('status', { pollToken: 'unknown' })).body).toEqual({ status: 'pending' });
		});

		test('連携済み：signed-in。表示名と最後に使った日時を更新する。browserHash などは返さない', async () => {
			await link();
			const res = await status(await approved({ returnTo: '/notes' }));
			expect(res).toMatchObject({ code: 200 });
			expect(res.body).toEqual(signedIn({ returnTo: '/notes', mode: 'switch' }));
			expect(await recorded()).toBe(1);
			expect(notify.createNotification).toHaveBeenCalledTimes(1);
			expect(await service.show('alice')).toMatchObject({ name: 'ふゆ', domain: 'concrnt.example', lastUsedAt: new Date() });
		});

		test('拒否：denied', async () => {
			for (const purpose of ['signin', 'apply']) {
				const started = await start({ purpose });
				expect((await callback(form(app.deny(started.postUri)))).statusCode).toBe(204);
				expect((await status(started)).body).toEqual({ status: 'denied' });
			}
		});

		test('凍結：403。ログインしない', async () => {
			await link();
			users.get('alice')!.isSuspended = true;
			enable2fa();
			expect(await status(await approved())).toMatchObject({ code: 403, id: IDS.suspended });
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test.each([0, 1])('二要素認証あり（パスキー %i 個）：i を返さず、鍵があるときだけ authRequest を付ける', async passkeys => {
			await link();
			enable2fa(passkeys);
			const { body } = await status(await approved({ returnTo: '/a', mode: 'add' }));
			expect(body).toEqual({
				status: 'second-factor', proofToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), returnTo: '/a', mode: 'add',
				...(passkeys > 0 ? { authRequest: { challenge: 'challenge', allowCredentials: [] } } : {}),
			});
			expect(webAuthn.initiateAuthentication).toHaveBeenCalledTimes(passkeys);
			expect(signinService.signin).not.toHaveBeenCalled();
			expect((await service.show('alice'))!.lastUsedAt).toBeNull();
		});

		test('未連携：identity の引換券。受け取り直しても同じ券で、期限は延びない', async () => {
			const started = await approved({ returnTo: '/a' });
			const first = (await status(started)).body;
			expect(first).toEqual({
				status: 'unlinked', returnTo: '/a', mode: 'switch', proofToken: expect.any(String),
				proofExpiresAt: Date.now() / 1000 + 3600, ccid: app.ccid, name: 'ふゆ', domain: 'concrnt.example',
			});
			vi.advanceTimersByTime(60 * SEC);
			expect((await status(started)).body).toEqual(first);
			expect(await service.proofs.read('identity', first.proofToken)).toEqual({ ccid: app.ccid, name: 'ふゆ', domain: 'concrnt.example' });
		});

		test('審査中：application-pending。引換券も ID も付けない', async () => {
			await attach();
			expect((await status(await approved())).body).toEqual({ status: 'application-pending', name: 'ふゆ', domain: 'concrnt.example' });
		});

		test('apply：verified。連携済み・凍結中・ほかの申請と連携済みは、どれも taken だけ', async () => {
			const started = await approved({ purpose: 'apply' });
			const first = (await status(started)).body;
			expect(first).toEqual({ status: 'verified', proofToken: expect.any(String), proofExpiresAt: Date.now() / 1000 + 3600, ccid: app.ccid, name: 'ふゆ', domain: 'concrnt.example' });
			expect((await status(started)).body).toEqual(first);
			await link();
			expect((await status(started)).body).toEqual({ status: 'taken' });
			users.get('alice')!.isSuspended = true;
			expect((await status(await approved({ purpose: 'apply' }))).body).toEqual({ status: 'taken' });
			rows.rows.clear();
			await attach();
			expect((await status(await approved({ purpose: 'apply' }))).body).toEqual({ status: 'taken' });
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('設定の連携（link）の要求には答えない。本人の受け取りも消さない', async () => {
			await link();
			const started = await service.start({ purpose: 'link', userId: 'alice' });
			await approve(started);
			expect(await status(started)).toMatchObject({ code: 400, id: IDS.requestExpired });
			expect(signinService.signin).not.toHaveBeenCalled();
			expect(await service.poll(started.pollToken, { purpose: 'link', userId: 'alice' })).toMatchObject({ first: true, status: 'ok' });
		});
	});

	describe('受け取り直し', () => {
		test('3 回続けて・同時に 3 回でも、応答は同じで、ログインの記録は 1 回', async () => {
			await link();
			const a = await approved();
			const results = [await status(a), await status(a), await status(a)];
			expect(new Set(results.map(r => JSON.stringify(r))).size).toBe(1);
			expect(await recorded()).toBe(1);

			const b = await approved();
			for (const r of await Promise.all([0, 1, 2].map(() => status(b)))) expect(r.body).toEqual(results[0].body);
			expect(await recorded()).toBe(2);
			expect(signinService.signin).toHaveBeenCalledTimes(2);
			expect(notify.createNotification).toHaveBeenCalledTimes(2);
		});

		test('最初の応答が未連携・審査中・凍結でも、2 分の間に入れるようになったら、ログインの記録を残す', async () => {
			const suspended = async () => { await link(); users.get('alice')!.isSuspended = true; };
			for (const [before, after] of [
				[async () => {}, link],
				[attach, async () => { rows.rows.clear(); await link(); }],
				[suspended, async () => { users.get('alice')!.isSuspended = false; }],
			] as (() => Promise<unknown>)[][]) {
				rows.rows.clear();
				signins.length = 0;
				await before();
				const started = await approved();
				expect((await status(started)).body.status).not.toBe('signed-in');
				await after();
				expect((await status(started)).body.status).toBe('signed-in');
				expect((await status(started)).body.status).toBe('signed-in');
				expect(await recorded()).toBe(1);
				expect((await service.show('alice'))!.lastUsedAt).not.toBeNull();
			}
		});

		test('最初に渡したあとでログインの券が変わったら、新しい券は渡さない（再発行・ほかの人への移動）', async () => {
			await link();
			const a = await approved();
			expect((await status(a)).body.status).toBe('signed-in');
			users.get('alice')!.token = 'regenerated-token-of-alice';
			expect(await status(a)).toMatchObject({ code: 400, id: IDS.requestExpired });
			expect(await status(a)).toMatchObject({ code: 400, id: IDS.requestExpired });

			// もう一度承認すれば、今の券で入れる
			const b = await approved();
			expect((await status(b)).body.signinResponse.i).toBe('regenerated-token-of-alice');
			rows.rows.clear();
			await link('bob');
			expect(await status(b)).toMatchObject({ code: 400, id: IDS.requestExpired });
			expect(signinService.signin).toHaveBeenCalledTimes(2);
			expect(await recorded()).toBe(2);
			// 置いてあるのはハッシュだけ
			expect(JSON.stringify(fake.dump())).not.toMatch(/token-of-/);
		});

		test('signin が落ちたら 500 で、次の受け取り直しで記録が残る', async () => {
			await link();
			const started = await approved();
			vi.mocked(signinService.signin).mockImplementationOnce(() => { throw new Error('boom'); });
			expect(await status(started)).toMatchObject({ code: 500, id: IDS.internal });
			expect((await status(started)).body.status).toBe('signed-in');
			expect(await recorded()).toBe(1);
			expect(signinService.signin).toHaveBeenCalledTimes(2);
		});

		test('記録を残した印は、受け取り直せる時間より長く残り、券の値を含まない', async () => {
			await link();
			const started = await approved();
			vi.advanceTimersByTime(10 * SEC);
			await status(started);
			const key = Object.keys(fake.dump()).find(k => k.startsWith('hata:concrnt-signin:signin-record:'))!;
			const proofToken = createHash('sha256').update('hata-concrnt-proof:' + started.pollToken).digest('base64url');
			expect(key).toBe('hata:concrnt-signin:signin-record:' + createHash('sha256').update(proofToken).digest('hex'));
			expect(fake.expiresInMs(key)).toBeGreaterThan(120 * SEC);
		});

		test('lastUsedAt の更新に失敗しても、ログインは止めず、ログに残す', async () => {
			await link();
			const started = await approved();
			vi.spyOn(rows, 'update').mockRejectedValue(new QueryFailedError('UPDATE', [app.ccid, 'ふゆ'], Object.assign(new Error('x'), { code: '57014' })));
			expect((await status(started)).body.status).toBe('signed-in');
			expect(await recorded()).toBe(1);
			expect(logs.join('\n')).toContain('57014');
			expect(logs.filter(l => l.includes('57014')).join('\n')).not.toContain(app.ccid);
		});

		test('凍結と二要素認証は、受け取り直しでももう一度見る', async () => {
			await link();
			const started = await approved();
			expect((await status(started)).body.status).toBe('signed-in');
			enable2fa();
			const again = (await status(started)).body;
			expect(again.status).toBe('second-factor');
			expect(again).not.toHaveProperty('signinResponse');
			// 二要素認証を通れば入れる。別のログインなので、記録も残る
			expect((await second(again.proofToken, { token: GOOD_CODE })).code).toBe(200);
			expect(await recorded()).toBe(2);
			users.get('alice')!.isSuspended = true;
			expect(await status(started)).toMatchObject({ code: 403, id: IDS.suspended });
		});

		test.each(['連携先の読み出し', 'プロフィールの読み出し', '券の発行'])('最初の応答の途中で%sが一時的に落ちても、受け取り直して二要素認証に進める', async where => {
			await link();
			enable2fa();
			const started = await approved();
			const down = new Error('temporarily down');
			if (where === '連携先の読み出し') vi.spyOn(service, 'resolve').mockRejectedValueOnce(down);
			else if (where === 'プロフィールの読み出し') vi.spyOn(profileRepo, 'findOneByOrFail').mockRejectedValueOnce(down);
			else vi.spyOn(service.proofs, 'issue').mockRejectedValueOnce(down);
			expect(await status(started)).toMatchObject({ code: 500, id: IDS.internal });
			const { body } = await status(started);
			expect(body.status).toBe('second-factor');
			expect((await second(body.proofToken, { token: GOOD_CODE })).code).toBe(200);
			expect(await recorded()).toBe(1);
		});

		test('最初の応答が未連携でも、2 分の間に二要素認証のある人と連携されたら、二要素認証に進める', async () => {
			const started = await approved();
			expect((await status(started)).body.status).toBe('unlinked');
			await link();
			enable2fa();
			const { body } = await status(started);
			expect(body.status).toBe('second-factor');
			expect((await second(body.proofToken, { token: GOOD_CODE })).code).toBe(200);
			expect(await recorded()).toBe(1);
		});

		test('二要素認証を通ったあとに受け取り直しても、券は使えない。照合もしない', async () => {
			await link();
			enable2fa();
			const started = await approved();
			const { proofToken } = (await status(started)).body;
			// 照合の間と、券が使われるのと並んで届く status
			userAuth.twoFactorAuthenticate.mockImplementationOnce(async () => { await status(started); });
			const [ok] = await Promise.all([second(proofToken, { token: GOOD_CODE }), status(started), status(started), status(started)]);
			expect(ok.code).toBe(200);
			expect(userAuth.twoFactorAuthenticate).toHaveBeenCalledTimes(1);
			const again = (await status(started)).body;
			expect(again).toMatchObject({ status: 'second-factor', proofToken });
			expect(await second(again.proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(userAuth.twoFactorAuthenticate).toHaveBeenCalledTimes(1);
			expect(await recorded()).toBe(1);
		});

		test('二要素認証の失敗の数は、受け取り直しても戻らない', async () => {
			await link();
			enable2fa();
			const started = await approved();
			const { proofToken } = (await status(started)).body;
			for (let i = 0; i < 4; i++) expect(await second(proofToken, { token: 'bad' })).toMatchObject({ code: 403, id: IDS.incorrectTotp });
			expect((await status(started)).body.proofToken).toBe(proofToken);
			expect(await second(proofToken, { token: 'bad' })).toMatchObject({ code: 403, id: IDS.incorrectTotp });
			// 5 回目で券そのものが失効する
			expect(await service.proofs.read('second-factor', proofToken)).toBeNull();
			expect(await second(proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect((await status(started)).body.proofToken).toBe(proofToken);
			expect(await second(proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(signinService.signin).not.toHaveBeenCalled();
			expect(signins.map(s => [s.userId, s.success])).toEqual(Array(5).fill(['alice', false]));
		});
	});

	describe('exchange', () => {
		test('始めたブラウザ：連携済みは signed-in で、記録は 1 回。同じ ID Token の 2 回目は通らない', async () => {
			await link();
			const started = await start({ returnTo: '/a', mode: 'add' });
			const body = { id_token: app.approve(started.fragmentUri), browserToken: started.browserToken };
			expect((await call('exchange', body)).body).toEqual(signedIn({ returnTo: '/a', mode: 'add' }));
			expect(await recorded()).toBe(1);
			expect(await call('exchange', body)).toMatchObject({ code: 400, id: IDS.requestExpired });
		});

		test('始めたブラウザ：凍結・二要素認証・未連携・審査中', async () => {
			const run = async () => { const s = await start({ returnTo: '/a' }); return await exchange(s, s.browserToken); };
			expect((await run()).body).toMatchObject({ status: 'unlinked', ccid: app.ccid, returnTo: '/a', proofExpiresAt: Date.now() / 1000 + 3600 });
			await attach();
			expect((await run()).body).toEqual({ status: 'application-pending', name: null, domain: 'concrnt.example' });
			rows.rows.clear();
			await link();
			enable2fa(1);
			const { body } = await run();
			expect(Object.keys(body).sort()).toEqual(['authRequest', 'mode', 'proofToken', 'returnTo', 'status']);
			expect((await second(body.proofToken, { credential: CREDENTIAL })).body).toEqual({ signinResponse: { finished: true, id: 'alice', i: 'native-token-of-alice' } });
			users.get('alice')!.isSuspended = true;
			expect(await run()).toMatchObject({ code: 403, id: IDS.suspended });
		});

		test('踏まされた #id_token（browserToken なし・違う値）：連携済みは elsewhere。押すまでログインしない', async () => {
			await link();
			for (const browserToken of [undefined, '', 'x'.repeat(43)]) {
				vi.mocked(signinService.signin).mockClear();
				const { code, body } = await exchange(await start({ returnTo: '/attacker', mode: 'add' }), browserToken);
				expect(code).toBe(200);
				expect(body).toEqual({ status: 'elsewhere', proofToken: expect.any(String), user: { name: 'alice さん', username: 'alice' } });
				expect(signinService.signin).not.toHaveBeenCalled();
				// この券は confirm でしか使えない
				expect(await second(body.proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
				expect((await call('confirm', { proofToken: body.proofToken })).body).toEqual(signedIn({ returnTo: '/', mode: 'switch' }));
				expect(signinService.signin).toHaveBeenCalledTimes(1);
				expect(await call('confirm', { proofToken: body.proofToken })).toMatchObject({ code: 400, id: IDS.proofExpired });
			}
		});

		test('始めていないブラウザ：未連携は elsewhere だけ。審査中は案内だけで、本人の情報も券も出さない。凍結は同じエラー', async () => {
			const issue = vi.spyOn(service.proofs, 'issue');
			expect((await exchange(await start())).body).toEqual({ status: 'elsewhere' });
			await attach();
			expect((await exchange(await start())).body).toEqual({ status: 'application-pending', name: null, domain: null });
			rows.rows.clear();
			await link();
			users.get('alice')!.isSuspended = true;
			expect(await exchange(await start())).toMatchObject({ code: 403, id: IDS.suspended });
			expect(issue).not.toHaveBeenCalled();
		});

		test('始めていないブラウザ：二要素認証のある人も elsewhere で、confirm のあとに second-factor', async () => {
			await link();
			enable2fa(1);
			const { body } = await exchange(await start({ returnTo: '/attacker', mode: 'add' }));
			expect(body.status).toBe('elsewhere');
			expect(webAuthn.initiateAuthentication).not.toHaveBeenCalled();
			const confirmed = (await call('confirm', { proofToken: body.proofToken })).body;
			expect(confirmed).toEqual({ status: 'second-factor', proofToken: expect.any(String), authRequest: expect.any(Object), returnTo: '/', mode: 'switch' });
			expect(confirmed.proofToken).not.toBe(body.proofToken);
			expect(signinService.signin).not.toHaveBeenCalled();
			expect((await second(confirmed.proofToken, { token: GOOD_CODE })).code).toBe(200);
			expect(await recorded()).toBe(1);
		});

		test('拒否は、どのブラウザでも denied', async () => {
			for (const same of [true, false]) {
				const started = await start();
				expect((await call('exchange', { ...app.deny(started.fragmentUri), ...(same ? { browserToken: started.browserToken } : {}) })).body).toEqual({ status: 'denied' });
			}
		});

		test('apply・link の要求、書き換えた署名、片方だけでない応答は 400', async () => {
			const apply = await start({ purpose: 'apply' });
			const linkStarted = await service.start({ purpose: 'link', userId: 'alice' });
			const signin = await start();
			for (const body of [
				{ id_token: app.approve(apply.postUri) }, { id_token: app.approve(linkStarted.postUri) },
				{ id_token: tamperSignature(app.approve(signin.fragmentUri)) }, { id_token: 'not.a.jwt' }, {}, { error: 'access_denied' },
				{ id_token: app.approve(signin.fragmentUri), ...app.deny(signin.fragmentUri) },
			]) expect(await call('exchange', body)).toMatchObject({ code: 400, id: IDS.requestExpired });
		});
	});

	describe('confirm', () => {
		const elsewhere = async () => { await link(); return (await exchange(await start())).body.proofToken as string; };

		test('券が無い・ほかの種類の券・期限切れは CONCRNT_PROOF_EXPIRED', async () => {
			const unlinked = (await status(await approved())).body;
			expect(await call('confirm', { proofToken: unlinked.proofToken })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(await service.proofs.read('identity', unlinked.proofToken)).not.toBeNull();
			const proofToken = await elsewhere();
			vi.advanceTimersByTime(301 * SEC);
			expect(await call('confirm', { proofToken })).toMatchObject({ code: 400, id: IDS.proofExpired });
		});

		test('連携が外れた・ほかの人に移った・凍結されたら、ログインしない', async () => {
			const a = await elsewhere();
			rows.rows.clear();
			expect(await call('confirm', { proofToken: a })).toMatchObject({ code: 400, id: IDS.proofExpired });
			const b = await elsewhere();
			rows.rows.clear();
			await link('bob');
			expect(await call('confirm', { proofToken: b })).toMatchObject({ code: 400, id: IDS.proofExpired });
			rows.rows.clear();
			const c = await elsewhere();
			users.get('alice')!.isSuspended = true;
			expect(await call('confirm', { proofToken: c })).toMatchObject({ code: 403, id: IDS.suspended });
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('同時に 2 回押しても、ログインは 1 回。表示名は消さない', async () => {
			const proofToken = await elsewhere();
			await service.recordUse({ ccid: app.ccid, name: 'ふゆ', domain: 'concrnt.example' });
			const results = await Promise.all([0, 1].map(() => call('confirm', { proofToken })));
			expect(results.map(r => r.code).sort()).toEqual([200, 400]);
			expect(await recorded()).toBe(1);
			expect(await service.show('alice')).toMatchObject({ name: 'ふゆ', domain: 'concrnt.example' });
		});
	});

	describe('パスワードのリセットで連携が外れたとき', () => {
		const reset = async () => expect(await service.unlinkInTransaction({ getRepository: () => rows } as unknown as EntityManager, 'alice')).toBe(true);

		test('承認されて受け取りを待っていたログインは、未連携になり、ログインしない', async () => {
			await link();
			const started = await approved();
			await reset();
			expect((await status(started)).body).toMatchObject({ status: 'unlinked', ccid: app.ccid });
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test.each([{ token: GOOD_CODE }, { credential: CREDENTIAL }])('二要素認証を待っていたログインは、正しい答えでも通らない（%j）', async answer => {
			await link();
			enable2fa(1);
			const { proofToken } = (await status(await approved())).body;
			await reset();
			expect(await second(proofToken, answer)).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('確認コードを照合している間に外れても通らない', async () => {
			await link();
			enable2fa();
			const { proofToken } = (await status(await approved())).body;
			userAuth.twoFactorAuthenticate.mockImplementationOnce(reset);
			expect(await second(proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('別のブラウザでの確認を待っていたログインも通らない', async () => {
			await link();
			const { proofToken } = (await exchange(await start())).body;
			await reset();
			expect(await call('confirm', { proofToken })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(signinService.signin).not.toHaveBeenCalled();
		});
	});

	describe('second-factor', () => {
		const waiting = async (passkeys = 1) => {
			if (rows.rows.size === 0) await link();
			enable2fa(passkeys);
			return (await status(await approved())).body.proofToken as string;
		};

		test('確認コード・パスキーで成功。券は一度だけ', async () => {
			for (const answer of [{ token: GOOD_CODE }, { credential: CREDENTIAL }]) {
				const proofToken = await waiting();
				expect(await second(proofToken, answer)).toMatchObject({ code: 200, body: { signinResponse: { finished: true, id: 'alice', i: 'native-token-of-alice' } } });
				expect(await second(proofToken, answer)).toMatchObject({ code: 400, id: IDS.proofExpired });
			}
			expect(webAuthn.verifyAuthentication).toHaveBeenCalledWith('alice', CREDENTIAL);
			expect(await recorded()).toBe(2);
			expect((await service.show('alice'))!.lastUsedAt).not.toBeNull();
		});

		test('パスキーの照合が false・WebAuthnService の「照合できない」のどれでも、失敗として履歴に残す', async () => {
			const proofToken = await waiting();
			webAuthn.verifyAuthentication.mockResolvedValueOnce(false);
			for (const id of PASSKEY_FAILURES) webAuthn.verifyAuthentication.mockRejectedValueOnce(new IdentifiableError(id, 'failed'));
			for (let i = 0; i < 4; i++) expect(await second(proofToken, { credential: CREDENTIAL })).toMatchObject({ code: 403, id: IDS.incorrectPasskey });
			expect(signins.map(s => s.success)).toEqual([false, false, false, false]);
			expect((await second(proofToken, { credential: CREDENTIAL })).code).toBe(200);
		});

		// 照合の失敗として扱う id と文は、本物のサービスのものを写している。上流が変えたら、ここで気付く
		test('本物の UserAuthService・WebAuthnService が、照合の失敗をこの文と id で投げる', async () => {
			const redis = { getdel: async () => null as string | null, set: async () => null };
			const userAuthService = new UserAuthService(redis as never, {} as never, {} as never);
			const profile = { userId: 'alice', twoFactorSecret: 'JBSWY3DPEHPK3PXP', twoFactorBackupSecret: null } as never;
			const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32('JBSWY3DPEHPK3PXP') });
			// 違うコードと、使用済みのコード
			for (const token of ['', 'abcdef', '１２３４５６', totp.generate()]) expect(await verifyTotp(userAuthService, profile, token)).toBe(false);

			let key: object | null = null;
			const webAuthnService = new WebAuthnService({ url: 'https://hata.example', hostname: 'hata.example' } as never, {} as never, redis as never, { findOneBy: async () => key } as never);
			const thrown = async () => await webAuthnService.verifyAuthentication('alice', CREDENTIAL as never).catch(e => e.id);
			const ids = [await thrown()];
			redis.getdel = async () => 'challenge';
			ids.push(await thrown());
			key = { id: 'key-1', publicKey: 'AAAA', counter: 1 };
			vi.spyOn(console, 'error').mockImplementationOnce(() => {});
			ids.push(await thrown());
			expect(ids).toEqual(PASSKEY_FAILURES);
		});

		test('照合の途中の Redis・DB の失敗や知らない例外は、500。ログインさせず、失敗の履歴にも残さず、値の無い記録だけを残す', async () => {
			const proofToken = await waiting();
			const errors = [
				Object.assign(new Error('Connection is closed.'), { command: { args: [GOOD_CODE] } }),
				// 文や種類が似ていても、決まったものでなければ照合の失敗にしない
				new Error(`authentication failed: ${GOOD_CODE}`),
				new IdentifiableError('00000000-0000-0000-0000-000000000000', GOOD_CODE),
				'authentication failed',
			];
			const tokens = [proofToken, await waiting()];
			for (const [n, [answer, mock]] of ([[{ token: GOOD_CODE }, userAuth.twoFactorAuthenticate], [{ credential: CREDENTIAL }, webAuthn.verifyAuthentication]] as const).entries()) {
				for (const error of errors) {
					logs.length = 0;
					mock.mockRejectedValueOnce(error);
					expect(await second(tokens[n], answer)).toMatchObject({ code: 500, id: IDS.internal });
					expect(logs.filter(l => l.includes('Internal error occurred in'))).toHaveLength(1);
				}
			}
			expect(signins).toEqual([]);
			expect(signinService.signin).not.toHaveBeenCalled();
			// 続けて正しく答えればログインできる
			expect((await second(proofToken, { token: GOOD_CODE })).code).toBe(200);
		});

		test('知らない失敗も 5 回の数に入り、6 回目は照合しない', async () => {
			const proofToken = await waiting();
			userAuth.twoFactorAuthenticate.mockRejectedValue(new Error('Connection is closed.'));
			for (let i = 0; i < 5; i++) expect((await second(proofToken, { token: GOOD_CODE })).code).toBe(500);
			userAuth.twoFactorAuthenticate.mockReset().mockResolvedValue(undefined);
			expect(await second(proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(userAuth.twoFactorAuthenticate).not.toHaveBeenCalled();
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('ほかの種類の券は受けず、照合もしない', async () => {
			const unlinked = (await status(await approved())).body;
			expect(await second(unlinked.proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(await second('unknown', { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(userAuth.twoFactorAuthenticate).not.toHaveBeenCalled();
		});

		test('途中で凍結・解除・ほかの人への移動があれば、正しいコードでも成功せず、照合もしない', async () => {
			const a = await waiting();
			users.get('alice')!.isSuspended = true;
			expect(await second(a, { token: GOOD_CODE })).toMatchObject({ code: 403, id: IDS.suspended });
			users.get('alice')!.isSuspended = false;
			await service.unlink('alice');
			expect(await second(a, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			await link('bob');
			expect(await second(a, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(userAuth.twoFactorAuthenticate).not.toHaveBeenCalled();
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('照合している間の凍結・解除・許可の切り替えでも成功しない', async () => {
			for (const [change, expected] of [
				[() => { users.get('alice')!.isSuspended = true; }, { code: 403, id: IDS.suspended }],
				[() => { rows.rows.clear(); }, { code: 400, id: IDS.proofExpired }],
				[() => { meta.enableConcrntSignin = false; }, { code: 403, id: IDS.unavailable }],
			] as const) {
				users.get('alice')!.isSuspended = false;
				const proofToken = await waiting();
				userAuth.twoFactorAuthenticate.mockImplementationOnce(async () => { change(); });
				expect(await second(proofToken, { token: GOOD_CODE })).toMatchObject(expected);
			}
			expect(signinService.signin).not.toHaveBeenCalled();
		});

		test('正しいコードを同時に 2 件：どちらも照合を通っても、成功は 1 件', async () => {
			const proofToken = await waiting();
			// 2 件とも照合に入るまで、どちらの照合も終わらせない
			let entered = 0;
			userAuth.twoFactorAuthenticate.mockImplementation(async () => {
				entered++;
				await vi.waitFor(() => { if (entered < 2) throw new Error('waiting'); }, { interval: 1 });
			});
			const results = await Promise.all([0, 1].map(() => second(proofToken, { token: GOOD_CODE })));
			expect(results.map(r => r.code).sort()).toEqual([200, 400]);
			expect(results.find(r => r.code === 400)!.id).toBe(IDS.proofExpired);
			expect(entered).toBe(2);
			expect(await recorded()).toBe(1);
		});

		test('違うコードを同時に 20 件：照合はちょうど 5 回', async () => {
			const proofToken = await waiting();
			const results = await Promise.all(Array.from({ length: 20 }, (_, i) => second(proofToken, { token: `bad${i}` })));
			expect(userAuth.twoFactorAuthenticate).toHaveBeenCalledTimes(5);
			expect(results.every(r => r.code === 403 || r.code === 400)).toBe(true);
			expect(signins).toHaveLength(5);
			expect(await second(proofToken, { token: GOOD_CODE })).toMatchObject({ code: 400, id: IDS.proofExpired });
		});
	});

	describe('second-factor-challenge', () => {
		const challenge = (proofToken: string) => call('second-factor-challenge', { proofToken });
		const waiting = async (passkeys = 1) => {
			if (rows.rows.size === 0) await link();
			enable2fa(passkeys);
			return (await status(await approved())).body.proofToken as string;
		};

		test('本人のパスキーの新しい問いだけを返す。券も失敗の数も期限も変えず、ログインもさせない', async () => {
			const proofToken = await waiting();
			await second(proofToken, { credential: CREDENTIAL, token: undefined });
			const again = await waiting();
			webAuthn.verifyAuthentication.mockResolvedValue(false);
			for (let i = 0; i < 4; i++) expect(await second(again, { credential: CREDENTIAL })).toMatchObject({ code: 403, id: IDS.incorrectPasskey });
			const before = fake.dump();
			const logins = vi.mocked(signinService.signin).mock.calls.length;
			webAuthn.initiateAuthentication.mockReset().mockResolvedValue({ challenge: 'fresh', allowCredentials: [] });
			for (let i = 0; i < 8; i++) expect(await challenge(again)).toMatchObject({ code: 200, body: { authRequest: { challenge: 'fresh' } } });
			expect(Object.keys((await challenge(again)).body)).toEqual(['authRequest']);
			expect(webAuthn.initiateAuthentication.mock.calls.every(c => c[0] === 'alice')).toBe(true);
			expect(fake.dump()).toEqual(before);
			expect(signinService.signin).toHaveBeenCalledTimes(logins);
			// 残りは 1 回のまま。5 回目で失効し、そのあとは問いも出さない
			expect(await second(again, { credential: CREDENTIAL })).toMatchObject({ code: 403, id: IDS.incorrectPasskey });
			webAuthn.verifyAuthentication.mockResolvedValue(true);
			expect(await second(again, { credential: CREDENTIAL })).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(await challenge(again)).toMatchObject({ code: 400, id: IDS.proofExpired });
		});

		test('使い終えた券・期限切れ・ほかの種類の券・知らない券には、問いを作らない', async () => {
			const used = await waiting();
			expect((await second(used, { token: GOOD_CODE })).code).toBe(200);
			const old = await waiting();
			rows.rows.clear();
			const unlinked = (await status(await approved())).body.proofToken;
			await link();
			vi.advanceTimersByTime(3600 * SEC);
			const elsewhere = (await exchange(await start())).body.proofToken;
			webAuthn.initiateAuthentication.mockClear();
			for (const token of [used, old, unlinked, elsewhere, 'unknown']) expect(await challenge(token)).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(webAuthn.initiateAuthentication).not.toHaveBeenCalled();
		});

		test('待っている間に凍結・解除・ほかの人への移動があれば、問いを作らない', async () => {
			const proofToken = await waiting();
			webAuthn.initiateAuthentication.mockClear();
			users.get('alice')!.isSuspended = true;
			expect(await challenge(proofToken)).toMatchObject({ code: 403, id: IDS.suspended });
			users.get('alice')!.isSuspended = false;
			await service.unlink('alice');
			expect(await challenge(proofToken)).toMatchObject({ code: 400, id: IDS.proofExpired });
			await link('bob');
			expect(await challenge(proofToken)).toMatchObject({ code: 400, id: IDS.proofExpired });
			expect(webAuthn.initiateAuthentication).not.toHaveBeenCalled();
		});

		test('パスキーが無くなっていれば authRequest を付けない', async () => {
			const proofToken = await waiting();
			keys.set('alice', 0);
			expect(await challenge(proofToken)).toMatchObject({ code: 200, body: {} });
			expect((await challenge(proofToken)).body).toEqual({});
		});
	});

	describe('許可の切り替え', () => {
		test('切のとき、どの路も 403 で、何も使わない。入に戻せば続けられる', async () => {
			await link();
			const elsewhere = (await exchange(await start())).body.proofToken;
			const polled = await approved();
			const started = await start();
			enable2fa();
			const proofToken = (await status(await approved())).body.proofToken;
			const id_token = app.approve(started.fragmentUri);
			const calls: [string, Json][] = [
				['start', { purpose: 'signin' }], ['status', { pollToken: polled.pollToken }], ['exchange', { id_token, browserToken: started.browserToken }],
				['confirm', { proofToken: elsewhere }], ['second-factor-challenge', { proofToken }], ['second-factor', { proofToken, token: GOOD_CODE }],
			];
			const before = fake.dump();
			meta.enableConcrntSignin = false;
			for (const [path, body] of calls) expect([path, await call(path, body)]).toMatchObject([path, { code: 403, id: IDS.unavailable }]);
			expect(fake.dump()).toEqual(before);
			expect(userAuth.twoFactorAuthenticate).not.toHaveBeenCalled();
			meta.enableConcrntSignin = true;
			for (const [path, body] of calls) expect([path, (await call(path, body)).code]).toEqual([path, 200]);
		});

		test.each(['status', 'exchange', 'confirm'])('%s：受け付けたあとに切になったら、ログインを成立させない。印も残さない', async path => {
			await link();
			const started = path === 'status' ? await approved() : await start();
			const proofToken = path === 'confirm' ? (await exchange(started)).body.proofToken : null;
			const original = service.resolve.bind(service);
			vi.spyOn(service, 'resolve').mockImplementationOnce(async ccid => {
				const state = await original(ccid);
				meta.enableConcrntSignin = false;
				return state;
			});
			const res = path === 'status' ? await status(started) : path === 'exchange' ? await exchange(started, started.browserToken) : await call('confirm', { proofToken });
			expect(res).toMatchObject({ code: 403, id: IDS.unavailable });
			expect(signinService.signin).not.toHaveBeenCalled();
			expect(Object.keys(fake.dump()).filter(k => k.includes('signin-record'))).toEqual([]);
			if (path === 'status') {
				meta.enableConcrntSignin = true;
				expect((await status(started)).body.status).toBe('signed-in');
				expect(await recorded()).toBe(1);
			}
		});
	});

	test('回数の制限：鍵と上限。超えたら今のログインと同じ 429 で、何も使わない', async () => {
		await link();
		enable2fa();
		const started = await approved();
		const { proofToken } = (await status(started)).body;
		await second(proofToken, { token: 'bad' });
		await call('second-factor-challenge', { proofToken });
		const ipHash = expect.stringMatching(/^ip-/);
		expect(limiter.limit.mock.calls).toEqual([
			[{ key: 'signin-with-concrnt:start', duration: 600_000, max: 30 }, ipHash],
			[{ key: 'signin-with-concrnt:status', duration: 60_000, max: 240 }, ipHash],
			[{ key: 'signin-with-concrnt:second-factor', duration: 3_600_000, max: 10 }, ipHash],
			[{ key: 'signin-with-concrnt:second-factor-challenge', duration: 3_600_000, max: 20 }, ipHash],
		]);
		limiter.limit.mockResolvedValue({ code: 'RATE_LIMIT_EXCEEDED', info: {} });
		const before = fake.dump();
		for (const [path, body] of [['start', { purpose: 'signin' }], ['status', { pollToken: started.pollToken }], ['second-factor', { proofToken, token: GOOD_CODE }], ['second-factor-challenge', { proofToken }]] as const) {
			const res = await call(path, body);
			expect(res).toMatchObject({ code: 429, id: IDS.rateLimit, body: { error: { code: 'TOO_MANY_AUTHENTICATION_FAILURES' } } });
		}
		expect(fake.dump()).toEqual(before);
	});

	test.each(['"raw-body-secret-value"', '["raw-body-secret-value"]'])('回数の制限で断る・制限の確かめが落ちるときも、項目の名前が無い本文 %s をログに残さない', async payload => {
		secrets.add('raw-body-secret-value');
		const send = () => raw('status', payload, { 'content-type': 'application/json' });
		// 形が違っても、回数には数える
		expect((await send()).statusCode).toBe(400);
		expect(limiter.limit).toHaveBeenCalledTimes(1);
		limiter.limit.mockResolvedValueOnce({ code: 'RATE_LIMIT_EXCEEDED', info: {} }).mockRejectedValueOnce(new Error('down'));
		expect((await send()).statusCode).toBe(429);
		expect((await send()).statusCode).toBe(500);
	});

	describe('想定外の失敗', () => {
		const internalErrors = () => logs.filter(l => l.includes('Internal error occurred in'));

		test.each([['/api/signin-with-concrnt/status', 'application/json'], ['/signin/concrnt', FORM]])('%s：本文を送っている途中で相手が切っても、内部の失敗として記録しない', async (path, type) => {
			const aborted = vi.fn();
			server.server.on('request', request => request.on('error', aborted));
			await server.listen({ port: 0, host: '127.0.0.1' });
			const socket = connect((server.server.address() as AddressInfo).port, '127.0.0.1');
			socket.write(`POST ${path} HTTP/1.1\r\nHost: hata.example\r\nContent-Type: ${type}\r\nContent-Length: 100\r\n\r\npart`);
			await new Promise(resolve => setTimeout(resolve, 100));
			socket.destroy();
			await vi.waitFor(() => expect(aborted).toHaveBeenCalled());
			await new Promise(resolve => setTimeout(resolve, 50));
			expect(aborted.mock.calls[0][0].code).toBe('ECONNRESET');
			expect(internalErrors()).toEqual([]);
		});

		test('処理の中で起きた ECONNRESET（Redis など）は、今までどおり記録し、500（受け口は 400）で答える', async () => {
			const reset = () => Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET', statusCode: 400 });
			const started = await start();
			vi.spyOn(service, 'poll').mockRejectedValueOnce(reset());
			expect(await status(started)).toMatchObject({ code: 500, id: IDS.internal });
			expect(internalErrors()).toHaveLength(1);
			vi.spyOn(service, 'receivePost').mockRejectedValueOnce(reset());
			expect((await callback(form({ id_token: app.approve(started.postUri) }))).statusCode).toBe(400);
			expect(internalErrors()).toHaveLength(2);
			for (const line of internalErrors()) expect(line).toContain('ECONNRESET');
		});

		test('second-factor と exchange を例外で落としても、応答は決まった文で、ログに秘密の値も ccid も無い', async () => {
			await link();
			enable2fa();
			const { proofToken } = (await status(await approved())).body;
			const started = await start();
			const id_token = app.approve(started.fragmentUri);
			secrets.add(app.ccid);
			secrets.add('ふゆの名前');
			logs.length = 0;
			const leak = (...values: string[]) => Object.assign(new QueryFailedError('SELECT', [app.ccid, 'ふゆの名前', ...values], Object.assign(new Error(`bad ${values.join()}\n    at ${values.join()}`), { code: '08006', detail: app.ccid })), { cause: new Error(values.join()) });
			vi.spyOn(service.proofs, 'attempt').mockRejectedValue(leak(proofToken));
			vi.spyOn(rows, 'findOneBy').mockRejectedValueOnce(leak(id_token, started.browserToken)).mockRejectedValueOnce(leak(proofToken));

			const results = [await call('exchange', { id_token, browserToken: started.browserToken }), await second(proofToken, { token: GOOD_CODE }), await second(proofToken, { token: GOOD_CODE })];
			for (const r of results) {
				expect(r.code).toBe(500);
				expect(r.body).toEqual({ error: { message: 'Internal error occurred. Please contact us if the error persists.', code: 'INTERNAL_ERROR', id: IDS.internal } });
			}
			const errors = logs.filter(l => l.includes('QueryFailedError'));
			expect(errors).toHaveLength(3);
			for (const line of errors) expect(line).toContain('08006');
			expect(errors[0]).toContain('exchange');
			expect(errors[2]).toContain('second-factor');
		});

		test('ログに残すかの試しが空振りしていないこと：路と状態は残っている', async () => {
			await link();
			await status(await approved());
			const all = logs.join('\n');
			expect(all).toContain('/api/signin-with-concrnt/status');
			expect(all).toContain('/signin/concrnt');
			expect(all).toContain('[REDACTED]');
		});
	});

	describe('POST /signin/concrnt', () => {
		test('正しいフォームは 204、応答済みの要求・知らない要求は 404、どれも本文は空', async () => {
			const started = await start();
			const body = form({ id_token: app.approve(started.postUri) });
			expect((await callback(body, `${FORM};charset=UTF-8`)).statusCode).toBe(204);
			expect((await callback(body)).statusCode).toBe(404);
			expect((await callback(form({ id_token: app.approve(started.postUri, { nonce: 'A'.repeat(22) }) }))).statusCode).toBe(404);
			vi.advanceTimersByTime(301 * SEC);
			expect((await callback(form({ id_token: app.approve((await start()).postUri, { nonce: 'B'.repeat(22) }) }))).statusCode).toBe(404);
		});

		test('id_token なし・署名違い・項目の重なり・片方だけでない応答は 400 で、要求は残る', async () => {
			const started = await start();
			const id_token = app.approve(started.postUri);
			const deny = app.deny(started.postUri);
			for (const body of [
				'', 'foo=bar', 'id_token=', form({ id_token: tamperSignature(id_token) }), form({ id_token: 'x' }),
				form({ id_token }) + '&' + form({ id_token }), form({ ...deny }) + '&nonce=x', form({ id_token, ...deny }), form({ error: 'access_denied' }),
				'id_token[]=' + id_token, '%', '__proto__=1',
			]) expect([body.slice(0, 20), (await callback(body)).statusCode]).toEqual([body.slice(0, 20), 400]);
			// 送る側の誤りなので、想定外の失敗としては記録しない
			expect(logs.filter(l => l.includes('concrnt-signin.callback.failed'))).toEqual([]);
			expect((await callback(form({ id_token }))).statusCode).toBe(204);
		});

		test('17KB は 413、JSON・text/plain・multipart・なしは 415。要求は残る', async () => {
			const started = await start();
			const id_token = app.approve(started.postUri);
			expect((await callback(form({ id_token, pad: 'x'.repeat(17 * 1024) }))).statusCode).toBe(413);
			for (const type of ['application/json', 'text/plain', 'multipart/form-data; boundary=x', '']) {
				expect([type, (await callback(type === 'application/json' ? JSON.stringify({ id_token }) : form({ id_token }), type)).statusCode]).toEqual([type, 415]);
			}
			expect((await callback(form({ id_token }))).statusCode).toBe(204);
		});

		test('許可が切なら 404 で、要求は残る', async () => {
			const started = await start();
			const body = form({ id_token: app.approve(started.postUri) });
			meta.enableConcrntSignin = false;
			expect((await callback(body)).statusCode).toBe(404);
			expect((await callback(body, 'application/json')).statusCode).toBe(404);
			meta.enableConcrntSignin = true;
			expect((await callback(body)).statusCode).toBe(204);
		});

		test('想定外の失敗も 400 で本文は空。ログに ID Token は無い', async () => {
			const id_token = app.approve((await start()).postUri);
			logs.length = 0;
			vi.spyOn(service, 'receivePost').mockRejectedValue(new Error(`bad ${id_token}`));
			expect((await callback(form({ id_token }))).statusCode).toBe(400);
			expect(logs.some(l => l.includes('"error"'))).toBe(true);
		});

		test('GET は今までどおり SPA が返し、フォームの解析も受け口の CORS もほかの路に広がらない', async () => {
			const spa = await server.inject({ method: 'GET', url: '/signin/concrnt?n=abc' });
			expect([spa.statusCode, spa.body, spa.headers['x-frame-options']]).toEqual([200, '<html>spa</html>', 'DENY']);
			expect(spa.headers['cache-control']).toBeUndefined();
			expect(spa.headers['access-control-allow-origin']).toBeUndefined();
			expect((await server.inject({ method: 'POST', url: '/other-form', payload: 'a=b', headers: { 'content-type': FORM } })).statusCode).toBe(415);
			expect((await server.inject({ method: 'POST', url: '/other-form', payload: { a: 'b' } })).json()).toEqual({ body: { a: 'b' } });
		});
	});

	describe('今あるログインの路', () => {
		test.each([['/signin-flow', 'flow'], ['/signin-with-passkey', 'passkey']])('%s の動きは変わらない', async (url, old) => {
			const json = await server.inject({ method: 'POST', url: `/api${url}`, payload: { username: 'a' } });
			expect([json.statusCode, json.json()]).toEqual([200, { old, body: { username: 'a' } }]);
			expect(json.headers['cache-control']).toBe('private, max-age=0, must-revalidate');
			expect(json.headers['access-control-allow-origin']).toBe('*');
			const text = await server.inject({ method: 'POST', url: `/api${url}`, payload: 'x', headers: { 'content-type': 'text/plain' } });
			expect([text.statusCode, text.json()]).toEqual([200, { old, body: 'x' }]);
			expect((await server.inject({ method: 'POST', url: `/api${url}`, payload: 'a=b', headers: { 'content-type': FORM } })).statusCode).toBe(415);
			meta.enableConcrntSignin = false;
			expect((await server.inject({ method: 'POST', url: `/api${url}`, payload: {} })).statusCode).toBe(200);
		});

		test('CORS：応答は自分のサイトにだけ読ませる。事前の問い合わせは今の API と同じ', async () => {
			expect((await raw('start', { purpose: 'signin' })).headers['access-control-allow-origin']).toBe('https://hata.example');
			expect((await raw('start', 'x', { 'content-type': 'text/plain' })).headers['access-control-allow-origin']).toBe('https://hata.example');
			const preflight = await server.inject({ method: 'OPTIONS', url: '/api/signin-with-concrnt/start', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
			expect(preflight.statusCode).toBe(204);
		});
	});

	test('行の持ち主の ID が欠けていても、ほかの人としてログインさせない', async () => {
		rows.rows.set('broken', { id: 'broken', ccid: app.ccid, userId: null, applicationId: null } as unknown as MiHataConcrntSignin);
		expect((await status(await approved())).body.status).toBe('application-pending');
		expect(signinService.signin).not.toHaveBeenCalled();
	});
});
