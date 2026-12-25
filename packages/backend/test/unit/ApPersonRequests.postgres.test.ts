/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import * as Redis from 'ioredis';
import promiseLimit from 'promise-limit';
import type { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { loadConfig, type Config } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { ApInboxService } from '@/core/activitypub/ApInboxService.js';
import { ApRequestService } from '@/core/activitypub/ApRequestService.js';
import { Resolver } from '@/core/activitypub/ApResolverService.js';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { getApId, getApType, isCollection } from '@/core/activitypub/type.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { IdService } from '@/core/IdService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { MiFollowing, MiNote, MiUser, MiUserNotePining, MiUserProfile, MiUserPublickey, miRepository } from '@/models/_.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の処理を写して、同じ相手・同じ DB・同じ Redis で比べる。 */

const HOUR = 1000 * 60 * 60;
const ACTIVITY_JSON = 'application/activity+json';
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
	modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

type Reply = { status?: number; type?: string; body?: unknown; hang?: boolean };
type Route = Reply | ((headers: IncomingHttpHeaders) => Reply);

let db: DataSource;
let redis: Redis.Redis;
let config: Config;
let server: Server;
let origin: string;
let host: string;
let routes: Record<string, Route> = {};
/** 相手に届いた要求。時刻と署名の値は毎回変わるので、署名は鍵と対象のヘッダーだけを残す */
let received: string[] = [];
let active = 0;
let maxActive = 0;
const held = new Set<ServerResponse>();

beforeAll(async () => {
	config = loadConfig();
	db = await createPostgresDataSource(config).initialize();
	redis = new Redis.Redis(config.redis);
	server = createServer((req, res) => {
		const { signature, date: _date, connection: _connection, ...headers } = req.headers;
		received.push(JSON.stringify([req.method, req.url, headers, String(signature ?? '').replace(/signature="[^"]*"/, '')]));
		maxActive = Math.max(maxActive, ++active);
		res.on('close', () => { active--; held.delete(res); });
		const route = routes[req.url!] ?? { status: 404 };
		const reply = typeof route === 'function' ? route(req.headers) : route;
		if (reply.hang) { held.add(res); return; }
		// 重なっているかを数えられるように、少し待ってから返す
		setTimeout(() => {
			res.writeHead(reply.status ?? 200, { 'content-type': reply.type ?? ACTIVITY_JSON });
			res.end(JSON.stringify(reply.body === undefined ? {} : reply.body));
		}, 10);
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
	origin = `http://${host}`;
}, 60000);
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => {
	server?.closeAllConnections();
	server?.close();
	redis?.disconnect();
	await db?.destroy();
});
beforeEach(async () => { await reset(); });

async function reset() {
	routes = {};
	received = [];
	maxActive = 0;
	await db.getRepository(MiUser).delete({ host });
}

const paths = () => received.map(line => JSON.parse(line)[1] as string);
const count = (list: string[], item: string) => list.filter(x => x === item).length;

/** 新しい要求が、数も中身（URL・メソッド・ヘッダー・署名の対象）も、前の要求の一部であること */
function expectSubset(after: string[], before: string[]) {
	for (const line of new Set(after)) expect(count(after, line), line).toBeLessThanOrEqual(count(before, line));
}

/** 送った順番も前の並びの一部であること */
function expectSubsequence(after: string[], before: string[]) {
	let at = 0;
	for (const url of after) {
		at = before.indexOf(url, at) + 1;
		expect(at, `${url} in ${before.join(' ')}`).toBeGreaterThan(0);
	}
}

/**
 * 公開かどうかの判定と件数で、同じ URL を 2 回取りに行っていたころの写し。
 * 件数は、url などの検査のあと、outbox の直前にフォロワー・フォローの順で取り、検査せずに渡していた。
 */
function legacyCollections(http: HttpRequestService) {
	return {
		isPublicCollection: async (collection: any, resolver: Resolver): Promise<boolean> => {
			if (collection) {
				const resolved = await resolver.resolveCollection(collection) as any;
				if (resolved.first || resolved.items || resolved.orderedItems) return true;
			}
			return false;
		},
		settleCollectionCounts: async (person: any): Promise<Record<string, any>> => {
			const counts: Record<string, any> = {};
			for (const key of ['followers', 'following']) {
				if (typeof person[key] !== 'string') continue;
				counts[key] = await http.getJson<any>(person[key], 'application/json').then(json => json.totalItems).catch(() => undefined);
			}
			return counts;
		},
	};
}

/** ピン留めの項目を全部同時に取っていたころの写し */
async function legacyUpdateFeatured(this: any, userId: string, resolver?: Resolver): Promise<void> {
	const user = await this.usersRepository.findOneByOrFail({ id: userId, isDeleted: false });
	if (!user.featured) return;
	const _resolver = resolver ?? this.apResolverService.createResolver();
	const collection = await _resolver.resolveCollection(user.featured);
	const unresolvedItems = isCollection(collection) ? collection.items : collection.orderedItems;
	const items = await Promise.all([unresolvedItems ?? []].flat().map((x: any) => _resolver.resolve(x)));
	const limit = promiseLimit<MiNote | null>(2);
	const featuredNotes = await Promise.all(items
		.filter(item => getApType(item) === 'Note')
		.slice(0, 5)
		.map(item => limit(() => this.apNoteService.resolveNote(item, { resolver: _resolver, sentFrom: new URL(user.uri) }))));
	await db.transaction(async manager => {
		await manager.delete(MiUserNotePining, { userId: user.id });
		let td = 0;
		for (const note of featuredNotes.filter(x => x != null)) {
			td -= 1000;
			await manager.insert(MiUserNotePining, { id: this.idService.gen(Date.now() + td), userId: user.id, noteId: note.id });
		}
	});
}

/** 裏の更新に待ち時間が無かったころの写し */
async function legacyPerformActivity(this: any, actor: any, activity: any, resolver?: any) {
	const result = await this.performOneActivity(actor, activity, resolver);
	const actorUri = actor.uri;
	if (actorUri && !this.staleActorRefreshes.has(actorUri)
		&& (actor.lastFetchedAt == null || Date.now() - actor.lastFetchedAt.getTime() > 1000 * 60 * 60 * 24)) {
		this.staleActorRefreshes.add(actorUri);
		setImmediate(async () => {
			try {
				await this.apPersonService.updatePerson(actorUri);
			} catch (err) {
				this.logger.error(err);
			} finally {
				this.staleActorRefreshes.delete(actorUri);
			}
		});
	}
	return result;
}

function replaceMethods(service: object, methods: Record<string, (...args: any[]) => unknown>) {
	for (const [name, method] of Object.entries(methods)) Object.defineProperty(service, name, { value: method, configurable: true });
}

function toLegacyPerson(service: any) {
	replaceMethods(service, { ...legacyCollections(service.httpRequestService), updateFeatured: legacyUpdateFeatured });
}

const toLegacyInbox = (service: object) => replaceMethods(service, { performActivity: legacyPerformActivity });

function setup(legacy: boolean, sign = false) {
	const meta = { federation: 'all', blockedHosts: [], signToActivityPubGet: sign, enableStatsForFederatedInstances: false };
	const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
	const loggerService = { getLogger: () => logger };
	const utilityService = new UtilityService(config, meta as never);
	const http = new HttpRequestService(config);
	const sent: string[] = [];
	const send = http.send;
	replaceMethods(http, { send: (url: string, ...args: any[]) => { sent.push(url.replace(origin, '')); return (send as any)(url, ...args); } });
	const apRequestService = new ApRequestService(config, { getUserKeypair: async () => ({ privateKey, publicKey }) } as never, http, loggerService as never, utilityService);

	const createResolver = () => new Resolver(config, meta as never, {} as never, {} as never, {} as never, {} as never, {} as never,
		utilityService, { fetch: async () => ({ id: 'actor' }) } as never, apRequestService, http, {} as never, {} as never, loggerService as never);
	const repository = (entity: any) => db.getRepository(entity).extend(miRepository as never) as any;
	const users = repository(MiUser);
	const notes = repository(MiNote);

	const person: ApPersonService = Object.assign(Object.create(ApPersonService.prototype), {
		config, meta, db, logger, utilityService, httpRequestService: http, idService: new IdService(config),
		usersRepository: users, userProfilesRepository: repository(MiUserProfile),
		userPublickeysRepository: repository(MiUserPublickey), followingsRepository: repository(MiFollowing),
		apResolverService: { createResolver }, cacheService: { uriPersonCache: new Map() },
		apNoteService: { extractEmojis: async () => [], resolveNote: async (item: any) => await notes.findOneBy({ uri: getApId(item) }) },
		userEntityService: { isRemoteUser: () => true }, avatarDecorationService: { remoteUserUpdate: async () => undefined },
		usersChart: { update: vi.fn() }, hashtagService: { updateUsertags: vi.fn() }, globalEventService: { publishInternalEvent: vi.fn() },
	});
	if (legacy) toLegacyPerson(person);

	const inbox: ApInboxService = Object.assign(Object.create(ApInboxService.prototype), {
		staleActorRefreshes: new Set(), usersRepository: users, redisClient: redis, logger, utilityService,
		apResolverService: { createResolver }, apPersonService: person,
	});
	if (legacy) toLegacyInbox(inbox);
	return { person, inbox, sent, logger };
}

const actorOf = (patch: Record<string, unknown> = {}) => ({
	'@context': 'https://www.w3.org/ns/activitystreams', id: `${origin}/alice`, type: 'Person', preferredUsername: 'alice',
	inbox: `${origin}/alice/inbox`, outbox: `${origin}/alice/outbox`,
	followers: `${origin}/alice/followers`, following: `${origin}/alice/following`, ...patch,
});
const collectionOf = (path: string, patch: Record<string, unknown> = {}) => ({
	'@context': 'https://www.w3.org/ns/activitystreams', id: `${origin}${path}`, type: 'OrderedCollection', totalItems: 1, first: `${origin}${path}?page=1`, ...patch,
});
const uri = () => `${origin}/alice`;

async function storedRow() {
	const user = await db.getRepository(MiUser).findOneBy({ host });
	if (user == null) return null;
	const { id, lastFetchedAt, ...row } = user;
	const { userId, ...profile } = await db.getRepository(MiUserProfile).findOneByOrFail({ userId: id });
	return { row, profile, fetched: lastFetchedAt != null && lastFetchedAt.getTime() > Date.now() - HOUR };
}

type CountCase = {
	name: string;
	sign?: boolean;
	actor?: () => Record<string, unknown>;
	followers?: () => Route;
	following?: () => Route;
	outbox?: () => Route;
	/** 1 回の要求の数 */
	before: number; after: number;
	/** 更新のあとの [フォロワー, フォロー, 投稿]。前の値は [77, 88, 99] */
	counts: [number, number, number];
	/** 前と違ってよい件数。前の値を書く */
	countsBefore?: [number, number, number];
	visibility: ['public' | 'private', 'public' | 'private'];
};

const cases: CountCase[] = [
	{ name: '一覧も件数も公開している', before: 6, after: 4, counts: [11, 22, 33], visibility: ['public', 'public'] },
	{
		name: '一覧を隠して件数だけを見せている', before: 6, after: 4, counts: [11, 22, 33], visibility: ['private', 'private'],
		followers: () => ({ body: collectionOf('/alice/followers', { totalItems: 11, first: undefined }) }),
		following: () => ({ body: collectionOf('/alice/following', { totalItems: 22, first: undefined }) }),
	},
	{
		name: 'フォロワーが 403', before: 6, after: 4, counts: [77, 22, 33], visibility: ['private', 'public'],
		followers: () => ({ status: 403 }),
	},
	{
		name: 'フォローが 503', before: 6, after: 4, counts: [11, 88, 33], visibility: ['public', 'public'],
		following: () => ({ status: 503 }),
	},
	{
		name: 'フォロワーが 429', before: 6, after: 4, counts: [77, 22, 33], visibility: ['public', 'public'],
		followers: () => ({ status: 429 }),
	},
	{
		name: 'totalItems が無い', before: 6, after: 4, counts: [77, 88, 99], visibility: ['public', 'public'],
		followers: () => ({ body: collectionOf('/alice/followers', { totalItems: undefined }) }),
		following: () => ({ body: collectionOf('/alice/following', { totalItems: undefined }) }),
		outbox: () => ({ body: {} }),
	},
	{
		name: '一覧の種類が Collection でなくても、件数は入る', before: 6, after: 4, counts: [11, 22, 33], visibility: ['public', 'public'],
		followers: () => ({ body: collectionOf('/alice/followers', { totalItems: 11, type: 'OrderedCollectionPage' }) }),
	},
	{
		name: '一覧が中身ごと入っている', before: 2, after: 2, counts: [44, 55, 33], visibility: ['public', 'private'],
		actor: () => ({ followers: collectionOf('/alice/followers', { totalItems: 44 }), following: collectionOf('/alice/following', { totalItems: 55, first: undefined }) }),
	},
	{ name: '一覧の URL が無い', before: 2, after: 2, counts: [77, 88, 33], visibility: ['private', 'private'], actor: () => ({ followers: undefined, following: undefined }) },
	{
		name: '0 件と、integer の上限', before: 6, after: 4, counts: [0, 2 ** 31 - 1, 33], visibility: ['public', 'public'],
		followers: () => ({ body: collectionOf('/alice/followers', { totalItems: 0 }) }),
		following: () => ({ body: collectionOf('/alice/following', { totalItems: 2 ** 31 - 1 }) }),
	},
	{ name: '署名付きで取る設定', sign: true, before: 6, after: 4, counts: [11, 22, 33], visibility: ['public', 'public'] },
	...['application/json', 'application/activity+json'].map(type => ({
		name: `一覧の本文が null（${type}）`, before: 6, after: 6, counts: [77, 88, 33], visibility: ['public', 'public'],
		followers: () => ({ type, body: null }), following: () => ({ type, body: null }),
	} satisfies CountCase)),
	// ここから下は、前と結果が違う
	{
		name: '署名を求める相手では、前は取れなかった件数が入る', sign: true, before: 6, after: 4,
		counts: [11, 22, 33], countsBefore: [77, 88, 33], visibility: ['public', 'public'],
		followers: () => headers => headers.signature ? { body: collectionOf('/alice/followers', { totalItems: 11 }) } : { status: 401 },
		following: () => headers => headers.signature ? { body: collectionOf('/alice/following', { totalItems: 22 }) } : { status: 401 },
	},
	{
		name: '一覧を ActivityPub の形で返さない相手では、前と同じく取り直して件数を読む', before: 6, after: 6,
		counts: [11, 22, 33], visibility: ['public', 'public'],
		followers: () => ({ type: 'application/json', body: { totalItems: 11 } }),
		following: () => ({ type: 'application/json', body: { totalItems: 22 } }),
	},
];

function serve(c: Partial<CountCase>) {
	routes = {
		'/alice': { body: actorOf(c.actor?.()) },
		'/alice/followers': c.followers?.() ?? { body: collectionOf('/alice/followers', { totalItems: 11 }) },
		'/alice/following': c.following?.() ?? { body: collectionOf('/alice/following', { totalItems: 22 }) },
		'/alice/outbox': c.outbox?.() ?? { body: collectionOf('/alice/outbox', { totalItems: 33 }) },
	};
}

/** 一覧の無い相手として登録したあと、件数を [77, 88, 99]、更新の時刻を 25 時間前にする */
async function register(person: ApPersonService, patch: Partial<MiUser> = {}) {
	routes = { '/alice': { body: actorOf({ followers: undefined, following: undefined, outbox: undefined }) } };
	const user = await person.createPerson(uri());
	await db.getRepository(MiUser).update(user.id, { followersCount: 77, followingCount: 88, notesCount: 99, lastFetchedAt: new Date(Date.now() - 25 * HOUR), ...patch });
	await db.getRepository(MiUserProfile).update(user.id, { followersVisibility: 'public', followingVisibility: 'public' });
	(person as any).cacheService.uriPersonCache.clear();
	received = [];
	maxActive = 0;
	return user.id;
}

describe('フォロワー・フォローの一覧を 1 回だけ取りに行く（FI-03）', () => {
	const read = (value: any) => [value.row.followersCount, value.row.followingCount, value.row.notesCount];

	test.each(cases)('更新：$name', async c => {
		const run = async (legacy: boolean) => {
			await reset();
			const f = setup(legacy, c.sign);
			await register(f.person);
			f.sent.length = 0;
			serve(c);
			await f.person.updatePerson(uri());
			return { received, sent: f.sent, stored: (await storedRow())! };
		};
		const old = await run(true);
		const now = await run(false);
		expect([old.received.length, now.received.length]).toEqual([c.before, c.after]);
		expectSubset(now.received, old.received);
		expectSubsequence(now.sent, old.sent);
		expect(read(old.stored)).toEqual(c.countsBefore ?? c.counts);
		expect(read(now.stored)).toEqual(c.counts);
		expect([now.stored.profile.followersVisibility, now.stored.profile.followingVisibility]).toEqual(c.visibility);
		const [followersCount, followingCount, notesCount] = c.counts;
		expect(now.stored).toEqual({ ...old.stored, row: { ...old.stored.row, followersCount, followingCount, notesCount } });
	}, 30000);

	test.each(cases)('登録：$name', async c => {
		const run = async (legacy: boolean) => {
			await reset();
			const f = setup(legacy, c.sign);
			serve(c);
			await f.person.createPerson(uri());
			return { received, sent: f.sent, stored: (await storedRow())! };
		};
		const old = await run(true);
		const now = await run(false);
		expect([old.received.length, now.received.length]).toEqual([c.before, c.after]);
		expectSubset(now.received, old.received);
		expectSubsequence(now.sent, old.sent);
		// 分からない件数は 0 から始まる
		const initial = (counts: number[]) => counts.map((value, i) => value === [77, 88, 99][i] ? 0 : value);
		expect(read(old.stored)).toEqual(initial(c.countsBefore ?? c.counts));
		expect(read(now.stored)).toEqual(initial(c.counts));
		const [followersCount, followingCount, notesCount] = initial(c.counts);
		expect(now.stored).toEqual({ ...old.stored, row: { ...old.stored.row, followersCount, followingCount, notesCount } });
	}, 30000);

	test('更新そのものが失敗する相手では、読めない一覧があっても件数を取り直さない', async () => {
		const run = async (legacy: boolean) => {
			await reset();
			const f = setup(legacy);
			await register(f.person);
			serve({
				actor: () => ({ url: 'https://other.test/@alice' }),
				followers: () => ({ type: 'application/json', body: { totalItems: 11 } }),
				following: () => ({ type: 'application/json', body: { totalItems: 22 } }),
			});
			f.sent.length = 0;
			await expect(f.person.updatePerson(uri())).rejects.toThrow('host mismatch');
			return f.sent;
		};
		const old = await run(true);
		expect(await run(false)).toEqual(old);
		expect(old).toHaveLength(3);
	});

	test('フォロワーの一覧が応答しないとき、待つのは 1 回の期限だけになる', async () => {
		const run = async (legacy: boolean) => {
			await reset();
			const f = setup(legacy);
			await register(f.person);
			serve({ followers: () => ({ hang: true }) });
			const started = Date.now();
			await f.person.updatePerson(uri());
			return { received, time: Date.now() - started, stored: await storedRow() };
		};
		const old = await run(true);
		const now = await run(false);
		expect([count(paths(), '/alice/followers'), old.received.length, now.received.length]).toEqual([1, 6, 4]);
		expectSubset(now.received, old.received);
		expect(old.time).toBeGreaterThan(9500);
		expect(now.time).toBeLessThan(9000);
		expect(now.stored).toEqual(old.stored);
	}, 40000);

	test.each([null, -1, 1.5, 2 ** 31, '12', {}])('件数が %j でも、その件数だけを飛ばして更新と登録ができる', async totalItems => {
		serve({});
		const bad = () => ({
			followers: () => ({ body: collectionOf('/alice/followers', { totalItems }) }),
			following: () => ({ body: collectionOf('/alice/following', { totalItems }) }),
			outbox: () => ({ body: collectionOf('/alice/outbox', { totalItems }) }),
		});
		const f = setup(false);
		await register(f.person);
		serve(bad());
		await f.person.updatePerson(uri());
		expect(read(await storedRow())).toEqual([77, 88, 99]);
		expect((await storedRow())!.fetched).toBe(true);

		// 中身ごと入っているときも同じ
		serve({ actor: () => ({ followers: collectionOf('/alice/followers', { totalItems }), following: collectionOf('/alice/following', { totalItems }), outbox: collectionOf('/alice/outbox', { totalItems }) }) });
		await f.person.updatePerson(uri());
		expect(read(await storedRow())).toEqual([77, 88, 99]);

		await reset();
		serve(bad());
		await setup(false).person.createPerson(uri());
		expect(read(await storedRow())).toEqual([0, 0, 0]);
	});

	test.each([null, 1.5, 2 ** 31])('件数が %j のとき、前は更新全体が失敗していた', async totalItems => {
		const f = setup(true);
		await register(f.person);
		serve({ followers: () => ({ body: collectionOf('/alice/followers', { totalItems }) }) });
		await expect(f.person.updatePerson(uri())).rejects.toThrow();
		expect((await storedRow())!.fetched).toBe(false);
	});
});

describe('ピン留めは先頭から 5 件ずつ取り、Note が 5 件で止める（FI-12）', () => {
	type Item = { id: string; type?: string; status?: number; embedded?: boolean };
	const notes = (n: number, from = 0): Item[] => Array.from({ length: n }, (_, i) => ({ id: `n${from + i}` }));

	async function run(legacy: boolean, items: Item[], single = false) {
		await reset();
		const f = setup(legacy);
		const userId = await register(f.person, { featured: `${origin}/alice/featured` });
		await db.getRepository(MiNote).insert([...new Set([...items.map(item => item.id), 'old'])].map(id => ({
			id: `pin-${id}`, userId, userHost: host, uri: `${origin}/notes/${id}`, text: id, visibility: 'public' as const,
		})));
		await db.getRepository(MiUserNotePining).insert({ id: 'oldpin', userId, noteId: 'pin-old' });
		const object = (item: Item) => ({ '@context': 'https://www.w3.org/ns/activitystreams', id: `${origin}/notes/${item.id}`, type: item.type ?? 'Note' });
		const listed = items.map(item => item.embedded ? object(item) : `${origin}/notes/${item.id}`);
		routes = {
			'/alice/featured': { body: collectionOf('/alice/featured', { first: undefined, orderedItems: single ? listed[0] : listed }) },
			...Object.fromEntries(items.map(item => [`/notes/${item.id}`, item.status ? { status: item.status } : { body: object(item) }])),
		};
		f.sent.length = 0;
		const error = await f.person.updateFeatured(userId).then(() => null, (err: Error) => err.message);
		// 前は、失敗が分かったあとも、同時に始めた残りの要求が届き続ける
		await new Promise(resolve => setTimeout(resolve, 100));
		const pins = await db.getRepository(MiUserNotePining).find({ where: { userId }, order: { id: 'DESC' } });
		return { received, sent: f.sent, maxActive, error, pins: pins.map(pin => pin.noteId.slice(4)) };
	}

	const list: { name: string; items: Item[]; single?: boolean; before: number; after: number; pins: string[]; pinsBefore?: string[] }[] = [
		{ name: 'URL が 20 件', items: notes(20), before: 21, after: 6, pins: ['n0', 'n1', 'n2', 'n3', 'n4'] },
		{ name: 'URL が 3 件', items: notes(3), before: 4, after: 4, pins: ['n0', 'n1', 'n2'] },
		{ name: '1 件だけを配列にせず入れている', items: notes(1), single: true, before: 2, after: 2, pins: ['n0'] },
		{ name: '0 件', items: [], before: 1, after: 1, pins: [] },
		{ name: '中身ごと 8 件', items: notes(8).map(item => ({ ...item, embedded: true })), before: 1, after: 1, pins: ['n0', 'n1', 'n2', 'n3', 'n4'] },
		{
			name: 'Note 以外が混ざっている', before: 11, after: 11, pins: ['n0', 'n1', 'n2', 'n3', 'n4'],
			items: [{ id: 'q', type: 'Question' }, ...notes(2), { id: 'a', type: 'Article' }, { id: 't', type: 'Tombstone' }, ...notes(5, 2)],
		},
		{
			name: 'Note が 4 件で、あとに Note 以外が続く', before: 25, after: 25, pins: ['n0', 'n1', 'n2', 'n3'],
			items: [...notes(4), ...Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, type: 'Article' }))],
		},
		{ name: '2 件目が 404 なら、全体をやめて前のピン留めを残す', items: [...notes(1), { id: 'gone', status: 404 }, ...notes(6, 1)], before: 9, after: 6, pins: ['old'] },
		{ name: '4 件目が 503 でも同じ', items: [...notes(3), { id: 'down', status: 503 }], before: 5, after: 5, pins: ['old'] },
		{ name: '同じ URL が 2 回あるときも、前と同じく全体をやめる', items: [...notes(2), ...notes(1)], before: 3, after: 3, pins: ['old'] },
		// ここだけは前と結果が違う
		{ name: '6 件目より後ろの失敗では止まらなくなる', items: [...notes(6), { id: 'gone', status: 404 }], before: 8, after: 6, pins: ['n0', 'n1', 'n2', 'n3', 'n4'], pinsBefore: ['old'] },
	];

	test.each(list)('$name', async ({ items, single, before, after, pins, pinsBefore }) => {
		const old = await run(true, items, single);
		const now = await run(false, items, single);
		expect([old.received.length, now.received.length]).toEqual([before, after]);
		expectSubset(now.received, old.received);
		expectSubsequence(now.sent, old.sent);
		expect(now.maxActive).toBeLessThanOrEqual(Math.min(5, old.maxActive));
		expect(old.pins).toEqual(pinsBefore ?? pins);
		expect(now.pins).toEqual(pins);
		if (!pinsBefore) expect(now.error).toBe(old.error);
	});

	test('応答が遅く Note 以外ばかりの相手では、30 秒で打ち切って前のピン留めを残す', async () => {
		let now = Date.now();
		const clock = vi.spyOn(Date, 'now').mockImplementation(() => now += 4000);
		try {
			const result = await run(false, Array.from({ length: 200 }, (_, i) => ({ id: `a${i}`, type: 'Article' })));
			expect(result.error).toBe('Timed out while resolving featured items');
			expect(result.pins).toEqual(['old']);
			expect(result.received.length).toBeLessThan(100);
		} finally {
			clock.mockRestore();
		}
	});
});

describe('古くなった相手の情報の、裏での更新（FI-02）', () => {
	const activity = { type: 'Unknown' } as never;
	const key = (id: string) => `stale-actor-refresh:${id}`;
	const load = async () => await db.getRepository(MiUser).findOneByOrFail({ host }) as any;
	const settle = async (inbox: ApInboxService) => {
		await new Promise(resolve => setImmediate(resolve));
		await vi.waitFor(() => expect((inbox as any).staleActorRefreshes.size).toBe(0), { timeout: 8000, interval: 5 });
	};
	/** 登録と更新で違う検査に当たり、更新だけがいつも失敗する相手 */
	const broken = () => serve({ actor: () => ({ url: 'https://other.test/@alice' }) });

	async function prepare(legacy: boolean) {
		await reset();
		const f = setup(legacy);
		const id = await register(f.person);
		await redis.del(key(id));
		const deliver = async (actor?: any) => {
			const result = await f.inbox.performActivity(actor ?? await load(), activity);
			await settle(f.inbox);
			return result;
		};
		return { ...f, id, deliver };
	}

	test('更新が失敗し続ける相手には、受信が続いても 6 時間に 1 回だけ取りに行く', async () => {
		const run = async (legacy: boolean) => {
			const f = await prepare(legacy);
			broken();
			const results = [];
			for (let i = 0; i < 5; i++) results.push(await f.deliver());
			return { ...f, received, results, stored: await storedRow() };
		};
		const old = await run(true);
		const now = await run(false);
		// 1 回の更新は、本体・フォロー・フォロワーの 3 要求
		expect([old.received.length, now.received.length]).toEqual([15, 3]);
		expectSubset(now.received, old.received);
		expect(now.results).toEqual(old.results);
		expect(now.stored).toEqual(old.stored);
		expect(now.stored!.fetched).toBe(false);

		const ttl = await redis.ttl(key(now.id));
		expect(ttl).toBeGreaterThan(6 * 60 * 60 - 60);
		expect(ttl).toBeLessThanOrEqual(6 * 60 * 60);
		// 待ち時間が過ぎたら、また 1 回だけ試す
		await redis.del(key(now.id));
		await now.deliver();
		await now.deliver();
		expect(received.length).toBe(6);
	});

	test('成功したときは前と同じ結果になり、鍵は次の 24 時間後の更新を妨げない', async () => {
		const run = async (legacy: boolean) => {
			const f = await prepare(legacy);
			serve({});
			await f.deliver();
			await f.deliver();
			return { ...f, received, stored: await storedRow() };
		};
		const old = await run(true);
		const now = await run(false);
		expect([old.received.length, now.received.length]).toEqual([6, 4]);
		expect(now.stored).toEqual(old.stored);
		expect(now.stored!.fetched).toBe(true);

		// 次に古くなるのは更新から 24 時間後で、そのとき鍵の期限（6 時間）はもう切れている
		expect(await redis.ttl(key(now.id)) * 1000).toBeLessThan(24 * HOUR);
		await db.getRepository(MiUser).update(now.id, { lastFetchedAt: new Date(Date.now() - 24 * HOUR - 1000) });
		await redis.del(key(now.id));
		await now.deliver();
		expect(received.length).toBe(8);
	});

	test('Update(Person) で新しくなった直後は、裏でもう 1 回取りに行かない', async () => {
		const run = async (legacy: boolean) => {
			const f = await prepare(legacy);
			serve({});
			const update = { type: 'Update', id: `${uri()}#update`, actor: uri(), object: actorOf({ name: 'new name' }) };
			routes['/alice'] = { body: actorOf({ name: 'new name' }) };
			const actor = await load();
			expect(await f.inbox.performActivity(actor, update as never)).toBe('ok: Person updated');
			await settle(f.inbox);
			return { ...f, received, stored: await storedRow() };
		};
		const old = await run(true);
		const now = await run(false);
		// 前は Update の 5 要求と裏の 6 要求。今は Update の 3 要求だけ
		expect([old.received.length, now.received.length]).toEqual([11, 3]);
		expectSubset(now.received, old.received);
		expect(now.stored).toEqual(old.stored);
		expect(now.stored!.row.name).toBe('new name');
		// 走らせなかったときは鍵を使わない
		expect(await redis.exists(key(now.id))).toBe(0);
	});

	test('複数のプロセスで同時に受け取っても、取りに行くのは 1 回だけ', async () => {
		const f = await prepare(false);
		const other = setup(false);
		serve({});
		const actor = await load();
		await Promise.all([f.inbox, other.inbox].flatMap(inbox => [1, 2, 3].map(() => inbox.performActivity(actor, activity))));
		await Promise.all([settle(f.inbox), settle(other.inbox)]);
		expect(received.length).toBe(4);
	});

	test('待ち時間の間も、届いた Update(Person)・Move・手動の更新は止めない', async () => {
		const f = await prepare(false);
		broken();
		await f.deliver();
		expect(await redis.exists(key(f.id))).toBe(1);

		serve({});
		received = [];
		await f.inbox.performActivity(await load(), { type: 'Update', id: `${uri()}#update`, actor: uri(), object: actorOf({ name: 'by update' }) } as never);
		expect([(await load()).name, received.length]).toEqual(['by update', 3]);

		routes['/alice'] = { body: actorOf({ name: 'by move' }) };
		await f.inbox.performActivity(await load(), { type: 'Move', id: `${uri()}#move`, actor: uri(), object: uri(), target: 'https://new.test/alice' } as never);
		expect([(await load()).name, received.length]).toEqual(['by move', 7]);

		routes['/alice'] = { body: actorOf({ name: 'by hand' }) };
		await f.person.updatePerson(uri());
		expect([(await load()).name, received.length]).toEqual(['by hand', 11]);
	});

	test('Redis や DB が使えないときは取りに行かず、受信の結果は変わらない', async () => {
		const f = await prepare(false);
		serve({});
		const expected = await setup(false).inbox.performOneActivity(await load(), activity);
		(f.inbox as any).redisClient = { set: vi.fn().mockRejectedValue(new Error('redis is down')) };
		expect(await f.deliver()).toEqual(expected);
		expect(f.logger.error).toHaveBeenLastCalledWith(new Error('redis is down'));

		const actor = await load();
		const { usersRepository } = f.inbox as any;
		(f.inbox as any).redisClient = redis;
		(f.inbox as any).usersRepository = { findOne: vi.fn().mockRejectedValue(new Error('db is down')) };
		expect(await f.deliver(actor)).toEqual(expected);
		expect(received).toEqual([]);
		expect(await redis.exists(key(f.id))).toBe(0);

		// 使えるようになったら、次の受信で更新する
		(f.inbox as any).usersRepository = usersRepository;
		await f.deliver();
		expect(received.length).toBe(4);
	});
});
