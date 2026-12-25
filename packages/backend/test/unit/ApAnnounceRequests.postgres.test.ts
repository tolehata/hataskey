/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { Agent, createServer, type Server } from 'node:http';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import { Test, type TestingModule } from '@nestjs/testing';
import { In, type DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Config } from '@/config.js';
import { ApInboxService } from '@/core/activitypub/ApInboxService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { getApId, getApType, isPost } from '@/core/activitypub/type.js';
import { CacheService } from '@/core/CacheService.js';
import { CoreModule } from '@/core/CoreModule.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { IdService } from '@/core/IdService.js';
import { RelayService } from '@/core/RelayService.js';
import { DI } from '@/di-symbols.js';
import { GlobalModule } from '@/GlobalModule.js';
import { MiNote, MiPoll, MiUser, MiUserProfile, type MiMeta } from '@/models/_.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の処理を写して、同じ相手・同じ DB で比べる。 */

const PUBLIC = 'https://www.w3.org/ns/activitystreams#Public';
const HOUR = 1000 * 60 * 60;
const ID = /\b[0-9a-z]{16}\b/g;

const host = 'remote.test';
const origin = `http://${host}`;

type Reply = { status?: number; body?: unknown };

let app: TestingModule;
let db: DataSource;
let config: Config;
let ids: IdService;
let server: Server;
let inbox: ApInboxService;
let legacyInbox: ApInboxService;
/** 投稿を組み立てた・流した・投稿者を更新した回数 */
const calls = { renderNote: 0, publishNotesStream: 0, updatePerson: 0 };
let relays: { inbox: string }[] = [];
let routes: Record<string, Reply> = {};
/** 相手に届いた要求。date は毎回変わるので除く */
let received: string[] = [];

const metaInitial = {
	federation: 'all', federationHosts: [] as string[], blockedHosts: [] as string[], silencedHosts: [] as string[], mediaSilencedHosts: [] as string[],
	sensitiveWords: [] as string[], prohibitedWords: [] as string[], policies: {}, deliverSuspendedSoftware: [],
	enableStatsForFederatedInstances: false, enableChartsForRemoteUser: false, enableChartsForFederatedInstances: false, enableFanoutTimeline: false,
} as unknown as MiMeta;
const meta = { ...metaInitial };

/** 持っている投稿でも必ず取りに行っていたころの announce の写し */
async function legacyAnnounce(this: any, actor: any, activity: any, resolver?: any) {
	this.logger.info(`Announce: ${getApId(activity)}`);
	resolver ??= this.apResolverService.createResolver();
	if (!activity.object) return 'skip: activity has no object property';
	const targetUri = getApId(activity.object);
	if (targetUri.startsWith('bear:')) return 'skip: bearcaps url not supported.';
	const target = await resolver.resolve(activity.object).catch((e: unknown) => {
		this.logger.error(`Resolution failed: ${e}`);
		throw e;
	});
	if (isPost(target)) return await this.announceNote(actor, activity, target);
	return `skip: unknown object type ${getApType(target)}`;
}

const replace = (target: object, name: string, value: unknown) => Object.defineProperty(target, name, { value, configurable: true, writable: true });

beforeAll(async () => {
	server = createServer((req, res) => {
		const { date: _date, connection: _connection, ...headers } = req.headers;
		received.push(JSON.stringify([req.method, req.url, headers]));
		const reply = routes[req.url!] ?? { status: 404 };
		res.writeHead(reply.status ?? 200, { 'content-type': 'application/activity+json' });
		res.end(JSON.stringify(reply.body ?? {}));
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as AddressInfo;

	app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] })
		.overrideProvider(DI.meta).useFactory({ factory: () => meta })
		.compile();
	await app.init();
	app.enableShutdownHooks();
	db = app.get(DI.db);
	config = app.get(DI.config);
	ids = app.get(IdService);

	// どのホストへの要求も、上の偽の相手へつなぐ
	const agent = new Agent();
	agent.createConnection = () => connect(port, '127.0.0.1');
	replace(app.get(HttpRequestService), 'getAgentByUrl', () => agent);

	inbox = app.get(ApInboxService);
	replace(app.get(ApPersonService), 'updatePerson', async () => { calls.updatePerson++; });
	const renderer = app.get(ApRendererService);
	const render = renderer.renderNote;
	replace(renderer, 'renderNote', async (note: MiNote, dive?: boolean) => { calls.renderNote++; return await render(note, dive); });
	const events = app.get(GlobalEventService);
	const publish = events.publishNotesStream;
	replace(events, 'publishNotesStream', (note: Parameters<typeof publish>[0]) => { calls.publishNotesStream++; publish(note); });
	replace(app.get(RelayService), 'getAcceptedRelays', async () => relays);

	legacyInbox = Object.assign(Object.create(ApInboxService.prototype), inbox);
	replace(legacyInbox, 'announce', legacyAnnounce);
}, 60000);

