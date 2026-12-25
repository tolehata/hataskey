/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as Redis from 'ioredis';
import { Like } from 'typeorm';
import { Test, type TestingModule } from '@nestjs/testing';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { CacheService } from '@/core/CacheService.js';
import { SystemAccountService } from '@/core/SystemAccountService.js';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';
import type { MiMeta, MiUser, UserProfilesRepository, UsersRepository } from '@/models/_.js';

// 移転先の表示が相手のサーバーへ出す要求を、入れ物の中の HTTP サーバーで全部記録し、変更前の式と比べる。外へは通信しない。
type Reply = (req: IncomingMessage, res: ServerResponse) => void;

let app: TestingModule;
let service: UserEntityService;
let persons: ApPersonService;
let cache: CacheService;
let users: UsersRepository;
let profiles: UserProfilesRepository;
let redis: Redis.Redis;
let meta: MiMeta;
let server: Server;
let base: string;
let requests: { method?: string; url?: string; headers: Record<string, unknown> }[] = [];
let replies = new Map<string, Reply>();

const urls = () => requests.map(r => r.url);
const failureKey = (uri: string) => `movedToFailure:${createHash('sha256').update(uri).digest('hex')}`;
const internals = () => service as unknown as {
	getMovedToId(uri: string): Promise<string | null>;
	movedToFetches: Map<string, unknown>;
	redisClient: Redis.Redis;
};

const status = (code: number): Reply => (_, res) => res.writeHead(code).end();
const json = (body: object, type = 'application/activity+json'): Reply => (_, res) => res.writeHead(200, { 'Content-Type': type }).end(JSON.stringify(body));
const context = { '@context': 'https://www.w3.org/ns/activitystreams' };

/** 登録できる移転先を相手のサーバーに置く */
function serveActor(path: string, overrides: object = {}) {
	const id = base + path;
	replies.set(path, json({
		...context, id, type: 'Person', preferredUsername: `u${secureRndstr(8)}`,
		inbox: `${id}/inbox`, outbox: `${id}/outbox`, followers: `${id}/followers`,
		...overrides,
	}));
	for (const name of ['outbox', 'followers']) {
		replies.set(`${path}/${name}`, json({ ...context, id: `${id}/${name}`, type: 'OrderedCollection', totalItems: 3, first: `${id}/${name}?page=1` }));
	}
	return id;
}

async function createMovedUser(movedToUri: string, alsoKnownAs: string[] | null = null): Promise<MiUser> {
	const username = secureRndstr(16);
	const id = genAidx(Date.now());
	await users.insert({ id, username, usernameLower: username.toLowerCase(), movedToUri, alsoKnownAs });
	await profiles.insert({ userId: id });
	return await users.findOneByOrFail({ id });
}

const pack = (user: MiUser) => service.pack(user, null, { schema: 'UserDetailedNotMe' });
const movedTo = async (user: MiUser) => (await pack(user)).movedTo;

/** 裏で走る処理の要求も数えるため、しばらく要求が来なくなるまで待つ */
async function settle() {
	for (let count = -1; count !== requests.length;) {
		count = requests.length;
		await new Promise(resolve => setTimeout(resolve, 200));
	}
}

async function reset() {
	await settle();
	await users.delete({ uri: Like(`${base}/%`) });
	for (const key of [...cache.uriPersonCache.entries].map(([k]) => k)) cache.uriPersonCache.delete(key);
	const keys = await redis.keys('*movedToFailure:*');
	// keys の結果には接頭辞が付いている
	if (keys.length > 0) await redis.del(...keys.map(key => key.slice(key.indexOf('movedToFailure:'))));
	requests = [];
}

