/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { connect, createServer, type AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as Bull from 'bullmq';
import * as Redis from 'ioredis';
import { In, IsNull, Not, type DataSource } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiFollowing, MiUser } from '@/models/_.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { UserSuspendService } from '@/core/UserSuspendService.js';
import { DeleteAccountService } from '@/core/DeleteAccountService.js';
import { QueueService } from '@/core/QueueService.js';
import { baseQueueOptions, QUEUE } from '@/queue/const.js';

// 宛先の重複を SQL で消す版が、行を全部読んで JS で消していた版と、同じ宛先・同じジョブになることを、本物の DB と Redis で確かめる。
const PREFIX = 'adr';
const REMOTES = 60;
type Targets = { mode: 'include' | 'exclude'; hosts: string[] } | null;
type Direct = { inbox: string | null; sharedInbox: string | null };
type Recipes = { followers?: boolean; selective?: { targets?: Targets }; direct?: Direct[] };

let db: DataSource;

beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
	await clearUsers();
	const user = (name: string, host: string | null) => ({ id: PREFIX + name, username: PREFIX + name, usernameLower: PREFIX + name, host });
	await db.getRepository(MiUser).insert([
		user('alice', null), user('bob', null), user('carol', null),
		...Array.from({ length: REMOTES }, (_, i) => user(`r${i}`, i % 10 === 0 ? null : `h${i % 7}.example`)),
	]);
}, 60000);
afterAll(async () => {
	await clearUsers();
	await db?.destroy();
});
beforeEach(() => clearFollowings());
afterEach(() => vi.useRealTimers());

const followings = () => db.getRepository(MiFollowing);
const clearUsers = () => db.getRepository(MiUser).createQueryBuilder().delete().where('id LIKE :id', { id: `${PREFIX}%` }).execute();
const clearFollowings = () => followings().createQueryBuilder().delete().where('id LIKE :id', { id: `${PREFIX}%` }).execute();