afterAll(async () => {
	await reset();
	server.closeAllConnections();
	server.close();
	await app.close();
});

async function reset() {
	const users = await db.getRepository(MiUser).find({ where: [{ host }, { usernameLower: In(['annlocal', 'annlocal2']) }], select: { id: true } });
	const userIds = users.map(user => user.id);
	if (userIds.length > 0) {
		await db.getRepository(MiNote).delete({ userId: In(userIds) });
		await db.getRepository(MiUser).delete({ id: In(userIds) });
	}
	for (const name of ['author', 'booster', 'stranger']) app.get(CacheService).uriPersonCache.delete(`${origin}/${name}`);
	for (const key of Object.keys(meta)) delete (meta as any)[key];
	Object.assign(meta, metaInitial);
	routes = {};
	received = [];
	relays = [];
	Object.assign(calls, { renderNote: 0, publishNotesStream: 0, updatePerson: 0 });
}

beforeEach(async () => { await reset(); });

const T = Date.now() - 2 * HOUR;
let users: Record<'author' | 'booster' | 'local' | 'local2', MiUser>;

async function seed() {
	const make = async (name: string, remote: boolean) => {
		const id = ids.gen();
		await db.getRepository(MiUser).insert({
			id, username: name, usernameLower: name, host: remote ? host : null, uri: remote ? `${origin}/${name}` : null,
			inbox: remote ? `${origin}/${name}/inbox` : null, followersUri: remote ? `${origin}/${name}/followers` : null, lastFetchedAt: new Date(),
		});
		await db.getRepository(MiUserProfile).insert({ userId: id });
		return await db.getRepository(MiUser).findOneByOrFail({ id });
	};
	users = { author: await make('author', true), booster: await make('booster', true), local: await make('annlocal', false), local2: await make('annlocal2', false) };
}

async function addNote(owner: keyof typeof users, patch: Partial<MiNote> = {}) {
	const user = users[owner];
	const id = ids.gen(T);
	await db.getRepository(MiNote).insert({ id, userId: user.id, userHost: user.host, text: 'hello', visibility: 'public', deliveryTargets: null, ...patch });
	return id;
}

const noteUri = (name = 'n') => `${origin}/notes/${name}`;
const noteObject = (name = 'n', patch: Record<string, unknown> = {}) => ({
	'@context': 'https://www.w3.org/ns/activitystreams', id: noteUri(name), type: 'Note', attributedTo: `${origin}/author`,
	to: [PUBLIC], cc: [], content: 'hello', published: new Date(T).toISOString(), ...patch,
});

/** 元の投稿を相手が公開し、こちらの DB にもある */
async function hold(name = 'n', patch: Partial<MiNote> = {}) {
	routes[`/notes/${name}`] = { body: noteObject(name) };
	return await addNote('author', { uri: noteUri(name), ...patch });
}

const announce = (object: unknown, patch: Record<string, unknown> = {}) => ({
	id: `${origin}/booster/a1`, type: 'Announce', actor: `${origin}/booster`, object,
	published: new Date(T + HOUR).toISOString(), to: [PUBLIC], cc: [`${origin}/author`, `${origin}/booster/followers`], ...patch,
});

/** 実行のたびに変わる ID を、元の投稿の名前に置き換える */
async function storedNotes() {
	const rows = await db.getRepository(MiNote).find({ where: { userId: In(Object.values(users).map(user => user.id)) } });
	const name = (id: string | null) => {
		if (id == null) return null;
		const row = rows.find(x => x.id === id);
		return row == null ? 'missing' : row.uri ?? 'local';
	};
	const owner = (id: string | null) => Object.entries(users).find(([, user]) => user.id === id)?.[0] ?? null;
	return rows.map(({ id: _id, threadId: _threadId, ...row }) => ({
		...row, userId: owner(row.userId), renoteId: name(row.renoteId), renoteUserId: owner(row.renoteUserId),
		replyId: name(row.replyId), replyUserId: owner(row.replyUserId), visibleUserIds: row.visibleUserIds.map(owner), mentions: row.mentions.map(owner),
	})).sort((a, b) => `${a.uri}${a.text}`.localeCompare(`${b.uri}${b.text}`));
}