/** DB に残った相手の利用者（ID と時刻は作るたびに変わるので除く） */
async function remoteRows() {
	const rows = await users.find({ where: { uri: Like(`${base}/%`) }, order: { uri: 'ASC' } });
	return await Promise.all(rows.map(async ({ uri, username, host, inbox, followersUri, followersCount, notesCount, movedToUri, alsoKnownAs, id }) => ({
		uri, username, host, inbox, followersUri, followersCount, notesCount, movedToUri, alsoKnownAs,
		followersVisibility: (await profiles.findOneByOrFail({ userId: id })).followersVisibility,
	})));
}

function isSubsequence(part: unknown[], whole: unknown[]) {
	let i = 0;
	const target = part.map(x => JSON.stringify(x));
	for (const x of whole) if (JSON.stringify(x) === target[i]) i++;
	return i === target.length;
}

/** 同じ入力（同時に 4 回、続けて times 回）を流し、要求・表示・DB を控える */
async function run(uri: string, times: number) {
	await reset();
	const user = await createMovedUser(uri);
	const shown = [
		...await Promise.all(Array.from({ length: 4 }, () => movedTo(user))),
	];
	for (let i = 0; i < times; i++) shown.push(await movedTo(user));
	await settle();
	const uris = await Promise.all(shown.map(async id => id == null ? null : (await users.findOneByOrFail({ id })).uri));
	return { requests: [...requests], shown: uris, rows: await remoteRows() };
}

async function compare(uri: string, times = 3) {
	// 変更前の式の写し
	const legacy = vi.spyOn(internals(), 'getMovedToId').mockImplementation(x => persons.resolvePerson(x).then(user => user.id).catch(() => null));
	const before = await run(uri, times);
	expect(legacy).toHaveBeenCalledTimes(4 + times);
	legacy.mockRestore();
	const after = await run(uri, times);

	expect(isSubsequence(after.requests, before.requests)).toBe(true);
	expect(after.shown).toEqual(before.shown);
	expect(after.rows).toEqual(before.rows);
	expect(internals().movedToFetches.size).toBe(0);
	return { before, after };
}

beforeAll(async () => {
	server = createServer((req, res) => {
		// 署名の値と時刻は毎回変わるので、付いていることだけを残す
		const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k,
			k === 'date' ? 'date' : k === 'signature' ? String(v).replace(/signature="[^"]+"/, 'signature') : v]));
		requests.push({ method: req.method, url: req.url, headers });
		(replies.get(req.url!) ?? status(404))(req, res);
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

	app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
	await app.init();
	service = app.get(UserEntityService);
	persons = app.get(ApPersonService);
	cache = app.get(CacheService);
	users = app.get(DI.usersRepository);
	profiles = app.get(DI.userProfilesRepository);
	redis = app.get(DI.redis);
	meta = app.get(DI.meta);
	// 既定では連合が切られている（'none'）。この入れ物の meta だけを変え、DB には書かない
	meta.federation = 'all';
	await app.get(SystemAccountService).fetch('actor');
	await vi.waitFor(() => expect(redis.status).toBe('ready'));
}, 60000);

beforeEach(async () => {
	replies = new Map();
	await reset();
});
afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
	await reset();
	await app.close();
	server.closeAllConnections();
	await new Promise(resolve => server.close(resolve));
});

