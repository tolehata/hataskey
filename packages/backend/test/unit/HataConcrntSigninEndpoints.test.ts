/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import bcrypt from 'bcryptjs';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import * as OTPAuth from 'otpauth';
import { QueryFailedError } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MetaEntityService } from '@/core/entities/MetaEntityService.js';
import { HataConcrntSigninError, HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import Logger from '@/logger.js';
import { LogManager } from '@/logging/LogManager.js';
import { envOption } from '@/env.js';
import { logManager } from '@/logging/logging-runtime.js';
import { verifyUserPassword } from '@/misc/verify-user-password.js';
import { ApiCallService } from '@/server/api/ApiCallService.js';
import { AuthenticateService } from '@/server/api/AuthenticateService.js';
import AdminMeta from '@/server/api/endpoints/admin/meta.js';
import UpdateMeta from '@/server/api/endpoints/admin/update-meta.js';
import * as linkConfirm from '@/server/api/endpoints/hata/concrnt/signin/link-confirm.js';
import * as linkMove from '@/server/api/endpoints/hata/concrnt/signin/link-move.js';
import * as linkStart from '@/server/api/endpoints/hata/concrnt/signin/link-start.js';
import * as linkStatus from '@/server/api/endpoints/hata/concrnt/signin/link-status.js';
import * as link from '@/server/api/endpoints/hata/concrnt/signin/link.js';
import * as show from '@/server/api/endpoints/hata/concrnt/signin/show.js';
import * as unlink from '@/server/api/endpoints/hata/concrnt/signin/unlink.js';
import { registerHttpAccessLog } from '@/server/http-access-log.js';
import { createFakeConcrntApp } from './helpers/concrnt-fake-app.js';
import type { FakeConcrntApp } from './helpers/concrnt-fake-app.js';
import { FakeRows } from './helpers/concrnt-fake-rows.js';
import { FakeRedis } from './helpers/fake-redis.js';

const ERRORS = {
	unavailable: { status: 403, code: 'CONCRNT_SIGNIN_UNAVAILABLE', id: 'b15a57c7-50dd-474d-a475-1e964d32878b' },
	requestExpired: { status: 400, code: 'CONCRNT_REQUEST_EXPIRED', id: '844e17d8-d336-4e51-b4c8-261573aec72c' },
	proofExpired: { status: 400, code: 'CONCRNT_PROOF_EXPIRED', id: 'eb3ea5f0-0356-4771-824d-01361da2e05b' },
	alreadyHasLink: { status: 400, code: 'CONCRNT_ACCOUNT_ALREADY_HAS_LINK', id: 'da307ac4-854f-4cbc-b9ff-e15eaca83851' },
	moveForbidden: { status: 403, code: 'CONCRNT_MOVE_FORBIDDEN', id: '1b6efe8c-77a5-4360-a45d-50cf667e695e' },
	password: { status: 403, code: 'INCORRECT_PASSWORD', id: '932c904e-9460-45b7-9ce6-7ed33be7eb2c' },
	totp: { status: 403, code: 'INCORRECT_TOTP', id: 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f' },
	invalidParam: { status: 400, code: 'INVALID_PARAM', id: '3d81ceae-475f-4600-b2a8-2bc116157532' },
	accessDenied: { status: 400, code: 'ACCESS_DENIED', id: '56f35758-7dd5-468b-8439-5d6fb8ec9b8e' },
	// 削除の途中のアカウントは、ApiCallService が入口で断る
	accountDeleted: { status: 403, code: 'YOUR_ACCOUNT_DELETED', id: 'e5b3b9f0-2b8f-4b9f-9c1f-8c5c1b2e1b1a' },
	suspended: { status: 403, code: 'YOUR_ACCOUNT_SUSPENDED', id: 'a8c724b3-6e9c-4b46-b1a8-bc3ed6258370' },
	internal: { status: 500, code: 'INTERNAL_ERROR', id: '5d37dbcb-891e-41ca-a3d6-e690c97775ac' },
};
const MODULES = { show, 'link-start': linkStart, 'link-status': linkStatus, link, 'link-confirm': linkConfirm, 'link-move': linkMove, unlink };
const PATHS = Object.keys(MODULES) as (keyof typeof MODULES)[];

const PASSWORD = 'correct-horse-battery';
const WRONG = 'wrong-horse-battery';
const BACKUP = 'backup-code-value-1';
const NAME = 'ひみつの表示名';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
// 試しのたびに作ると遅いので、軽い設定で 1 回だけ作る
const ARGON2 = await argon2.hash(PASSWORD, { memoryCost: 1024, timeCost: 2, parallelism: 1 });
const BCRYPT = await bcrypt.hash(PASSWORD, 4);

type Json = Record<string, any>;
type TestUser = { id: string; host: string | null; isSuspended: boolean; isDeleted: boolean; token: string };
type TestProfile = { userId: string; password: string | null; twoFactorEnabled: boolean; twoFactorSecret: string | null; twoFactorBackupSecret: string[] | null };

describe('verifyUserPassword', () => {
	const verify = (password: string | null, input: string) => verifyUserPassword({ password }, input);

	test('argon2：合えば ok、違えば ok でない。置き換えは求めない', async () => {
		expect(await verify(ARGON2, PASSWORD)).toEqual({ ok: true, rehash: null });
		expect(await verify(ARGON2, WRONG)).toEqual({ ok: false, rehash: null });
	});

	test('bcrypt：合えば argon2 の新しいハッシュも返す。違えば返さない', async () => {
		const { ok, rehash } = await verify(BCRYPT, PASSWORD);
		expect(ok).toBe(true);
		expect(rehash).toMatch(/^\$argon2/);
		expect(await argon2.verify(rehash!, PASSWORD)).toBe(true);
		expect(await verify(BCRYPT, WRONG)).toEqual({ ok: false, rehash: null });
	});

	test.each([null, undefined as never, '', 'plain', '$2', '$2b$04$short', `${BCRYPT.slice(0, -5)}*****`, '$argon2id$v=19$broken', '$5$x$y'])('読めないハッシュ（%j）では、例外にせず ok でない', async stored => {
		for (const input of [PASSWORD, '', String(stored)]) expect(await verify(stored, input)).toEqual({ ok: false, rehash: null });
	});
});

describe('hata/concrnt/signin endpoints', () => {
	let server: FastifyInstance;
	let apiCall: ApiCallService;
	let redis: FakeRedis;
	let rows: FakeRows;
	let users: Map<string, TestUser>;
	let profiles: Map<string, TestProfile>;
	let meta: { enableConcrntSignin: boolean; rootUserId: string; enableIpLogging: boolean };
	let manager: EntityManager;
	let app: FakeConcrntApp;
	let service: HataConcrntSigninService;
	let profileRepo: { findOneByOrFail: (where: Json) => Promise<TestProfile>; update: (where: Json, values: Json) => Promise<void> };
	let logs: string[];
	let telemetry: string[];
	let secrets: Set<string>;
	const limiter = { limit: vi.fn() };
	const notifier = { notifyMoved: vi.fn() };

	const previousQuiet = envOption.quiet;
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-17T00:00:00Z'));
		limiter.limit.mockReset().mockResolvedValue(null);
		notifier.notifyMoved.mockReset().mockResolvedValue(undefined);
		redis = new FakeRedis();
		rows = new FakeRows();
		users = new Map(['alice', 'bob'].map(id => [id, { id, host: null, isSuspended: false, isDeleted: false, token: `native${id}`.padEnd(16, '0') }]));
		profiles = new Map(['alice', 'bob'].map(id => [id, { userId: id, password: ARGON2, twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupSecret: null }]));
		meta = { enableConcrntSignin: true, rootUserId: 'root', enableIpLogging: false };
		app = createFakeConcrntApp();
		logs = [];
		telemetry = [];
		secrets = new Set([PASSWORD, WRONG, BACKUP, NAME, SECRET, ARGON2, BCRYPT, ...[...users.values()].map(u => u.token)]);

		const backend = { write: (r: unknown) => { logs.push(JSON.stringify(r)); }, writeAccess: (r: unknown) => { logs.push(JSON.stringify(r)); } };
		logManager.setBackend(backend);
		envOption.quiet = false;
		const accessManager = new LogManager(backend, { isQuiet: () => false, isVerbose: () => false, getNodeEnv: () => 'development' });
		accessManager.configure({ access: { statusClasses: ['2xx', '3xx', '4xx', '5xx'], bodies: { request: true, response: false } } });

		const usersRepository = {
			findOneBy: async (where: Partial<TestUser>) => {
				const found = [...users.values()].find(u => Object.entries(where).every(([k, v]) => u[k as keyof TestUser] === v));
				return found == null ? null : { ...found };
			},
			findOne: async ({ where }: { where: { id: string } }) => users.has(where.id) ? { ...users.get(where.id)! } : null,
		} as never;
		profileRepo = {
			findOneByOrFail: async ({ userId }) => ({ ...profiles.get(userId)! }),
			// 本番の設定と同じく、null・undefined の条件は無視される
			update: async (where, values) => {
				for (const p of profiles.values()) {
					if (Object.entries(where).every(([k, v]) => v == null || p[k as keyof TestProfile] === v)) Object.assign(p, values);
				}
			},
		};
		manager = { getRepository: (entity: { name: string }) => entity.name === 'MiUser' ? usersRepository : rows } as unknown as EntityManager;
		let ids = 0;
		service = new HataConcrntSigninService(
			{ url: 'https://hata.example' } as never, meta as never, redis as never,
			{ transaction: async (fn: (m: EntityManager) => Promise<unknown>) => await fn(manager) } as unknown as DataSource,
			rows as never, usersRepository, { gen: () => `id${++ids}` } as never,
		);
		const userAuth = new UserAuthService(redis as never, usersRepository, profileRepo as never);

		const cache = { fetch: async (_key: string, fetcher: () => Promise<unknown>) => await fetcher() };
		apiCall = new ApiCallService(
			meta as never, {} as never, {} as never,
			new AuthenticateService(
				usersRepository,
				{ findOne: async ({ where }: { where: [unknown, { token: string }] }) => where[1].token === 'miauth-app-access-token' ? { id: 't1', userId: 'alice', permission: ['read:account', 'write:account'] } : null, update: async () => {} } as never,
				{} as never,
				{ localUserByNativeTokenCache: cache, localUserByIdCache: cache, flashAccessTokensCache: { get: async () => undefined } } as never,
			),
			limiter as never,
			{ getUserRoles: async () => [], getUserPolicies: async () => ({ rateLimitFactor: 1 }) } as never,
			{ logger: new Logger('api') } as never,
			{ startSpan: (_name: string, fn: () => unknown) => fn(), captureMessage: (...args: unknown[]) => { telemetry.push(JSON.stringify(args)); } } as never,
		);

		const instances: Record<keyof typeof MODULES, { exec: unknown }> = {
			show: new show.default(service),
			'link-start': new linkStart.default(profileRepo as never, userAuth, service),
			'link-status': new linkStatus.default(service),
			link: new link.default(profileRepo as never, userAuth, service),
			'link-confirm': new linkConfirm.default(service),
			'link-move': new linkMove.default(service, notifier as never),
			unlink: new unlink.default(profileRepo as never, userAuth, service),
		};
		server = Fastify({ logger: false });
		registerHttpAccessLog(server, accessManager);
		for (const path of PATHS) {
			const endpoint = { name: `hata/concrnt/signin/${path}`, meta: MODULES[path].meta, params: MODULES[path].paramDef, exec: instances[path].exec };
			server.post(`/api/${endpoint.name}`, async (request, reply) => { await apiCall.handleRequest(endpoint as never, request as never, reply); return reply; });
		}
		await server.ready();
	});

	afterEach(async () => {
		envOption.quiet = previousQuiet;
		await server.close();
		apiCall.dispose();
		vi.restoreAllMocks();
		vi.useRealTimers();
		// どの試しでも、渡した・受け取った秘密の値と、連携の相手の ID・名前は、ログにも telemetry にも出ない
		secrets.add(app.ccid);
		const all = [...logs, ...telemetry].join('\n');
		for (const secret of secrets) expect(all.includes(secret), 'a secret value is in the log').toBe(false);
	});

	async function call(path: keyof typeof MODULES, body: Json = {}, i = 'alice') {
		for (const [k, v] of Object.entries(body)) if (/token/i.test(k) && typeof v === 'string' && v.length >= 20) secrets.add(v);
		const res = await server.inject({ method: 'POST', url: `/api/hata/concrnt/signin/${path}`, payload: { i: users.get(i)?.token ?? i, ...body } });
		const json = res.body === '' ? null : res.json();
		for (const key of ['pollToken', 'proofToken']) if (typeof json?.[key] === 'string') secrets.add(json[key]);
		return { code: res.statusCode, body: json as Json };
	}

	const fails = (res: { code: number; body: Json }, error: keyof typeof ERRORS) => {
		const { status, code, id } = ERRORS[error];
		expect({ status: res.code, code: res.body?.error?.code, id: res.body?.error?.id }).toEqual({ status, code, id });
	};

	const identity = (a = app) => ({ ccid: a.ccid, name: NAME, domain: 'concrnt.example' });
	const linkRow = (userId: string, a = app) => service.link(userId, identity(a));
	const owners = () => [...rows.rows.values()].map(r => [r.ccid, r.userId, r.applicationId]);
	const begin = async (i = 'alice', body: Json = {}) => {
		const res = await call('link-start', { password: PASSWORD, ...body }, i);
		expect(res.code).toBe(200);
		return res.body;
	};
	const approve = async (started: Json, a = app) => { await service.receivePost({ id_token: a.approve(started.postUri, { name: NAME }) }); };
	const approved = async (i = 'alice', a = app) => { const s = await begin(i); await approve(s, a); return s; };
	const status = (started: Json, i = 'alice') => call('link-status', { pollToken: started.pollToken }, i);
	/** 画面の「連携する」まで進める */
	const confirm = async (started: Json, i = 'alice') => {
		const { body } = await status(started, i);
		expect(body.status).toBe('confirm');
		return await call('link-confirm', { proofToken: body.proofToken }, i);
	};
	const LINKED = { code: 200, body: { status: 'linked' } };
	const identityProof = async (a = app) => (await service.proofs.issue('identity', identity(a))).proofToken;
	const enable2fa = (id = 'alice') => Object.assign(profiles.get(id)!, { twoFactorEnabled: true, twoFactorSecret: SECRET, twoFactorBackupSecret: [BACKUP] });
	const totp = () => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(SECRET), digits: 6, period: 30 }).generate({ timestamp: Date.now() });
	const withoutPassword = () => redis.dump();
	/** link は identity の引換券も要る */
	const credentialed = async () => [
		['link-start', {}], ['link', { proofToken: await identityProof() }], ['unlink', {}],
	] as [keyof typeof MODULES, Json][];

	describe('定義', () => {
		test('7 つとも、ログインが要り、外のアプリのトークンでは呼べない', () => {
			expect(PATHS).toHaveLength(7);
			for (const path of PATHS) expect(MODULES[path].meta, path).toMatchObject({ secure: true, requireCredential: true });
		});

		test('書くものは 1 時間に 30 回、link-status は 1 分に 240 回', () => {
			for (const path of ['link-start', 'link', 'link-confirm', 'link-move', 'unlink'] as const) expect(MODULES[path].meta.limit, path).toEqual({ duration: 3600000, max: 30 });
			expect(linkStatus.meta.limit).toEqual({ duration: 60000, max: 240 });
		});

		test.each(PATHS)('%s：アプリのトークン・ログインなし・凍結中・削除を受け付けたあと', async path => {
			const exec = vi.spyOn(service, 'isEnabled');
			const body = { password: PASSWORD, pollToken: 'p', proofToken: 'p' };
			const params = Object.fromEntries(Object.entries(body).filter(([k]) => k in MODULES[path].paramDef.properties));
			fails(await call(path, params, 'miauth-app-access-token'), 'accessDenied');
			fails(await call(path, { ...params, i: undefined }), 'accessDenied');
			users.get('alice')!.isSuspended = true;
			fails(await call(path, params), 'suspended');
			expect(exec).not.toHaveBeenCalled();
			Object.assign(users.get('alice')!, { isSuspended: false, isDeleted: true });
			// 削除の受け付けから実際に消えるまでの間も、新しい連携は作らせない
			fails(await call(path, params), 'accountDeleted');
			expect(owners()).toEqual([]);
			expect(redis.dump()).toEqual({});
		});

		test('項目の型違い・足りない項目・知らない項目は INVALID_PARAM', async () => {
			for (const [path, body] of [
				['show', { userId: 'bob' }],
				['link-start', {}], ['link-start', { password: 1 }], ['link-start', { password: PASSWORD, token: 1 }], ['link-start', { password: PASSWORD, userId: 'bob' }],
				['link-status', {}], ['link-status', { pollToken: null }], ['link-status', { pollToken: 'p', userId: 'bob' }],
				['link', { password: PASSWORD }], ['link', { proofToken: 'p' }], ['link', { password: PASSWORD, proofToken: {} }],
				['link-confirm', {}], ['link-confirm', { proofToken: null }], ['link-confirm', { proofToken: 'p', ccid: 'con1a' }],
				['link-move', {}], ['link-move', { proofToken: ['p'] }],
				['unlink', {}], ['unlink', { password: null }],
			] as [keyof typeof MODULES, Json][]) fails(await call(path, body), 'invalidParam');
		});
	});

	describe('パスワードと二要素認証', () => {
		test('パスワード違いは INCORRECT_PASSWORD。連携の有無で応答は変わらず、何も作らず、消さない', async () => {
			for (const linked of [false, true]) {
				if (linked) await linkRow('alice');
				const before = owners();
				for (const [path, body] of await credentialed()) {
					const redisBefore = withoutPassword();
					fails(await call(path, { ...body, password: WRONG }), 'password');
					fails(await call(path, { ...body, password: '' }), 'password');
					expect(redis.dump()).toEqual(redisBefore);
				}
				expect(owners()).toEqual(before);
			}
		});

		test('パスワードが無い・ハッシュが読めない人は、内部エラーでなく INCORRECT_PASSWORD', async () => {
			for (const password of [null, 'broken']) {
				profiles.get('alice')!.password = password;
				for (const [path, body] of await credentialed()) fails(await call(path, { ...body, password: PASSWORD }), 'password');
			}
		});

		test('二要素認証あり：コードなし・null・空・違うコードは、どれも INCORRECT_TOTP で、何も作らない', async () => {
			enable2fa();
			await linkRow('bob', createFakeConcrntApp());
			const before = owners();
			for (const [path, body] of await credentialed()) {
				const redisBefore = withoutPassword();
				for (const token of [undefined, null, '', '000000', 'wrong-backup-code']) fails(await call(path, { ...body, password: PASSWORD, token }), 'totp');
				expect(redis.dump()).toEqual(redisBefore);
			}
			expect(owners()).toEqual(before);
		});

		test('パスワードが違えば、正しいコードも使わない', async () => {
			enable2fa();
			fails(await call('link-start', { password: WRONG, token: BACKUP }), 'password');
			fails(await call('link-start', { password: WRONG, token: totp() }), 'password');
			expect(profiles.get('alice')!.twoFactorBackupSecret).toEqual([BACKUP]);
			expect(redis.dump()).toEqual({});
		});

		test('正しい TOTP は 1 回だけ、バックアップコードも 1 回だけ通る', async () => {
			enable2fa();
			const token = totp();
			expect((await call('link-start', { password: PASSWORD, token })).code).toBe(200);
			fails(await call('link-start', { password: PASSWORD, token }), 'totp');
			expect((await call('link-start', { password: PASSWORD, token: BACKUP })).code).toBe(200);
			expect(profiles.get('alice')!.twoFactorBackupSecret).toEqual([]);
			fails(await call('link-start', { password: PASSWORD, token: BACKUP }), 'totp');
		});

		test('確認コードを確かめる途中の Redis・DB の失敗は、コード違いにせず、ログに残して 500。何も作らない', async () => {
			enable2fa();
			const set = redis.set.bind(redis);
			vi.spyOn(redis, 'set').mockImplementation(async (key, ...rest) => {
				if (key.startsWith('2fa:used:')) throw Object.assign(new Error('Connection is closed.'), { command: { args: [key, rest[0]] } });
				return await set(key, ...rest);
			});
			vi.spyOn(profileRepo, 'update').mockRejectedValue(new QueryFailedError('UPDATE', [BACKUP], Object.assign(new Error(BACKUP), { code: '57P01' })));
			const before = owners();
			for (const [path, body] of await credentialed()) {
				for (const token of [totp(), BACKUP]) {
					logs.length = 0;
					fails(await call(path, { ...body, password: PASSWORD, token }), 'internal');
					expect(logs.filter(l => l.includes('api.endpoint.failed')), path).toHaveLength(1);
				}
				// コード違いは、今までどおり
				fails(await call(path, { ...body, password: PASSWORD, token: '000000' }), 'totp');
			}
			expect(owners()).toEqual(before);
			expect(Object.keys(redis.dump()).filter(k => !k.includes(':proof:identity:'))).toEqual([]);
		});

		test('二要素認証が無い人は、token が付いていても無視する', async () => {
			expect((await call('link-start', { password: PASSWORD, token: '123456' })).code).toBe(200);
			expect((await call('link-start', { password: PASSWORD, token: null })).code).toBe(200);
		});

		test('bcrypt の人も通り、argon2 に置き換わる。違うパスワードでは置き換えない', async () => {
			for (const path of ['link-start', 'link', 'unlink'] as const) {
				rows.rows.clear();
				const body = path === 'link' ? { proofToken: await identityProof(createFakeConcrntApp()) } : {};
				profiles.get('alice')!.password = BCRYPT;
				fails(await call(path, { ...body, password: WRONG }), 'password');
				expect(profiles.get('alice')!.password).toBe(BCRYPT);
				expect((await call(path, { ...body, password: PASSWORD })).code, path).toBeLessThan(300);
				const saved = profiles.get('alice')!.password!;
				expect(saved).toMatch(/^\$argon2/);
				expect(await argon2.verify(saved, PASSWORD)).toBe(true);
				expect(profiles.get('bob')!.password).toBe(ARGON2);
			}
		});

		test('確かめている間にパスワードが変えられたら、置き換えで上書きしない', async () => {
			profiles.get('alice')!.password = BCRYPT;
			const find = profileRepo.findOneByOrFail;
			vi.spyOn(profileRepo, 'findOneByOrFail').mockImplementationOnce(async where => {
				const read = await find(where);
				profiles.get('alice')!.password = ARGON2;
				return read;
			});
			expect((await call('link-start', { password: PASSWORD })).code).toBe(200);
			expect(profiles.get('alice')!.password).toBe(ARGON2);
		});
	});

	describe('show', () => {
		test('連携なし／あり。ほかの人の連携は見えない', async () => {
			await linkRow('bob');
			expect(await call('show')).toEqual({ code: 200, body: { linked: false } });
			expect(await call('show', {}, 'bob')).toEqual({ code: 200, body: { linked: true, ccid: app.ccid, name: NAME, domain: 'concrnt.example', linkedAt: '2026-12-17T00:00:00.000Z', lastUsedAt: null } });
			await service.recordUse({ ccid: app.ccid, name: null, domain: null });
			expect((await call('show', {}, 'bob')).body).toMatchObject({ name: null, domain: null, lastUsedAt: '2026-12-17T00:00:00.000Z' });
		});
	});

	describe('link-start', () => {
		test('要求を始める。fragmentUri と browserToken は返さない', async () => {
			const started = await begin();
			expect(Object.keys(started).sort()).toEqual(['displayCode', 'exp', 'pollToken', 'postUri']);
			expect(started.exp).toBe(Date.now() / 1000 + 300);
			expect((await status(started)).body).toEqual({ status: 'pending' });
		});

		test('すでに連携していれば CONCRNT_ACCOUNT_ALREADY_HAS_LINK で、要求を作らない', async () => {
			await linkRow('alice');
			fails(await call('link-start', { password: PASSWORD }), 'alreadyHasLink');
			expect(redis.dump()).toEqual({});
		});
	});

	describe('link-status', () => {
		test('承認されても書かない。承認した ID・名前と引換券を返し、受け取り直しても同じ券と期限', async () => {
			const started = await approved();
			const res = await status(started);
			expect(res).toEqual({ code: 200, body: { status: 'confirm', proofToken: expect.any(String), proofExpiresAt: Date.now() / 1000 + 300, ccid: app.ccid, name: NAME, domain: 'concrnt.example' } });
			vi.setSystemTime(Date.now() + 60_000);
			expect((await status(started)).body).toEqual(res.body);
			expect(owners()).toEqual([]);
			expect(await call('link-confirm', { proofToken: res.body.proofToken })).toEqual(LINKED);
			expect((await status(started)).body).toEqual({ status: 'linked' });
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
		});

		test('QR を見たほかの人が先に承認すると、その人の ID が返り、押さなければ何も書かれない', async () => {
			const attacker = createFakeConcrntApp();
			secrets.add(attacker.ccid);
			const started = await begin();
			await approve(started, attacker);
			await expect(approve(started)).rejects.toMatchObject({ reason: 'requestExpired' });
			expect((await status(started)).body).toMatchObject({ status: 'confirm', ccid: attacker.ccid });
			vi.setSystemTime(Date.now() + 600_000);
			expect(owners()).toEqual([]);
			expect((await call('show')).body).toEqual({ linked: false });
		});

		test('拒否は denied。知らない pollToken は pending', async () => {
			const started = await begin();
			await service.receivePost(app.deny(started.postUri));
			expect((await status(started)).body).toEqual({ status: 'denied' });
			expect((await call('link-status', { pollToken: 'unknown' })).body).toEqual({ status: 'pending' });
			expect(owners()).toEqual([]);
		});

		test('始めた人でなければ CONCRNT_REQUEST_EXPIRED。だれにも連携せず、本人はそのあとでも受け取れる', async () => {
			const started = await approved();
			fails(await status(started, 'bob'), 'requestExpired');
			expect(owners()).toEqual([]);
			expect((await status(started)).body).toMatchObject({ status: 'confirm', ccid: app.ccid });
		});

		test('ログイン・申請のための要求では連携できない', async () => {
			for (const purpose of ['signin', 'apply'] as const) {
				const started = await service.start(purpose === 'signin' ? { purpose, mode: 'switch' } : { purpose });
				await approve(started);
				fails(await status(started), 'requestExpired');
			}
			expect(owners()).toEqual([]);
		});

		test('待つ間に別のアカウントと連携していれば CONCRNT_ACCOUNT_ALREADY_HAS_LINK', async () => {
			const started = await approved();
			const other = createFakeConcrntApp();
			await linkRow('alice', other);
			fails(await status(started), 'alreadyHasLink');
			expect(owners()).toEqual([[other.ccid, 'alice', null]]);
		});

		test('taken：変更できるなら move の引換券と ID・名前・サーバー名も返す。受け取り直しても同じ券と期限', async () => {
			await linkRow('bob');
			const started = await approved();
			const res = await status(started);
			expect(res.body).toEqual({ status: 'taken', movable: true, proofToken: expect.any(String), proofExpiresAt: Date.now() / 1000 + 300, ccid: app.ccid, name: NAME, domain: 'concrnt.example' });
			vi.setSystemTime(Date.now() + 60_000);
			expect((await status(started)).body).toEqual(res.body);
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
		});

		test('審査中の申請が持つ ID：taken で movable: true。link-move で移る', async () => {
			await service.attachApplication(manager, 'application1', identity());
			expect(owners()).toEqual([[app.ccid, null, 'application1']]);
			const res = await status(await approved());
			expect(res.body).toMatchObject({ status: 'taken', movable: true, ccid: app.ccid });
			expect(owners()).toEqual([[app.ccid, null, 'application1']]);
			expect(await call('link-move', { proofToken: res.body.proofToken })).toEqual({ code: 200, body: { status: 'linked' } });
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
		});

		test('taken：以前の持ち主が凍結中なら movable: false だけで、引換券も相手の情報も返さない', async () => {
			await linkRow('bob');
			users.get('bob')!.isSuspended = true;
			const started = await approved();
			expect((await status(started)).body).toEqual({ status: 'taken', movable: false });
			expect(Object.keys(redis.dump()).filter(k => k.includes(':proof:'))).toEqual([]);
		});
	});

	describe('link', () => {
		test('identity の引換券で連携し、券を使い終える', async () => {
			const proofToken = await identityProof();
			expect(await call('link', { password: PASSWORD, proofToken })).toEqual({ code: 200, body: { status: 'linked' } });
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
			expect(await service.proofs.read('identity', proofToken)).toBeNull();
			fails(await call('link', { password: PASSWORD, proofToken }), 'proofExpired');
		});

		test('taken では券が残る', async () => {
			await linkRow('bob');
			const proofToken = await identityProof();
			expect((await call('link', { password: PASSWORD, proofToken })).body).toEqual({ status: 'taken' });
			expect(await service.proofs.read('identity', proofToken)).not.toBeNull();
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
		});

		test('別の連携があれば CONCRNT_ACCOUNT_ALREADY_HAS_LINK で、券が残る', async () => {
			const other = createFakeConcrntApp();
			await linkRow('alice', other);
			const proofToken = await identityProof();
			fails(await call('link', { password: PASSWORD, proofToken }), 'alreadyHasLink');
			expect(await service.proofs.read('identity', proofToken)).not.toBeNull();
			expect(owners()).toEqual([[other.ccid, 'alice', null]]);
		});

		test('identity でない引換券・知らない券・期限切れは CONCRNT_PROOF_EXPIRED', async () => {
			const tokens = [
				(await service.proofs.issue('move', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken,
				(await service.proofs.issue('second-factor', { userId: 'alice', ccid: app.ccid })).proofToken,
				(await service.proofs.issue('elsewhere', { userId: 'alice', ccid: app.ccid })).proofToken,
				'unknown', '',
			];
			for (const proofToken of tokens) fails(await call('link', { password: PASSWORD, proofToken }), 'proofExpired');
			const proofToken = await identityProof();
			vi.setSystemTime(Date.now() + 3600_000);
			fails(await call('link', { password: PASSWORD, proofToken }), 'proofExpired');
			expect(owners()).toEqual([]);
		});

		test('連携を書けたあと券を消せなくても linked と答える', async () => {
			const proofToken = await identityProof();
			vi.spyOn(redis, 'getdel').mockRejectedValue(new Error('Connection is closed.'));
			expect(await call('link', { password: PASSWORD, proofToken })).toEqual({ code: 200, body: { status: 'linked' } });
		});
	});

	describe('link-confirm', () => {
		const ticket = async () => {
			const { body } = await status(await approved());
			expect(body.status).toBe('confirm');
			return body.proofToken as string;
		};

		test('押すと、見せた ID で連携する。券は 1 回だけで、同時に 2 回押しても成立は 1 回', async () => {
			const proofToken = await ticket();
			const results = await Promise.all([0, 1].map(() => call('link-confirm', { proofToken })));
			expect(results.map(r => r.code).sort()).toEqual([200, 400]);
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
			fails(await call('link-confirm', { proofToken }), 'proofExpired');
		});

		test('別の人が使うと CONCRNT_PROOF_EXPIRED で、本人の券は残る', async () => {
			const proofToken = await ticket();
			fails(await call('link-confirm', { proofToken }, 'bob'), 'proofExpired');
			expect(owners()).toEqual([]);
			expect(await call('link-confirm', { proofToken })).toEqual(LINKED);
		});

		test('300 秒で切れる', async () => {
			const proofToken = await ticket();
			vi.setSystemTime(Date.now() + 300_000);
			fails(await call('link-confirm', { proofToken }), 'proofExpired');
			expect(owners()).toEqual([]);
		});

		test('待つ間に連携を解除していたら CONCRNT_PROOF_EXPIRED', async () => {
			const proofToken = await ticket();
			expect((await call('unlink', { password: PASSWORD })).code).toBe(204);
			vi.setSystemTime(Date.now() + 1000);
			fails(await call('link-confirm', { proofToken }), 'proofExpired');
			expect(owners()).toEqual([]);
		});

		test('印を見たあと、書く取引が始まるまでに解除されても、連携しない', async () => {
			const proofToken = await ticket();
			const consume = service.proofs.consume.bind(service.proofs);
			vi.spyOn(service.proofs, 'consume').mockImplementationOnce(async (kind, token) => {
				const found = await consume(kind, token);
				await service.unlink('alice');
				return found;
			});
			fails(await call('link-confirm', { proofToken }), 'proofExpired');
			expect(owners()).toEqual([]);
		});

		test.each(['アカウント', '申請'])('待つ間に別の%sと連携されていたら taken で、勝手に移さない', async owner => {
			const proofToken = await ticket();
			if (owner === 'アカウント') await linkRow('bob');
			else await service.attachApplication(manager, 'application1', identity());
			const before = owners();
			expect(await call('link-confirm', { proofToken })).toEqual({ code: 200, body: { status: 'taken' } });
			expect(owners()).toEqual(before);
			fails(await call('link-move', { proofToken }), 'proofExpired');
			expect(owners()).toEqual(before);
		});

		test('待つ間に自分に別の連携ができていたら CONCRNT_ACCOUNT_ALREADY_HAS_LINK', async () => {
			const proofToken = await ticket();
			const other = createFakeConcrntApp();
			await linkRow('alice', other);
			fails(await call('link-confirm', { proofToken }), 'alreadyHasLink');
			expect(owners()).toEqual([[other.ccid, 'alice', null]]);
		});

		test('待つ間に許可が切にされたら CONCRNT_SIGNIN_UNAVAILABLE。凍結・削除も断る', async () => {
			const proofToken = await ticket();
			meta.enableConcrntSignin = false;
			fails(await call('link-confirm', { proofToken }), 'unavailable');
			meta.enableConcrntSignin = true;
			users.get('alice')!.isSuspended = true;
			fails(await call('link-confirm', { proofToken }), 'suspended');
			Object.assign(users.get('alice')!, { isSuspended: false, isDeleted: true });
			fails(await call('link-confirm', { proofToken }), 'accountDeleted');
			expect(owners()).toEqual([]);
		});

		test('この券は、ほかのどの API でも使えない。ほかの種類の券も、ここでは使えない', async () => {
			const proofToken = await ticket();
			fails(await call('link-move', { proofToken }), 'proofExpired');
			fails(await call('link', { password: PASSWORD, proofToken }), 'proofExpired');
			for (const kind of ['identity', 'second-factor', 'elsewhere', 'move'] as const) expect(await service.proofs.read(kind, proofToken), kind).toBeNull();
			for (const other of [
				await identityProof(),
				(await service.proofs.issue('move', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken,
				(await service.proofs.issue('second-factor', { userId: 'alice', ccid: app.ccid })).proofToken,
				(await service.proofs.issue('elsewhere', { userId: 'alice', ccid: app.ccid })).proofToken,
				'unknown', '',
			]) fails(await call('link-confirm', { proofToken: other }), 'proofExpired');
			expect(owners()).toEqual([]);
			expect(await call('link-confirm', { proofToken })).toEqual(LINKED);
		});

		test('同じ要求の結果が confirm から taken に変わっても、2 つの引換券は別の値になる', async () => {
			const started = await approved();
			const free = (await status(started)).body;
			await linkRow('bob');
			const taken = (await status(started)).body;
			expect(taken).toMatchObject({ status: 'taken', movable: true });
			expect(taken.proofToken).not.toBe(free.proofToken);
			fails(await call('link-move', { proofToken: free.proofToken }), 'proofExpired');
			fails(await call('link-confirm', { proofToken: taken.proofToken }), 'proofExpired');
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
		});
	});

	describe('link-move', () => {
		const taken = async () => {
			await linkRow('bob');
			return (await status(await approved())).body.proofToken as string;
		};

		test('連携先が移る。券は 1 回だけ', async () => {
			const proofToken = await taken();
			expect(await call('link-move', { proofToken })).toEqual({ code: 200, body: { status: 'linked' } });
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
			fails(await call('link-move', { proofToken }), 'proofExpired');
		});

		test('以前の持ち主に、移し終えてから 1 回だけ知らせる', async () => {
			const proofToken = await taken();
			notifier.notifyMoved.mockImplementation(async () => { expect(owners()).toEqual([[app.ccid, 'alice', null]]); });
			expect((await call('link-move', { proofToken })).code).toBe(200);
			fails(await call('link-move', { proofToken }), 'proofExpired');
			expect(notifier.notifyMoved).toHaveBeenCalledExactlyOnceWith('bob');
			expect(await notifier.notifyMoved.mock.results[0].value).toBeUndefined();
		});

		test('知らせが終わらなくても、移したことはすぐに答える', async () => {
			const proofToken = await taken();
			notifier.notifyMoved.mockReturnValue(new Promise(() => {}));
			expect(await call('link-move', { proofToken })).toEqual(LINKED);
		});

		test('以前の持ち主がいない（申請・もう自分のもの・空き）とき、移せなかったとき、連携しただけのときは、知らせない', async () => {
			const move = async () => (await service.proofs.issue('move', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken;
			await service.attachApplication(manager, 'application1', identity());
			expect((await call('link-move', { proofToken: await move() })).code).toBe(200);
			expect((await call('link-move', { proofToken: await move() })).code).toBe(200);
			rows.rows.clear();
			expect((await call('link-move', { proofToken: await move() })).code).toBe(200);
			rows.rows.clear();
			expect(await confirm(await approved())).toEqual(LINKED);
			rows.rows.clear();
			await linkRow('bob');
			users.get('bob')!.isSuspended = true;
			fails(await call('link-move', { proofToken: await move() }), 'moveForbidden');
			expect(notifier.notifyMoved).not.toHaveBeenCalled();
		});

		test('同時に 2 回呼んでも、成立するのは 1 回', async () => {
			const proofToken = await taken();
			const codes = (await Promise.all([call('link-move', { proofToken }), call('link-move', { proofToken })])).map(r => r.code);
			expect(codes.sort()).toEqual([200, 400]);
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
		});

		test('別の人が使うと CONCRNT_PROOF_EXPIRED で、本人の券は残る', async () => {
			const proofToken = await taken();
			users.set('carol', { ...users.get('alice')!, id: 'carol', token: 'nativecarol00000' });
			secrets.add('nativecarol00000');
			fails(await call('link-move', { proofToken }, 'carol'), 'proofExpired');
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
			expect((await call('link-move', { proofToken })).code).toBe(200);
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
		});

		test('identity などほかの種類の券では移せない', async () => {
			await linkRow('bob');
			fails(await call('link-move', { proofToken: await identityProof() }), 'proofExpired');
			fails(await call('link-move', { proofToken: (await service.proofs.issue('elsewhere', { userId: 'alice', ccid: app.ccid })).proofToken }), 'proofExpired');
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
		});

		test('券を受け取ったあとで以前の持ち主が凍結されたら CONCRNT_MOVE_FORBIDDEN', async () => {
			const proofToken = await taken();
			users.get('bob')!.isSuspended = true;
			fails(await call('link-move', { proofToken }), 'moveForbidden');
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
		});

		test('券を受け取ったあとで別のアカウントと連携していたら CONCRNT_ACCOUNT_ALREADY_HAS_LINK', async () => {
			const proofToken = await taken();
			const other = createFakeConcrntApp();
			await linkRow('alice', other);
			fails(await call('link-move', { proofToken }), 'alreadyHasLink');
			expect(owners()).toEqual([[app.ccid, 'bob', null], [other.ccid, 'alice', null]]);
		});
	});

	describe('unlink', () => {
		test('自分の行だけが消える。連携が無くても同じ応答', async () => {
			const other = createFakeConcrntApp();
			await linkRow('alice');
			await linkRow('bob', other);
			for (let i = 0; i < 2; i++) {
				expect(await call('unlink', { password: PASSWORD })).toEqual({ code: 204, body: null });
				expect(owners()).toEqual([[other.ccid, 'bob', null]]);
			}
		});
	});

	describe('解除より前に始めた確認', () => {
		const unlinkAs = async (i = 'alice') => expect((await call('unlink', { password: PASSWORD }, i)).code).toBe(204);

		test('解除したあとに受け取り直しても連携されない。同じミリ秒でも断る', async () => {
			const started = await approved();
			expect(await confirm(started)).toEqual(LINKED);
			expect((await status(started)).body).toEqual({ status: 'linked' });
			await unlinkAs();
			fails(await status(started), 'requestExpired');
			vi.setSystemTime(Date.now() + 60_000);
			fails(await status(started), 'requestExpired');
			expect(owners()).toEqual([]);
		});

		test('link-move で連携し、解除したあとでも同じ', async () => {
			await linkRow('bob');
			const started = await approved();
			const { proofToken } = (await status(started)).body;
			expect((await call('link-move', { proofToken })).code).toBe(200);
			await unlinkAs();
			fails(await status(started), 'requestExpired');
			fails(await call('link-move', { proofToken }), 'proofExpired');
			expect(owners()).toEqual([]);
		});

		test('承認を待つ間に解除したら、あとから承認されても連携されない', async () => {
			const started = await begin();
			await unlinkAs();
			await approve(started);
			fails(await status(started), 'requestExpired');
			expect(owners()).toEqual([]);
		});

		test('解除の前に受け取った move の引換券では、移せない', async () => {
			await linkRow('bob');
			const { proofToken } = (await status(await approved())).body;
			await unlinkAs();
			vi.setSystemTime(Date.now() + 1000);
			fails(await call('link-move', { proofToken }), 'proofExpired');
			expect(owners()).toEqual([[app.ccid, 'bob', null]]);
		});

		test('解除の 1 ミリ秒あとに始めたものは連携できる。move も通る', async () => {
			await unlinkAs();
			vi.setSystemTime(Date.now() + 1);
			expect(await confirm(await approved())).toEqual(LINKED);
			await unlinkAs();
			vi.setSystemTime(Date.now() + 1);
			await linkRow('bob');
			const { proofToken } = (await status(await approved())).body;
			expect((await call('link-move', { proofToken })).code).toBe(200);
			expect(owners()).toEqual([[app.ccid, 'alice', null]]);
		});

		test('ほかの人の解除は関係ない', async () => {
			await linkRow('bob', createFakeConcrntApp());
			const started = await approved();
			await unlinkAs('bob');
			expect(await confirm(started)).toEqual(LINKED);
		});

		test('Redis に書けなくても行は消え、失敗を 500 で知らせる。もう一度解除すれば、前の確認も無効になる', async () => {
			const started = await approved();
			expect(await confirm(started)).toEqual(LINKED);
			const down = vi.spyOn(redis, 'set').mockRejectedValue(new Error('Connection is closed.'));
			fails(await call('unlink', { password: PASSWORD }), 'internal');
			expect(owners()).toEqual([]);
			down.mockRestore();
			await unlinkAs();
			fails(await status(started), 'requestExpired');
			expect(owners()).toEqual([]);
		});
	});

	describe('許可が切のとき', () => {
		test('show と unlink は動き、ほかは CONCRNT_SIGNIN_UNAVAILABLE', async () => {
			const started = await approved();
			const proofToken = await identityProof();
			const move = (await service.proofs.issue('move', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken;
			const ticket = (await service.proofs.issue('link', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken;
			await linkRow('bob', createFakeConcrntApp());
			meta.enableConcrntSignin = false;
			// パスワードより先に見る
			for (const password of [PASSWORD, WRONG]) {
				fails(await call('link-start', { password }), 'unavailable');
				fails(await call('link', { password, proofToken }), 'unavailable');
			}
			fails(await status(started), 'unavailable');
			fails(await call('link-confirm', { proofToken: ticket }), 'unavailable');
			fails(await call('link-move', { proofToken: move }), 'unavailable');
			expect(owners()).toHaveLength(1);
			expect((await call('show', {}, 'bob')).body).toMatchObject({ linked: true });
			fails(await call('unlink', { password: WRONG }, 'bob'), 'password');
			expect((await call('unlink', { password: PASSWORD }, 'bob')).code).toBe(204);
			expect(owners()).toEqual([]);
			// 切の間に試しても、引換券は減らない
			meta.enableConcrntSignin = true;
			expect(await call('link-confirm', { proofToken: ticket })).toEqual(LINKED);
			expect(await call('link-move', { proofToken: move })).toEqual(LINKED);
		});
	});

	describe('想定外の例外', () => {
		const dbError = () => new QueryFailedError(`INSERT INTO "hata_concrnt_signin" VALUES ('${app.ccid}', '${NAME}')`, [app.ccid, NAME, PASSWORD, ARGON2], Object.assign(new Error(`duplicate key ${app.ccid} ${NAME} ${PASSWORD}`), { code: '57014', detail: `Key (ccid)=(${app.ccid})` }));

		test.each<[string, () => unknown]>([
			['DB のエラー', dbError],
			['複数行の文', () => new Error(`${NAME}\n    at ${PASSWORD} (${app.ccid})`)],
			['cause つき', () => new Error('failed', { cause: dbError() })],
			['Error でない値', () => NAME],
			['写せない reason', () => new HataConcrntSigninError('taken')],
		])('%s：500 になり、値はログ・telemetry・応答のどこにも出ない', async (_, make) => {
			const proofToken = await identityProof();
			const fail = async () => { throw make(); };
			for (const method of ['show', 'start', 'poll', 'link', 'move', 'unlink'] as const) vi.spyOn(service, method).mockImplementation(fail);
			vi.spyOn(profileRepo, 'update').mockImplementation(fail);
			const move = (await service.proofs.issue('move', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken;
			const ticket = (await service.proofs.issue('link', { ...identity(), userId: 'alice', startedAt: Date.now() })).proofToken;
			for (const [path, body] of [
				['link-confirm', { proofToken: ticket }],
				['show', {}], ['link-start', { password: PASSWORD, token: BACKUP }], ['link-status', { pollToken: 'a-poll-token-of-enough-length' }],
				['link', { password: PASSWORD, token: BACKUP, proofToken }], ['link-move', { proofToken: move }], ['unlink', { password: PASSWORD, token: BACKUP }],
			] as [keyof typeof MODULES, Json][]) {
				logs.length = telemetry.length = 0;
				const res = await call(path, body);
				fails(res, 'internal');
				expect(telemetry, path).toHaveLength(1);
				const failed = logs.filter(l => l.includes('api.endpoint.failed'));
				expect(failed, path).toHaveLength(1);
				expect(failed[0]).toContain(`hata/concrnt/signin/${path}`);
				for (const text of [JSON.stringify(res.body), ...logs, ...telemetry]) {
					for (const secret of [...secrets, app.ccid]) expect(text.includes(secret), path).toBe(false);
				}
			}
		});

		test('原因を調べられるよう、種類・SQLSTATE・呼び出しの場所は残る', async () => {
			vi.spyOn(service, 'show').mockRejectedValue(dbError());
			await call('show');
			for (const text of [telemetry[0], logs.find(l => l.includes('api.endpoint.failed'))!]) {
				expect(text).toContain('QueryFailedError');
				expect(text).toContain('57014');
				expect(text).toContain('HataConcrntSigninEndpoints.test.ts');
			}
		});

		test('プロフィールが引けないときも、値を出さずに 500', async () => {
			vi.spyOn(profileRepo, 'findOneByOrFail').mockRejectedValue(dbError());
			for (const [path, body] of await credentialed()) fails(await call(path, { ...body, password: PASSWORD }), 'internal');
		});
	});
});

describe('meta', () => {
	const create = (url: string, enableConcrntSignin: boolean) => {
		const config = { url } as never;
		const instance = { enableConcrntSignin, policies: {}, rootUserId: 'root' } as never;
		const service = new HataConcrntSigninService(config, instance, {} as never, {} as never, {} as never, {} as never, {} as never);
		const query = { where: () => query, andWhere: () => query, getMany: async () => [] };
		const system = { fetch: async () => ({ id: 'proxy', username: 'proxy' }) } as never;
		return {
			publicMeta: new MetaEntityService(config, instance, { createQueryBuilder: () => query } as never, system, service),
			adminMeta: new AdminMeta(config, { fetch: async () => instance } as never, system, service),
		};
	};

	test.each([
		['切', 'https://a.example', false, false, true],
		['入で http', 'http://a.example', true, false, false],
		['入で https', 'https://a.example', true, true, true],
	])('%s：公開の meta は使えるときだけ true。admin/meta は保存した値と、使えるか', async (_, url, stored, expected, available) => {
		const { publicMeta, adminMeta } = create(url, stored);
		expect((await publicMeta.pack()).enableConcrntSignin).toBe(expected);
		expect((await publicMeta.packDetailed()).enableConcrntSignin).toBe(expected);
		expect(await adminMeta.exec({}, { id: 'root' } as never, null, null)).toMatchObject({ enableConcrntSignin: stored, concrntSigninAvailable: available });
	});

	test('update-meta：渡したときだけ変わる。真偽値以外は断る', async () => {
		const update = vi.fn();
		const endpoint = new UpdateMeta({} as never, { update, fetch: async () => ({}) } as never, { log: vi.fn() } as never);
		const exec = (ps: Json) => endpoint.exec(ps, { id: 'root' } as never, null, null);
		for (const enableConcrntSignin of [true, false]) {
			await exec({ enableConcrntSignin });
			expect(update).toHaveBeenLastCalledWith({ enableConcrntSignin });
		}
		await exec({ pinnedUsers: [] });
		expect(update.mock.lastCall![0]).not.toHaveProperty('enableConcrntSignin');
		for (const bad of ['true', 1, null]) await expect(exec({ enableConcrntSignin: bad })).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(update).toHaveBeenCalledTimes(3);
	});
});