type Scenario = {
	/** 相手と DB を用意し、受け取る活動を返す */
	arrange: () => Promise<unknown[]>;
	parallel?: boolean;
};

async function run(legacy: boolean, scenario: Scenario) {
	await reset();
	await seed();
	const activities = await scenario.arrange();
	const service = legacy ? legacyInbox : inbox;
	const actor = async () => await db.getRepository(MiUser).findOneByOrFail({ id: users.booster.id }) as any;
	const deliver = async (activity: any) => await service.performActivity(await actor(), activity)
		.then(result => ({ result: result?.replace(ID, 'ID') }), (err: any) => ({ error: err.id ?? err.statusCode ?? err.message.replace(ID, 'ID') }));
	const results: unknown[] = [];
	if (scenario.parallel) results.push(...await Promise.all(activities.map(deliver)));
	else for (const activity of activities) results.push(await deliver(activity));
	// 投稿のあとの処理（リノートの数など）が終わるのを待つ
	await new Promise(resolve => setTimeout(resolve, 150));
	return {
		received: received.slice(), results, notes: await storedNotes(), rendered: calls.renderNote,
		published: calls.publishNotesStream, refreshed: calls.updatePerson,
	};
}

/** 新しい要求が、順番も中身も、前の要求の並びの一部であること */
function expectSubsequence(after: string[], before: string[]) {
	let at = 0;
	for (const line of after) {
		at = before.indexOf(line, at) + 1;
		expect(at, `${line} in ${before.join(' ')}`).toBeGreaterThan(0);
	}
}

async function compare(scenario: Scenario, requests: [number, number]) {
	const old = await run(true, scenario);
	const now = await run(false, scenario);
	expect([old.received.length, now.received.length]).toEqual(requests);
	expectSubsequence(now.received, old.received);
	const { received: _a, rendered: _b, ...oldRest } = old;
	const { received: _c, rendered: _d, ...nowRest } = now;
	expect(nowRest).toEqual(oldRest);
	return { old, now };
}

const renotes = (result: Awaited<ReturnType<typeof run>>) => result.notes.filter(note => note.userId === 'booster');

describe('持っている投稿へのリノートでは、元のサーバーへ取りに行かない', () => {
	test('リノートの行は前と同じ', async () => {
		const { now } = await compare({ arrange: async () => { await hold(); return [announce(noteUri())]; } }, [1, 0]);
		expect(now.results).toEqual([{ result: undefined }]);
		expect(renotes(now)).toMatchObject([{ uri: `${origin}/booster/a1`, renoteId: noteUri(), visibility: 'public', text: null }]);
	});

	test.each([
		['引用', { renoteId: 'x', text: 'quote' }], ['投票', { text: null, hasPoll: true }], ['ホームの投稿', { visibility: 'home' as const }],
	])('%s', async (_, patch) => {
		const { now } = await compare({ arrange: async () => { await hold('n', patch); return [announce(noteUri())]; } }, [1, 0]);
		expect(renotes(now)).toHaveLength(1);
	});

	test.each([
		['フォロワー限定', { to: [`${origin}/booster/followers`], cc: [`${origin}/author`] }],
		['ホーム', { to: [`${origin}/booster/followers`], cc: ['as:Public'] }],
		['宛先なし', { to: undefined, cc: undefined }],
		['配列でない宛先', { to: PUBLIC, cc: undefined }],
	])('活動の公開範囲：%s', async (_, patch) => {
		await compare({ arrange: async () => { await hold(); return [announce(noteUri(), patch)]; } }, [1, 0]);
	});

	test('同じ活動が続けて届いても、同時に届いても、リノートは 1 件', async () => {
		const arrange = async () => { await hold(); return [1, 2, 3].map(() => announce(noteUri())); };
		expect(renotes((await compare({ arrange }, [3, 0])).now)).toHaveLength(1);
		expect(renotes((await compare({ arrange, parallel: true }, [3, 0])).now)).toHaveLength(1);
	});

	test('元の投稿より前の時刻のリノートは弾く', async () => {
		const { now } = await compare({ arrange: async () => { await hold(); return [announce(noteUri(), { published: new Date(T - HOUR).toISOString() })]; } }, [1, 0]);
		expect(now.results).toEqual([{ result: 'skip: malformed createdAt' }]);
	});

	test('見えない投稿は弾く', async () => {
		const { now } = await compare({ arrange: async () => { await hold('n', { visibility: 'specified' }); return [announce(noteUri())]; } }, [1, 0]);
		expect(now.results).toEqual([{ result: 'skip: invalid actor for this activity' }]);
	});

	test('ほかの人のフォロワー限定の投稿は、作るときに断られる', async () => {
		const { now } = await compare({ arrange: async () => { await hold('n', { visibility: 'followers' }); return [announce(noteUri())]; } }, [1, 0]);
		expect(now.results).toEqual([{ error: 'Renote target is not public or home' }]);
	});

	test('リレーから届いたときは、何も作らず、流さない', async () => {
		const { now } = await compare({ arrange: async () => { relays = [{ inbox: `${origin}/booster/inbox` }]; await hold(); return [announce(noteUri())]; } }, [1, 0]);
		expect([renotes(now).length, now.published]).toEqual([0, 0]);
	});
});