describe('変更前の式と比べる', () => {
	test.each<[string, Reply]>([
		['404', status(404)],
		['410', status(410)],
		['429', status(429)],
		['500', status(500)],
		['503', status(503)],
		['接続が切れる', req => req.socket.destroy()],
		['人ではない', (req, res) => json({ ...context, id: base + req.url, type: 'Note' })(req, res)],
		['ID が違う', json({ ...context, id: 'http://other.example/x', type: 'Person' })],
		['種類が違う本文', json({}, 'application/json')],
		['壊れた本文', (_, res) => res.writeHead(200, { 'Content-Type': 'application/activity+json' }).end('{')],
	])('取れない移転先（%s）への要求は 7 回から 1 回になる', async (name, reply) => {
		replies.set('/users/gone', reply);
		const { before, after } = await compare(`${base}/users/gone`);
		expect(before.requests).toHaveLength(7);
		expect(after.requests).toHaveLength(1);
		expect(after.shown).toEqual(Array(7).fill(null));
		expect(after.rows).toEqual([]);
		// 一時的な失敗は 5 分だけ覚える
		const ttl = await redis.ttl(failureKey(`${base}/users/gone`));
		expect(ttl).toBeLessThanOrEqual(name === '404' || name === '410' ? 60 * 60 : 5 * 60);
		expect(ttl).toBeGreaterThan(name === '404' || name === '410' ? 60 * 60 - 60 : 5 * 60 - 60);
	});

	test('応答しない移転先', async () => {
		replies.set('/users/hang', () => { /* 応答しない */ });
		const { before, after } = await compare(`${base}/users/hang`, 1);
		expect([before.requests.length, after.requests.length]).toEqual([5, 1]);
	}, 60000);

	test.each([true, false])('取れる移転先は、表示も DB も同じ（署名付きの取得: %s）', async signed => {
		const original = meta.signToActivityPubGet;
		meta.signToActivityPubGet = signed;
		try {
			const uri = serveActor('/users/new');
			const { before, after } = await compare(uri);
			expect(after.shown).toEqual(Array(7).fill(uri));
			expect(after.rows).toHaveLength(1);
			expect('signature' in after.requests[0].headers).toBe(signed);
			// 1 人を 1 回登録するときの要求と、並びも中身も同じ。変更前は同時の 4 回がそれぞれ取りに行っていた
			await reset();
			await persons.resolvePerson(uri);
			await settle();
			expect(after.requests).toEqual(requests);
			expect(before.requests).toHaveLength(after.requests.length * 4);
			expect(await redis.exists(failureKey(uri))).toBe(0);
		} finally {
			meta.signToActivityPubGet = original;
		}
	});

	test.each(['not a url', 'http://127.0.0.1:1/users/closed', 'http://cherrypick.local/users/missing'])('要求が届かない URI: %s', async uri => {
		const { before, after } = await compare(uri);
		expect(before.requests).toEqual([]);
		expect(after.requests).toEqual([]);
	});

	test('# の付いた URI', async () => {
		const { before, after } = await compare(`${base}/users/a#main`);
		expect([before.requests, after.requests]).toEqual([[], []]);
	});

	test('登録済みの移転先は、要求も Redis も使わない', async () => {
		const uri = serveActor('/users/known');
		const known = await persons.resolvePerson(uri);
		await settle();
		requests = [];
		const exists = vi.spyOn(redis, 'exists');
		const user = await createMovedUser(uri);
		expect(await movedTo(user)).toBe(known.id);
		expect(requests).toEqual([]);
		expect(exists).not.toHaveBeenCalled();
	});
});