/** 同じ種なら同じ並びになる乱数 */
function createRandom(seed: number) {
	let a = seed;
	const next = () => {
		a = (a + 0x6D2B79F5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const int = (n: number) => Math.floor(next() * n);
	return { next, int, pick: <T>(values: T[]) => values[int(values.length)] };
}

type Random = ReturnType<typeof createRandom>;

/** sharedInbox あり・無し・両方 null・片側だけ・同じ URL が両方の役・大文字違い・空文字の混ざった宛先 */
function randomInboxes(random: Random, host: string): Direct {
	const shared = `https://${host}/inbox`;
	const personal = `https://${host}/users/${random.int(4)}/inbox`;
	return random.pick<Direct>([
		{ inbox: personal, sharedInbox: shared },
		{ inbox: personal, sharedInbox: shared },
		{ inbox: personal, sharedInbox: null },
		{ inbox: shared, sharedInbox: null },
		{ inbox: null, sharedInbox: shared },
		{ inbox: shared, sharedInbox: shared },
		{ inbox: personal, sharedInbox: personal },
		{ inbox: personal, sharedInbox: `https://${host}/Inbox` },
		{ inbox: null, sharedInbox: null },
		...(random.int(6) === 0 ? [{ inbox: personal, sharedInbox: '' }] : []),
	]);
}

function randomFollowings(random: Random): Partial<MiFollowing>[] {
	const none = { inbox: null, sharedInbox: null };
	const local = ['alice', 'bob', 'carol'];
	const rows = new Map<string, Partial<MiFollowing>>();
	for (let i = random.int(90); i > 0; i--) {
		const n = random.int(REMOTES);
		const remote = { id: `r${n}`, host: n % 10 === 0 ? null : `h${n % 7}.example` };
		const remoteInboxes = remote.host == null ? none : randomInboxes(random, remote.host);
		const mine = { id: random.pick(local), host: null };
		const kind = random.int(10);
		// ローカルからリモートへ・リモートからローカルへ・どちらにも宛先のある行（follower 側を優先する）
		const [follower, followee] = kind < 2 ? [mine, remote] : [remote, mine];
		const [followerInboxes, followeeInboxes] = kind < 2 ? [none, remoteInboxes] : [remoteInboxes, kind === 9 ? randomInboxes(random, 'other.example') : none];
		rows.set(`${follower.id}>${followee.id}`, {
			id: `${PREFIX}f${String(random.int(1e9)).padStart(9, '0')}${rows.size}`,
			followerId: PREFIX + follower.id, followeeId: PREFIX + followee.id,
			followerHost: follower.host, followerInbox: followerInboxes.inbox, followerSharedInbox: followerInboxes.sharedInbox,
			followeeHost: followee.host, followeeInbox: followeeInboxes.inbox, followeeSharedInbox: followeeInboxes.sharedInbox,
		});
	}
	return [...rows.values()];
}

/** 直す前の DeliverManager.execute の写し。「最後の行」は順番が決まっていないので、並びを差し替えられるようにする */
async function oldInboxes(actorId: string, recipes: Recipes, arrange: (rows: MiFollowing[]) => MiFollowing[]) {
	const inboxes = new Map<string, boolean>();
	let skipped = 0;
	let where: Record<string, unknown> | null = null;
	if (recipes.selective) {
		where = { followeeId: actorId, followerHost: Not(IsNull()) };
		const targets = recipes.selective.targets;
		if (targets) {
			if (targets.mode === 'include') where.followerHost = In(targets.hosts);
			else if (targets.mode === 'exclude') where.followerHost = Not(In(targets.hosts));
		}
	} else if (recipes.followers) {
		where = { followeeId: actorId, followerHost: Not(IsNull()) };
	}
	if (where) {
		for (const following of arrange(await followings().find({ where, select: { followerSharedInbox: true, followerInbox: true } }))) {
			const inbox = following.followerSharedInbox ?? following.followerInbox;
			if (inbox === null) {
				skipped++;
				continue;
			}
			inboxes.set(inbox, following.followerSharedInbox != null);
		}
	}
	for (const to of recipes.direct ?? []) {
		if (to.sharedInbox !== null && inboxes.has(to.sharedInbox)) continue;
		if (to.inbox === null) continue;
		inboxes.set(to.inbox, false);
	}
	return { inboxes, skipped };
}

/** 直す前の凍結・凍結解除・削除の、宛先集めの写し */
async function oldKnownSharedInboxes() {
	const queue: string[] = [];
	const rows = await followings().find({
		where: [{ followerSharedInbox: Not(IsNull()) }, { followeeSharedInbox: Not(IsNull()) }],
		select: { followerSharedInbox: true, followeeSharedInbox: true },
	});
	for (const inbox of rows.map(x => x.followerSharedInbox ?? x.followeeSharedInbox)) {
		if (inbox != null && !queue.includes(inbox)) queue.push(inbox);
	}
	return queue;
}

function createManager(queue: { deliverMany: unknown }) {
	const warn = vi.fn();
	const error = vi.fn();
	const logger = { warn, error, createSubLogger: () => logger };
	const service = new ApDeliverManagerService(followings() as never, {} as never, queue as never, { getLogger: () => logger } as never);
	return { service, warn, error };
}

/** 流れた問い合わせの数と、DB から返った行の数 */
async function countQueries(run: () => Promise<unknown>) {
	const spy = vi.spyOn(PostgresQueryRunner.prototype, 'query');
	await run();
	const results = await Promise.all(spy.mock.results.map(result => result.value));
	spy.mockRestore();
	return { queries: results.length, rows: results.reduce((sum, result) => sum + (Array.isArray(result) ? result : result.records).length, 0) };
}

const activity = { type: 'Create', id: 'https://local.example/activity' } as never;

describe('フォロワーへの宛先', () => {
	test('乱数のフォローと宛先の組で、直す前と同じ宛先・同じ印になる', async () => {
		let compared = 0;
		let mixed = 0;
		let nonEmpty = 0;
		let withoutInbox = 0;
		for (let seed = 1; seed <= 40; seed++) {
			const random = createRandom(seed);
			await clearFollowings();
			const rows = randomFollowings(random);
			if (rows.length > 0) await followings().insert(rows as never);

			withoutInbox += rows.filter(row => row.followerHost != null && row.followerSharedInbox == null && row.followerInbox == null).length;

			const hosts = () => Array.from({ length: 7 }, (_, i) => `h${i}.example`).filter(() => random.int(2) === 0);
			const direct = () => Array.from({ length: random.int(6) }, () => randomInboxes(random, `h${random.int(9)}.example`));
			const cases: Recipes[] = [
				{ followers: true },
				{ followers: true, direct: direct() },
				{ direct: direct() },
				{},
				{ selective: {} },
				{ selective: { targets: null }, direct: direct() },
				{ selective: { targets: { mode: 'include', hosts: [] } } },
				{ selective: { targets: { mode: 'include', hosts: [] } }, direct: direct() },
				{ selective: { targets: { mode: 'exclude', hosts: [] } }, direct: direct() },
				{ selective: { targets: { mode: 'include', hosts: hosts() } } },
				{ selective: { targets: { mode: 'include', hosts: hosts() } }, direct: direct(), followers: true },
				{ selective: { targets: { mode: 'exclude', hosts: hosts() } } },
				{ selective: { targets: { mode: 'exclude', hosts: hosts() } }, direct: direct(), followers: true },
				{ selective: { targets: { mode: 'include', hosts: ['nowhere.example'] } } },
				{ selective: { targets: { mode: 'exclude', hosts: ['nowhere.example'] } } },
			];
			for (const recipes of cases) {
				const actorId = PREFIX + random.pick(['alice', 'bob', 'carol']);
				const old = await oldInboxes(actorId, recipes, found => found);
				const reversed = await oldInboxes(actorId, recipes, found => found.reverse());

				const deliverMany = vi.fn();
				const { service, warn } = createManager({ deliverMany });
				const manager = service.createDeliverManager({ id: actorId, host: null }, activity);
				for (const to of recipes.direct ?? []) manager.addDirectRecipe(to as never);
				if (recipes.followers) manager.addFollowersRecipe();
				if (recipes.selective) manager.addSelectiveFollowersRecipe(recipes.selective.targets);
				await manager.execute();

				expect(deliverMany).toHaveBeenCalledTimes(1);
				const [user, content, inboxes] = deliverMany.mock.calls[0] as [unknown, unknown, Map<string, boolean>];
				expect(user).toEqual({ id: actorId });
				expect(content).toBe(activity);
				expect([...inboxes.keys()].sort()).toEqual([...old.inboxes.keys()].sort());
				for (const [inbox, isShared] of inboxes) {
					// 並びで変わりえた宛先（同じ URL が sharedInbox でも個別の inbox でもある）は、いつも sharedInbox の側になる
					const settled = old.inboxes.get(inbox) === reversed.inboxes.get(inbox);
					if (!settled) mixed++;
					expect(isShared).toBe(settled ? old.inboxes.get(inbox) : true);
				}
				// 宛先の無い行は find が返さないので、前の版の警告は一度も出ていない。今の版も黙って飛ばす
				expect(old.skipped).toBe(0);
				expect(warn).not.toHaveBeenCalled();
				compared++;
				if (inboxes.size > 0) nonEmpty++;
			}
		}
		expect(compared).toBe(600);
		// 空どうしの比べや、混在の無い組ばかりになっていないこと
		expect(nonEmpty).toBeGreaterThan(300);
		expect(mixed).toBeGreaterThan(20);
		expect(withoutInbox).toBeGreaterThan(20);
	}, 200000);

	test('空の hosts は、include なら 0 件、exclude なら全件', async () => {
		await followings().insert(manyFollowings(30));
		for (const [mode, expected] of [['include', 0], ['exclude', 7]] as const) {
			const deliverMany = vi.fn();
			const manager = createManager({ deliverMany }).service.createDeliverManager({ id: `${PREFIX}alice`, host: null }, activity);
			manager.addSelectiveFollowersRecipe({ mode, hosts: [] });
			await manager.execute();
			expect(deliverMany.mock.calls[0][2].size).toBe(expected);
		}
	});

	test('問い合わせは 1 回のままで、読む行は宛先の数だけになり、フォローの古い順に並ぶ', async () => {
		await followings().insert(manyFollowings(REMOTES).reverse());
		const old = await countQueries(() => oldInboxes(`${PREFIX}alice`, { followers: true }, found => found));
		const deliverMany = vi.fn();
		const { service } = createManager({ deliverMany });
		const now = await countQueries(() => service.deliverToFollowers({ id: `${PREFIX}alice`, host: null }, activity));
		expect(old).toEqual({ queries: 1, rows: REMOTES });
		expect(now).toEqual({ queries: 1, rows: 7 });
		expect([...deliverMany.mock.calls[0][2].keys()]).toEqual(Array.from({ length: 7 }, (_, i) => `https://h${i}.example/inbox`));
	});
});

/** 7 つのサーバーに散らばる、alice へのフォロー */
const manyFollowings = (count: number) => Array.from({ length: count }, (_, i) => ({
	id: `${PREFIX}f${String(i).padStart(6, '0')}`, followerId: `${PREFIX}r${i}`, followeeId: `${PREFIX}alice`,
	followerHost: `h${i % 7}.example`, followerInbox: `https://h${i % 7}.example/users/${i}/inbox`, followerSharedInbox: `https://h${i % 7}.example/inbox`,
}));

describe('知り得る全 sharedInbox', () => {
	const LOCAL_URL = 'https://local.example';
	const alice = { id: `${PREFIX}alice`, host: null, username: 'alice', token: 'must-not-be-queued' };
	const uri = `${LOCAL_URL}/users/${alice.id}`;
	const renderer = {
		addContext: (x: object) => ({ '@context': 'https://www.w3.org/ns/activitystreams', id: `${LOCAL_URL}/fixed`, ...x }),
		renderDelete: (object: unknown) => ({ type: 'Delete', actor: uri, object, published: new Date().toISOString() }),
		renderUndo: (object: unknown) => ({ type: 'Undo', actor: uri, object, published: new Date().toISOString() }),
	};
	const userEntityService = { isLocalUser: (user: { host: string | null }) => user.host == null, genLocalUserUri: () => uri };

	function createServices(queue: object) {
		const { service: manager, error } = createManager(queue as never);
		const users = { update: vi.fn(async () => {}), findOneByOrFail: async () => alice };
		const events = { publishInternalEvent: vi.fn() };
		const suspend = new UserSuspendService(
			users as never, followings() as never, { delete: vi.fn() } as never, userEntityService as never, queue as never,
			events as never, renderer as never, { log: vi.fn() } as never, manager,
		);
		const deletion = new DeleteAccountService(
			{ rootUserId: 'root' } as never, users as never, manager, userEntityService as never, renderer as never, queue as never, events as never,
			{} as never, {} as never, { cleanup: async () => {} } as never, { unlink: async () => {} } as never, { getLogger: () => ({ error: vi.fn() }) } as never,
		);
		return {
			error, events,
			postSuspend: () => (suspend as unknown as { postSuspend(user: object): Promise<void> }).postSuspend(alice),
			postUnsuspend: () => (suspend as unknown as { postUnsuspend(user: object): Promise<void> }).postUnsuspend(alice),
			suspend: () => suspend.suspend(alice as never, alice as never),
			deleteAccount: () => deletion.deleteAccount(alice),
		};
	}

	/** 1 行ごとに別の sharedInbox を持つフォローを、足りない人の数は followee を変えて入れる */
	async function insertDistinct(count: number) {
		const locals = ['alice', 'bob', 'carol', ...Array.from({ length: REMOTES }, (_, i) => `r${i}`)];
		await followings().insert(Array.from({ length: count }, (_, i) => ({
			id: `${PREFIX}f${String(i).padStart(6, '0')}`, followerId: `${PREFIX}r${i % REMOTES}`, followeeId: PREFIX + locals[Math.floor(i / REMOTES)],
			// URL の順とフォローの順を違える
			followerHost: 's.example', followerSharedInbox: `https://s${(i * 7919) % 10007}.example/inbox`,
		})));
	}

	test('乱数のフォローで、凍結・凍結解除・削除のどれも、直す前と同じ宛先に 1 通ずつ積む', async () => {
		let total = 0;
		for (let seed = 101; seed <= 200; seed++) {
			await clearFollowings();
			const rows = randomFollowings(createRandom(seed));
			if (rows.length > 0) await followings().insert(rows as never);
			const old = await oldKnownSharedInboxes();
			total += old.length;
			for (const run of ['postSuspend', 'postUnsuspend', 'deleteAccount'] as const) {
				const deliver = vi.fn(async (_user: object, _content: object, _to: string, _isSharedInbox: boolean) => {});
				await createServices({ deliver, createDeleteAccountJob: vi.fn() })[run]();
				expect(deliver.mock.calls.map(call => call[2]).sort()).toEqual([...old].sort());
				for (const [user, , , isShared] of deliver.mock.calls) {
					expect(user).toEqual({ id: alice.id });
					expect(isShared).toBe(true);
				}
			}
		}
		expect(total).toBeGreaterThan(500);
	}, 200000);

	test('問い合わせは 1 回のままで、読む行は宛先の数だけになる', async () => {
		await followings().insert(manyFollowings(REMOTES));
		const deliver = vi.fn(async () => {});
		const old = await countQueries(oldKnownSharedInboxes);
		const now = await countQueries(createServices({ deliver }).postSuspend);
		expect(old.queries).toBe(1);
		expect(now.queries).toBe(1);
		// ほかの試しの行が残っていても、alice の 60 行ぶんは 7 行に減る
		expect(old.rows - now.rows).toBeGreaterThanOrEqual(REMOTES - 7);
	});

	test('一部を積めなくても残りを積み、失敗をまとめて 1 回記録し、続きの処理は止めない', async () => {
		await insertDistinct(1000);
		const old = await oldKnownSharedInboxes();
		const failure = new Error('redis is down');
		const deliver = vi.fn(async (_user: object, _content: object, _to: string) => {});
		deliver.mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure);
		const createUnfollowJob = vi.fn();
		const { suspend, error } = createServices({ deliver, createUnfollowJob });
		await suspend();
		await vi.waitFor(() => expect(createUnfollowJob).toHaveBeenCalledTimes(1));

		expect(deliver.mock.calls.map(call => call[2]).sort()).toEqual([...old].sort());
		await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
		expect(error.mock.calls[0][0]).toMatchObject({
			eventName: 'deliver.known-shared-inboxes.enqueue-failed', attributes: { count: 2, total: old.length }, error: failure,
		});
	});

	test('宛先を読めないときは記録し、削除では今までどおり例外にして削除のジョブを積まない', async () => {
		const deliver = vi.fn(async () => {});
		const createDeleteAccountJob = vi.fn();
		const createUnfollowJob = vi.fn();
		const services = createServices({ deliver, createDeleteAccountJob, createUnfollowJob });
		const query = vi.spyOn(PostgresQueryRunner.prototype, 'query').mockRejectedValueOnce(new Error('db is down'));
		await expect(services.deleteAccount()).rejects.toThrow('db is down');
		expect(createDeleteAccountJob).not.toHaveBeenCalled();
		expect(services.error).toHaveBeenCalledTimes(1);

		// 凍結では例外を呼び出し元へ伝えず、フォローの解除へ進む
		query.mockRejectedValueOnce(new Error('db is down'));
		await services.suspend();
		await vi.waitFor(() => expect(createUnfollowJob).toHaveBeenCalledTimes(1));
		expect(services.error).toHaveBeenCalledTimes(2);
		expect(deliver).not.toHaveBeenCalled();
	});

	test('キューへの書き込みが終わらなくても、削除と凍結の続きは待たない', async () => {
		await insertDistinct(400);
		const deliver = vi.fn(() => new Promise(() => {}));
		const createDeleteAccountJob = vi.fn();
		const { deleteAccount, postSuspend, events } = createServices({ deliver, createDeleteAccountJob });
		await deleteAccount();
		expect(deliver.mock.calls.length).toBeGreaterThanOrEqual(400);
		expect(createDeleteAccountJob).toHaveBeenCalledTimes(1);
		expect(deliver.mock.invocationCallOrder.every(order => order < createDeleteAccountJob.mock.invocationCallOrder[0])).toBe(true);
		expect(events.publishInternalEvent).toHaveBeenCalledWith('userChangeDeletedState', { id: alice.id, isDeleted: true });
		await postSuspend();
	});

	describe('本物の BullMQ', () => {
		const config = loadConfig();
		let redis: Redis.Redis;
		let watcher: Redis.Redis;
		let prefixes: string[];
		let queues: Bull.Queue[];

		beforeEach(() => {
			prefixes = [];
			queues = [];
			// 本番と同じく、どのキューも 1 本の接続を使う
			redis = new Redis.Redis({ ...config.redisForJobQueue, keyPrefix: undefined, maxRetriesPerRequest: null });
			watcher = new Redis.Redis({ ...config.redisForJobQueue, keyPrefix: undefined });
		});
		afterEach(async () => {
			for (const queue of queues) await queue.close();
			for (const prefix of prefixes) {
				const keys = await watcher.keys(`${prefix}:*`);
				if (keys.length > 0) await watcher.del(...keys);
			}
			redis.disconnect();
			watcher.disconnect();
		});

		function createQueueService() {
			const prefix = `test-${randomUUID()}`;
			prefixes.push(prefix);
			const own = { ...config, redisForJobQueue: { ...config.redisForJobQueue, prefix } };
			const create = (name: typeof QUEUE[keyof typeof QUEUE]) => {
				const queue = new Bull.Queue(name, baseQueueOptions(own, name, redis));
				queues.push(queue);
				return queue;
			};
			const service = Object.setPrototypeOf({
				config: own, deliverQueue: create(QUEUE.DELIVER), dbQueue: create(QUEUE.DB), relationshipQueue: create(QUEUE.RELATIONSHIP),
			}, QueueService.prototype) as QueueService;
			return { service, prefix };
		}

		/** Redis に入った待ち行列とジョブを、全部の項目のまま読む */
		async function dump(service: QueueService, prefix: string) {
			const queue = service.deliverQueue;
			const base = `${prefix}:queue:deliver:deliver`;
			const ids = (await watcher.lrange(`${base}:wait`, 0, -1)).reverse();
			const jobs = await Promise.all(ids.map(id => watcher.hgetall(`${base}:${id}`)));
			const keys = (await watcher.keys(`${base}*`)).map(key => key.slice(base.length)).filter(key => !/^:\d+$/.test(key)).sort();
			return { ids, jobs, keys, counts: await queue.getJobCounts() };
		}

		const byInbox = (jobs: Record<string, string>[]) => new Map(jobs.map(job => [JSON.parse(job.data).to as string, job]));

		test('deliver で 1 件ずつ積んだジョブと、全部の項目が同じ', async () => {
			await insertDistinct(700);
			// published と timestamp も比べられるよう、時計だけを止める
			vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T00:00:00Z') });
			for (const run of ['postSuspend', 'postUnsuspend', 'deleteAccount'] as const) {
				const before = createQueueService();
				const inboxes = await oldKnownSharedInboxes();
				const deletion = renderer.renderDelete(uri);
				const content = renderer.addContext(run === 'postUnsuspend' ? renderer.renderUndo(deletion) : deletion);
				await Promise.all(inboxes.map(inbox => before.service.deliver(alice, content as never, inbox, true)));
				const old = await dump(before.service, before.prefix);

				const after = createQueueService();
				await createServices(after.service)[run]();
				await vi.waitFor(async () => expect(await after.service.deliverQueue.getWaitingCount()).toBe(inboxes.length));
				const now = await dump(after.service, after.prefix);

				expect(inboxes.length).toBeGreaterThanOrEqual(700);
				expect(now.ids).toEqual(old.ids);
				expect(now.keys).toEqual(old.keys);
				expect(now.counts).toEqual(old.counts);
				expect(byInbox(now.jobs)).toEqual(byInbox(old.jobs));
				expect(Object.keys(now.jobs[0]).sort()).toEqual(expect.arrayContaining(['data', 'name', 'opts', 'timestamp']));
				expect(JSON.stringify(now.jobs)).not.toContain(alice.token);
				// フォローの古い順に入る
				const mine = now.jobs.map(job => JSON.parse(job.data).to as string).filter(inbox => /^https:\/\/s\d+\.example\/inbox$/.test(inbox));
				expect(mine).toEqual(Array.from({ length: 700 }, (_, i) => `https://s${(i * 7919) % 10007}.example/inbox`));
			}
		});

		test('積んでいる途中で Redis の接続が切れても、つなぎ直したあとに全部の宛先へ積まれる', async () => {
			await insertDistinct(700);
			const { host, port } = redis.options;
			// 本物の Redis の手前に中継を置き、1 回だけ、途中まで送った所で切る
			let sent = 0;
			let cut = false;
			const relay = createServer(client => {
				const upstream = connect(port!, host!);
				client.on('data', chunk => {
					sent += chunk.length;
					if (!cut && armed && sent > 200000) {
						cut = true;
						client.destroy();
						upstream.destroy();
					} else {
						upstream.write(chunk);
					}
				});
				upstream.on('data', chunk => client.write(chunk));
				for (const [from, to] of [[client, upstream], [upstream, client]]) {
					from.on('error', () => {});
					from.on('close', () => to.destroy());
				}
			});
			let armed = false;
			await new Promise<void>(resolve => relay.listen(0, '127.0.0.1', resolve));
			const direct = redis;
			redis = new Redis.Redis({ ...direct.options, host: '127.0.0.1', port: (relay.address() as AddressInfo).port });
			redis.on('error', () => {});
			direct.disconnect();
			try {
				const { service, prefix } = createQueueService();
				await service.deliverQueue.waitUntilReady();
				armed = true;
				sent = 0;
				const inboxes = await oldKnownSharedInboxes();
				await createServices(service).postSuspend();
				await vi.waitFor(async () => {
					const { jobs } = await dump(service, prefix);
					expect(new Set(jobs.map(job => JSON.parse(job.data).to))).toEqual(new Set(inboxes));
				}, { timeout: 20000, interval: 200 });
				expect(cut).toBe(true);
			} finally {
				relay.close();
			}
		}, 40000);

		test('削除のジョブもフォロー解除のジョブも、全部の配送が Redis に入ったあとに入る', async () => {
			await insertDistinct(700);
			for (const run of ['deleteAccount', 'suspend'] as const) {
				const { service } = createQueueService();
				const target = run === 'deleteAccount' ? service.dbQueue : service.relationshipQueue;
				// alice がフォローしている行が無くても、解除のジョブを 1 つ積ませる
				const createUnfollowJob = service.createUnfollowJob;
				vi.spyOn(service, 'createUnfollowJob').mockImplementation(() => createUnfollowJob([{ from: { id: alice.id }, to: { id: `${PREFIX}bob` } }]));
				const name = run === 'deleteAccount' ? 'add' : 'addBulk';
				const original = (target[name] as (...args: unknown[]) => Promise<unknown>).bind(target);
				let waiting: number | null = null;
				(target as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
					const result = await original(...args);
					waiting = await service.deliverQueue.getWaitingCount();
					return result;
				};
				// 同じ接続なので、ジョブの返事のあとに数えた件数には、先に送った配送が全部入っている。
				// 送る順そのものは、接続に書いた命令の並びで見る
				const sent: string[] = [];
				const sendCommand = redis.sendCommand.bind(redis);
				vi.spyOn(redis, 'sendCommand').mockImplementation(((command: { args: unknown[] }, stream: unknown) => {
					const kind = command.args.map(String).find(arg => /:queue:(deliver|db|relationship):/.test(arg))?.match(/:queue:(\w+):/)?.[1];
					if (kind && /^evalsha|^eval/.test((command as unknown as { name: string }).name)) sent.push(kind);
					return sendCommand(command as never, stream as never);
				}) as never);
				await createServices(service)[run]();
				await vi.waitFor(() => expect(waiting).not.toBeNull());
				const deliveries = await service.deliverQueue.getWaitingCount();
				expect(deliveries).toBeGreaterThanOrEqual(700);
				expect(waiting).toBe(deliveries);
				const last = run === 'deleteAccount' ? 'db' : 'relationship';
				// 件数を数える命令もキューの鍵を使うので、最初のジョブより前だけを見る
				expect(sent.slice(0, sent.indexOf(last))).toEqual(Array.from({ length: deliveries }, () => 'deliver'));
				vi.restoreAllMocks();
			}
		});
	});
});