describe('ローカルの投稿', () => {
	const local = (patch: Partial<MiNote> = {}, rest = '', type = 'notes') => ({
		arrange: async () => {
			const id = await addNote('local', patch);
			if (patch.hasPoll) await db.getRepository(MiPoll).insert({ noteId: id, choices: ['a', 'b'], votes: [0, 0], multiple: false, noteVisibility: 'public', userId: users.local.id, userHost: null });
			return [announce(`${config.url}/${type}/${id}${rest}`, { cc: [] })];
		},
	});

	test('/notes/:id では、投稿を組み立てずにリノートを作る', async () => {
		const { old, now } = await compare(local(), [0, 0]);
		expect([old.rendered, now.rendered]).toEqual([1, 0]);
		expect(renotes(now)).toMatchObject([{ renoteId: 'local', renoteUserId: 'local' }]);
	});

	test.each([
		['localOnly', { localOnly: true }], ['フォロワー限定', { visibility: 'followers' as const }], ['ダイレクト', { visibility: 'specified' as const }],
	])('%s は弾く', async (_, patch) => {
		const { now } = await compare(local(patch), [0, 0]);
		expect(now.results).toEqual([{ result: 'skip: invalid actor for this activity' }]);
	});

	test.each([
		['/notes/:id/activity', '/activity', 'notes', 'skip: unknown object type Create'],
		['/notes/:id/', '/', 'notes', undefined],
		['/notes/:id?a=1', '?a=1', 'notes', undefined],
		['/questions/:id', '', 'questions', 'Ignored announce target http://cherrypick.local/questions/ID - 400'],
	])('%s は、組み立てる元の流れのまま', async (_, rest, type, result) => {
		const { old, now } = await compare(local({ hasPoll: true }, rest, type), [0, 0]);
		expect(now.rendered).toBe(old.rendered);
		if (type === 'notes') expect(now.rendered).toBeGreaterThan(0);
		expect(now.results).toEqual([{ result }]);
	});

	test('無い投稿とユーザーの URL は、前と同じ', async () => {
		await compare({ arrange: async () => [announce(`${config.url}/notes/nothing`), announce(`${config.url}/users/${users.local.id}`)] }, [0, 0]);
	});

	test('リモートの投稿の ID をローカルの URL にしたものは、元の流れのまま', async () => {
		const { old, now } = await compare({ arrange: async () => [announce(`${config.url}/notes/${await hold()}`)] }, [0, 0]);
		expect([old.rendered, now.rendered]).toEqual([1, 1]);
	});
});