describe('失敗を覚える', () => {
	test('無くなった移転先には 1 時間の期限を付け、続けて 10 回と別の利用者の表示でも要求は 1 回。期限のあとは 1 回だけ取りに行く', async () => {
		const uri = `${base}/users/late`;
		const user = await createMovedUser(uri);
		for (let i = 0; i < 10; i++) expect(await movedTo(user)).toBeNull();
		expect(await movedTo(await createMovedUser(uri))).toBeNull();
		expect(urls()).toEqual(['/users/late']);
		const ttl = await redis.ttl(failureKey(uri));
		expect(ttl).toBeGreaterThan(60 * 60 - 60);
		expect(ttl).toBeLessThanOrEqual(60 * 60);

		// 相手が直っても、覚えている間は取りに行かない
		serveActor('/users/late');
		expect(await movedTo(user)).toBeNull();
		expect(urls()).toEqual(['/users/late']);

		await redis.del(failureKey(uri));
		expect(await movedTo(user)).toBe((await users.findOneByOrFail({ uri })).id);
	});

	test('覚えている間に別の経路で登録されたら、すぐ表示する', async () => {
		const uri = `${base}/users/other-route`;
		const user = await createMovedUser(uri);
		expect(await movedTo(user)).toBeNull();
		serveActor('/users/other-route');
		// 覚えた失敗は、ほかの解決（メンション・引っ越しなど）には効かない
		const registered = await persons.resolvePerson(uri);
		await settle();
		cache.uriPersonCache.delete(uri);
		requests = [];
		expect(await redis.exists(failureKey(uri))).toBe(1);
		expect(await movedTo(user)).toBe(registered.id);
		expect(requests).toEqual([]);
	});

	test('遮断している間は要求を出さず、覚えない。解除したら表示する', async () => {
		const uri = serveActor('/users/blocked');
		const user = await createMovedUser(uri);
		const original = meta.federation;
		meta.federation = 'none';
		try {
			expect(await movedTo(user)).toBeNull();
		} finally {
			meta.federation = original;
		}
		expect(requests).toEqual([]);
		expect(await redis.exists(failureKey(uri))).toBe(0);
		expect(await movedTo(user)).toBe((await users.findOneByOrFail({ uri })).id);
	});

	test('DB が読めないときは、取りに行かず、覚えない', async () => {
		const uri = `${base}/users/db-error`;
		const user = await createMovedUser(uri);
		vi.spyOn(persons, 'fetchPerson').mockRejectedValue(new Error('db is down'));
		expect(await movedTo(user)).toBeNull();
		expect(requests).toEqual([]);
		expect(await redis.exists(failureKey(uri))).toBe(0);
	});

	test('alsoKnownAs は今までどおり DB だけを見る', async () => {
		const uri = serveActor('/users/alias');
		const known = await persons.resolvePerson(uri);
		await settle();
		requests = [];
		const user = await createMovedUser(uri, [uri, `${base}/users/unknown-alias`]);
		expect(await pack(user)).toMatchObject({ movedTo: known.id, alsoKnownAs: [known.id] });
		expect(requests).toEqual([]);
	});
});

describe('Redis が使えないとき', () => {
	async function withRedis(client: Redis.Redis, run: () => Promise<void>) {
		const original = internals().redisClient;
		internals().redisClient = client;
		try {
			await run();
		} finally {
			internals().redisClient = original;
		}
	}

	test('つながらなければ、待たずに null を返し、取りに行かない。登録済みなら表示する', async () => {
		const uri = serveActor('/users/no-redis');
		const user = await createMovedUser(uri);
		const down = new Redis.Redis({ host: '127.0.0.1', port: 1 });
		down.on('error', () => { /* つながらないのは想定どおり */ });
		try {
			await withRedis(down, async () => {
				const startedAt = Date.now();
				expect(await movedTo(user)).toBeNull();
				expect(Date.now() - startedAt).toBeLessThan(1000);
				expect(requests).toEqual([]);

				const registered = await persons.resolvePerson(uri);
				expect(await movedTo(user)).toBe(registered.id);
			});
		} finally {
			down.disconnect();
		}
	});

	test('読めなければ取りに行かない', async () => {
		const user = await createMovedUser(serveActor('/users/read-error'));
		await withRedis({ status: 'ready', exists: vi.fn().mockRejectedValue(new Error('read failed')) } as unknown as Redis.Redis, async () => {
			expect(await movedTo(user)).toBeNull();
		});
		expect(requests).toEqual([]);
	});

	test('書けなくても例外を出さない。要求は変更前と同じ回数まで', async () => {
		const user = await createMovedUser(`${base}/users/write-error`);
		await withRedis({ status: 'ready', exists: vi.fn(async () => 0), set: vi.fn().mockRejectedValue(new Error('write failed')) } as unknown as Redis.Redis, async () => {
			expect([await movedTo(user), await movedTo(user)]).toEqual([null, null]);
		});
		expect(requests).toHaveLength(2);
		expect(internals().movedToFetches.size).toBe(0);
	});
});