describe('当てはまらないときは、元の流れのまま', () => {
	const same = async (arrange: Scenario['arrange'], requests: number) => (await compare({ arrange }, [requests, requests])).now;

	test('持っていない投稿', async () => {
		const now = await same(async () => { routes['/notes/n'] = { body: noteObject() }; return [announce(noteUri())]; }, 2);
		expect(renotes(now)).toHaveLength(1);
	});

	test.each([404, 410, 429, 503])('持っていない投稿が %d なら、再試行に回す', async status => {
		const now = await same(async () => { routes['/notes/n'] = { status }; return [announce(noteUri())]; }, 1);
		expect(now.results).toEqual([{ error: status }]);
	});

	test('URL がリノートの活動を指すときは弾く', async () => {
		const now = await same(async () => {
			const id = await hold();
			const uri = `${origin}/author/a9`;
			routes['/author/a9'] = { body: { '@context': 'https://www.w3.org/ns/activitystreams', id: uri, type: 'Announce', object: noteUri() } };
			await addNote('author', { uri, text: null, renoteId: id });
			return [announce(uri)];
		}, 1);
		expect(now.results).toEqual([{ result: 'skip: unknown object type Announce' }]);
	});

	test.each([
		['ブロックしたサーバー', { blockedHosts: [host] }], ['連合しない設定', { federation: 'none' }],
		['許可リストに無いサーバー', { federation: 'specified', federationHosts: ['other.test'] }],
	])('%s は、持っていても弾く', async (_, patch) => {
		const now = await same(async () => { await hold(); Object.assign(meta, patch); return [announce(noteUri())]; }, 0);
		expect(now.results).toEqual([{ error: '09d79f9e-64f1-4316-9cfa-e75c4d091574' }]);
	});

	test('許可リストに自分のサーバーが無いとき、ローカルの投稿へのリノートの結果も前と同じ', async () => {
		const now = await same(async () => { Object.assign(meta, { federation: 'specified', federationHosts: [host] }); return [announce(`${config.url}/notes/${await addNote('local')}`)]; }, 0);
		expect(now.results).toEqual([{ result: expect.stringContaining('451') }]);
		expect(renotes(now)).toHaveLength(0);
	});

	test('許可リストに載っているサーバーなら、取りに行かない', async () => {
		await compare({ arrange: async () => { await hold(); Object.assign(meta, { federation: 'specified', federationHosts: [host] }); return [announce(noteUri())]; } }, [1, 0]);
	});

	test('#・bear:・URL でない文字列・空・埋め込み', async () => {
		await same(async () => {
			await hold();
			return [`${noteUri()}#a`, `bear:?u=${noteUri()}`, 'nothing', '', noteObject()].map((object, i) => announce(object, { id: `${origin}/booster/b${i}` }));
		}, 0);
	});

	test('リレーから届いた、持っていない投稿', async () => {
		const now = await same(async () => { relays = [{ inbox: `${origin}/booster/inbox` }]; routes['/notes/n'] = { body: noteObject() }; return [announce(noteUri())]; }, 2);
		expect([renotes(now).length, now.published]).toEqual([0, 1]);
	});

	test('宛先に知らない人がいる', async () => {
		const arrange = (status: number) => async () => {
			await hold();
			routes['/notes/n'] = { status, body: noteObject() };
			return [announce(noteUri(), { cc: [`${origin}/stranger`] })];
		};
		await same(arrange(200), 2);
		// 元の投稿が取れないとき、知らない人への新しい要求を出さない
		await same(arrange(404), 1);
	});

	test('宛先の形がおかしい', async () => {
		await same(async () => { await hold(); return [announce(noteUri(), { cc: [{}] }), announce(noteUri(), { id: `${origin}/booster/a2`, cc: [null] })]; }, 2);
	});

	test.each([[['http://x.invalid/\u0000']], [['\u0000']]])('宛先に DB で引けない文字列がある（%j）', async cc => {
		await same(async () => { await hold(); return [announce(noteUri(), { cc })]; }, 1);
	});

	test('投稿者の情報が古いときは、更新が始まる条件も前と同じ', async () => {
		const arrange = (status: number) => async () => {
			await hold();
			routes['/notes/n'] = { status, body: noteObject() };
			await db.getRepository(MiUser).update(users.booster.id, { lastFetchedAt: new Date(Date.now() - 25 * HOUR) });
			return [announce(noteUri())];
		};
		expect((await same(arrange(200), 1)).refreshed).toBe(1);
		expect((await same(arrange(404), 1)).refreshed).toBe(0);
	});

	test('まとめて届いた活動では、取得済みの URL の記録を変えない', async () => {
		const now = await same(async () => {
			await hold();
			return [{ id: `${origin}/booster/c`, type: 'Collection', items: [
				announce(noteUri()), announce(noteUri(), { id: `${origin}/booster/a2` }),
				{ id: `${origin}/booster/c1`, type: 'Create', actor: `${origin}/booster`, object: noteUri() },
			] }];
		}, 1);
		expect(renotes(now)).toHaveLength(1);
	});
});

test.each([404, 410, 503])('前と違う点：持っている投稿の元のサーバーが %d を返しても、リノートとして通る', async status => {
	const scenario = { arrange: async () => { await hold(); routes['/notes/n'] = { status }; return [announce(noteUri())]; } };
	const old = await run(true, scenario);
	const now = await run(false, scenario);
	expect([old.received.length, now.received.length]).toEqual([1, 0]);
	expect([old.results, renotes(old).length]).toEqual([[{ error: status }], 0]);
	expect([now.results, renotes(now).length]).toEqual([[{ result: undefined }], 1]);
});
