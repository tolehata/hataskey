/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Brackets, IsNull, In, Not, type DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiFollowing, MiNote, MiUser } from '@/models/_.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { NoteDeleteService } from '@/core/NoteDeleteService.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の処理を写して、同じ DB で比べる。 */

// ノートを消したときの宛先を、フォロワーと直接の宛先を別々に配っていた版と、本物の DB で比べる。外へは何も送らない。
const PREFIX = 'ndr';
const HOSTS = 8;
const REMOTES = 48;
const alice = { id: `${PREFIX}alice`, uri: null, host: null, isBot: false };
const RELAY = 'https://relay.example/inbox';

type Remote = { id: string; host: string; uri: string; inbox: string | null; sharedInbox: string | null };
type Job = { to: string; isSharedInbox: boolean; actor: string; body: string };

/** h0〜h4: sharedInbox あり／h5: 無し／h6: inbox と sharedInbox が同じ URL／h7: 1 つの inbox を全員で使い、sharedInbox は名乗らない */
const remotes: Remote[] = Array.from({ length: REMOTES }, (_, i) => {
	const h = i % HOSTS;
	const base = `https://h${h}.example`;
	return {
		id: `${PREFIX}r${i}`, host: `h${h}.example`, uri: `${base}/users/${i}`,
		// 40 番は inbox の無い人
		inbox: i === 40 ? null : h >= 6 ? `${base}/inbox` : `${base}/users/${i}/inbox`,
		sharedInbox: h === 5 || h === 7 ? null : `${base}/inbox`,
	};
});

let db: DataSource;
const clear = (entity: any) => db.getRepository(entity).createQueryBuilder().delete().where('id LIKE :id', { id: `${PREFIX}%` }).execute();

beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
	await clear(MiUser);
	const name = (id: string) => ({ username: id, usernameLower: id });
	await db.getRepository(MiUser).insert([
		{ id: alice.id, ...name(alice.id), host: null }, { id: `${PREFIX}bob`, ...name(`${PREFIX}bob`), host: null },
		...remotes.map(remote => ({ ...remote, ...name(remote.id) })),
	]);
}, 60000);
afterAll(async () => {
	if (db == null) return;
	await clear(MiNote);
	await clear(MiUser);
	await db.destroy();
});
beforeEach(async () => {
	await clear(MiNote);
	await clear(MiFollowing);
});

/** 1 つにまとめる前の deliverToConcerned と宛先集めの写し */
async function oldDeliverToConcerned(this: any, user: any, note: MiNote, content: any) {
	const getMentionedRemoteUsers = async () => {
		const where = [] as any[];
		const uris = (JSON.parse(note.mentionedRemoteUsers) as { uri: string }[]).map(x => x.uri);
		if (uris.length > 0) where.push({ uri: In(uris) });
		if (note.renoteUserId) where.push({ id: note.renoteUserId });
		if (where.length === 0) return [];
		return await this.usersRepository.find({ where });
	};
	const getRenotedOrRepliedRemoteUsers = async () => {
		const notes = await this.notesRepository.createQueryBuilder('note')
			.leftJoinAndSelect('note.user', 'user')
			.where(new Brackets(qb => {
				qb.orWhere('note.renoteId = :renoteId', { renoteId: note.id });
				qb.orWhere('note.replyId = :replyId', { replyId: note.id });
			}))
			.andWhere({ userHost: Not(IsNull()) })
			.getMany();
		return notes.map((x: any) => x.user);
	};
	this.apDeliverManagerService.deliverToFollowers(user, content);
	this.relayService.deliverToRelays(user, content);
	this.apDeliverManagerService.deliverToUsers(user, content, [
		...await getMentionedRemoteUsers(),
		...await getRenotedOrRepliedRemoteUsers(),
	]);
}

function createServices(options: { old?: boolean; followings?: any; users?: any; notes?: any; deliverMany?: any } = {}) {
	const jobs: Job[] = [];
	const events: string[] = [];
	const deliverMany = vi.fn(options.deliverMany ?? (async (user: any, content: any, inboxes: Map<string, boolean>) => {
		for (const [to, isSharedInbox] of inboxes) jobs.push({ to, isSharedInbox, actor: user.id, body: JSON.stringify(content) });
	}));
	const manager = new ApDeliverManagerService(
		options.followings ?? db.getRepository(MiFollowing), {} as never, { deliverMany } as never,
		{ getLogger: () => ({ createSubLogger: () => ({}) }) } as never,
	);
	// 待たれない配送も、終わるまで待てるように控える
	const pending: Promise<unknown>[] = [];
	for (const name of ['deliverToFollowers', 'deliverToUsers'] as const) {
		const run = manager[name] as (...args: any[]) => Promise<void>;
		Object.defineProperty(manager, name, { value: (...args: any[]) => {
			events.push(name);
			const promise = run(...args);
			pending.push(promise.catch(() => {}));
			return promise;
		} });
	}
	const deliverToRelays = vi.fn(async (user: any, content: any) => {
		events.push('relay');
		jobs.push({ to: RELAY, isSharedInbox: false, actor: user.id, body: JSON.stringify(content) });
	});
	const error = vi.fn();
	const service = new NoteDeleteService(
		{ url: 'https://local.example' } as never,
		{ enableChartsForRemoteUser: false, enableStatsForFederatedInstances: false } as never,
		options.users ?? db.getRepository(MiUser),
		options.notes ?? db.getRepository(MiNote),
		{} as never,
		{ isLocalUser: (user: any) => user.host == null, isRemoteUser: (user: any) => user.host != null } as never,
		{ publishNoteStream: vi.fn() } as never,
		{ deliverToRelays } as never,
		{} as never,
		{
			addContext: (x: any) => x,
			renderUndo: (object: any) => ({ type: 'Undo', object }), renderAnnounce: (object: any, note: MiNote) => ({ type: 'Announce', id: note.id, object }),
			renderDelete: (object: any) => ({ type: 'Delete', object }), renderTombstone: (id: string) => ({ type: 'Tombstone', id }),
		} as never,
		manager,
		{ unindexNote: vi.fn() } as never,
		{} as never,
		{ update: vi.fn() } as never, { update: vi.fn() } as never, { updateNote: vi.fn() } as never,
		{ clearNoteScore: async () => {}, addToRanking: async () => {} } as never,
		{ markNoteDeleted: async () => {} } as never,
		{ getLogger: () => ({ error }) } as never,
	);
	const run = options.old ? oldDeliverToConcerned.bind(service) : (service as any).deliverToConcerned;
	Object.defineProperty(service, 'deliverToConcerned', { value: (...args: any[]) => {
		const promise = run(...args) as Promise<void>;
		pending.push(promise);
		return promise;
	} });
	const settle = async () => {
		for (let i = 0; i < pending.length; i++) await pending[i];
	};
	return { service, manager, jobs, events, error, deliverMany, deliverToRelays, settle };
}

function createRandom(seed: number) {
	let a = seed;
	const next = () => {
		a = (a + 0x6D2B79F5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const int = (n: number) => Math.floor(next() * n);
	const some = <T>(values: T[], rate: number) => values.filter(() => next() < rate);
	return { next, int, some, pick: <T>(values: T[]) => values[int(values.length)] };
}

const follow = (remote: Remote, i: number, patch: Partial<MiFollowing> = {}) => ({
	id: `${PREFIX}f${String(i).padStart(4, '0')}`, followerId: remote.id, followeeId: alice.id,
	followerHost: remote.host, followerInbox: remote.inbox, followerSharedInbox: remote.sharedInbox, ...patch,
});
const mention = (users: Remote[]) => JSON.stringify(users.map(user => ({ uri: user.uri, username: user.id, host: user.host })));
// 投稿の処理は、配送先を選んでいなければ必ず null を書く（entity の既定値は {} なので、省くと違う形になる）
const noteOf = (patch: Partial<MiNote>) => ({ id: `${PREFIX}note`, userId: alice.id, text: 'a', visibility: 'public' as const, deliveryTargets: null, ...patch });
/** 消すノートへの、よそのサーバーの人のリノートか返信 */
const reaction = (user: Remote, i: number) => ({
	id: `${PREFIX}c${i}`, userId: user.id, userHost: user.host, visibility: 'public' as const, ...(i % 2 === 0 ? { renoteId: `${PREFIX}note` } : { replyId: `${PREFIX}note`, text: 'reply' }),
});

/** 同じノートを消し、キューに積まれた物と、DB に残ったノートを返す */
async function deleteNote(old: boolean) {
	const services = createServices({ old });
	const note = await db.getRepository(MiNote).findOneByOrFail({ id: `${PREFIX}note` });
	await services.service.delete(alice, note);
	await services.settle();
	const left = await db.getRepository(MiNote).createQueryBuilder('note').where('note.id LIKE :id', { id: `${PREFIX}%` }).orderBy('note.id').getMany();
	await db.getRepository(MiNote).insert(note as never);
	expect(services.error).not.toHaveBeenCalled();
	return { ...services, note, left };
}

const urls = (jobs: Job[]) => [...new Set(jobs.map(job => job.to))].sort();

describe('ノートの削除の宛先', () => {
	test('乱数のフォロー・メンション・リノート・返信で、重なる個人の inbox だけが減り、投稿が届いた宛先は残る', async () => {
		const count = { merged: 0, kept: 0, silent: 0, oldPosts: 0, newPosts: 0, undo: 0, routeOnlyPersonal: 0 };
		for (let seed = 1; seed <= 160; seed++) {
			const random = createRandom(seed);
			await clear(MiNote);
			await clear(MiFollowing);
			const followers = random.some(remotes, random.pick([0, 0.05, 0.2, 0.6]));
			if (followers.length > 0) {
				await db.getRepository(MiFollowing).insert(followers.map((user, i) => follow(user, i,
					// フォローの行に古い宛先（sharedInbox を知る前）が残っていることがある
					random.int(5) === 0 ? { followerSharedInbox: null } : {})) as never);
			}
			const mentioned = random.some(remotes, random.pick([0, 0.1, 0.3]));
			const target = random.pick([null, null, `${PREFIX}bob`, ...remotes.slice(0, 12).map(user => user.id)]);
			const quote = random.int(3) === 0;
			if (target != null) await db.getRepository(MiNote).insert({ id: `${PREFIX}target`, userId: target, text: 't', visibility: 'public' });
			const hosts = random.some(Array.from({ length: HOSTS }, (_, i) => `h${i}.example`), 0.5);
			const kind = random.int(8);
			await db.getRepository(MiNote).insert(noteOf({
				visibility: random.pick(['public', 'home', 'followers', 'specified'] as const),
				mentionedRemoteUsers: mention(mentioned),
				...(target != null ? { renoteId: `${PREFIX}target`, renoteUserId: target, text: quote ? 'quote' : null } : {}),
				...(kind === 0 ? { localOnly: true } : {}),
				...(kind === 1 || kind === 2 ? { deliveryTargets: { mode: random.pick(['include', 'exclude'] as const), hosts } } : {}),
			}) as never);
			const reacted = random.some(remotes, random.pick([0, 0.1, 0.4]));
			if (reacted.length > 0) await db.getRepository(MiNote).insert(reacted.map(reaction) as never);

			const before = await deleteNote(true);
			const after = await deleteNote(false);
			const { note } = after;
			expect(after.left).toEqual(before.left);
			expect(after.left.some(x => x.id === note.id)).toBe(false);
			count.oldPosts += before.jobs.length;
			count.newPosts += after.jobs.length;

			if (note.localOnly) {
				expect(before.jobs).toEqual([]);
				expect(after.jobs).toEqual([]);
				count.silent++;
				continue;
			}

			// 本文と差出人は同じ。リレーへは 1 通のまま
			expect(new Set(after.jobs.map(job => job.actor + job.body))).toEqual(new Set(before.jobs.map(job => job.actor + job.body)));
			expect(after.jobs.filter(job => job.to === RELAY)).toHaveLength(1);
			if (after.jobs[0].body.includes('"Undo"')) count.undo++;

			// 投稿のときの宛先。ホストを問わずメンション先へ送っていたころ（2026-12-22 より前）の、広いほうの形
			const direct = remotes.filter(user => mentioned.includes(user) || user.id === target);
			const create = createServices();
			const dm = create.manager.createDeliverManager(alice, { type: 'Create' } as never);
			if (note.visibility !== 'specified') {
				if (note.deliveryTargets) dm.addSelectiveFollowersRecipe(note.deliveryTargets);
				else dm.addFollowersRecipe();
			}
			for (const user of direct) dm.addDirectRecipe(user as never);
			await dm.execute();
			const created = urls(create.jobs);
			expect(urls(after.jobs)).toEqual(expect.arrayContaining(created));

			const toFollowers = createServices();
			await toFollowers.manager.deliverToFollowers(alice, {} as never);
			const followerInboxes = toFollowers.jobs.map(job => job.to);
			const duplicated = new Set([...direct, ...reacted]
				.filter(user => user.sharedInbox !== null && followerInboxes.includes(user.sharedInbox) && !followerInboxes.includes(user.inbox!))
				.map(user => user.inbox));
			const withoutDuplicated = urls(before.jobs).filter(url => !duplicated.has(url));

			if (note.visibility === 'specified' || note.deliveryTargets != null) {
				// まとめると、投稿が届いた個人の inbox に Delete が届かなくなりうるので、これまでと同じ
				const sort = (jobs: Job[]) => jobs.map(job => JSON.stringify(job)).sort();
				expect(sort(after.jobs)).toEqual(sort(before.jobs));
				if (created.some(url => !withoutDuplicated.includes(url))) count.routeOnlyPersonal++;
				count.kept++;
				continue;
			}

			expect(urls(after.jobs)).toEqual(withoutDuplicated);
			// 同じ宛先に 2 通は無く、どのジョブも前の版にあった物
			expect(after.jobs).toHaveLength(withoutDuplicated.length);
			for (const job of after.jobs) expect(before.jobs).toContainEqual(job);
			// フォロワーの分の並びはそのままで、直接の分はそのあと
			expect(after.jobs.filter(job => job.to !== RELAY).slice(0, followerInboxes.length).map(job => job.to)).toEqual(followerInboxes);
			count.merged++;
		}
		expect(count.merged).toBeGreaterThan(50);
		expect(count.kept).toBeGreaterThan(30);
		expect(count.silent).toBeGreaterThan(5);
		expect(count.undo).toBeGreaterThan(20);
		expect(count.newPosts).toBeLessThan(count.oldPosts);
		// 指名と配送先を選んだ投稿をまとめない理由が、この乱数の中に実際にあること
		expect(count.routeOnlyPersonal).toBeGreaterThan(5);
	}, 200000);

	test('チャンネルのノートはローカルだけなので、どこへも送らない', async () => {
		await db.getRepository(MiFollowing).insert(follow(remotes[0], 0) as never);
		await db.getRepository(MiNote).insert(noteOf({ localOnly: true, mentionedRemoteUsers: mention([remotes[1]]) }) as never);
		const note = { ...await db.getRepository(MiNote).findOneByOrFail({ id: `${PREFIX}note` }), channelId: 'channel' } as MiNote;
		for (const old of [true, false]) {
			const services = createServices({ old, notes: { delete: vi.fn() } });
			await services.service.delete(alice, note);
			await services.settle();
			expect(services.jobs).toEqual([]);
		}
	});

	test('純粋なリノートの取り消しは、フォロワーのいないサーバーの元の投稿者にも 1 通届く', async () => {
		await db.getRepository(MiFollowing).insert(follow(remotes[0], 0) as never);
		await db.getRepository(MiNote).insert({ id: `${PREFIX}target`, userId: remotes[1].id, userHost: remotes[1].host, uri: `${remotes[1].uri}/n`, text: 't', visibility: 'public' });
		await db.getRepository(MiNote).insert(noteOf({ text: null, renoteId: `${PREFIX}target`, renoteUserId: remotes[1].id }) as never);
		const before = await deleteNote(true);
		const after = await deleteNote(false);
		expect(urls(after.jobs)).toEqual(urls(before.jobs));
		const own = after.jobs.filter(job => job.to === remotes[1].inbox);
		expect(own).toHaveLength(1);
		expect(JSON.parse(own[0].body)).toMatchObject({ type: 'Undo', object: { type: 'Announce', object: `${remotes[1].uri}/n` } });
	});

	test('フォロワーのいるサーバーの人がリノート・返信していたら、sharedInbox への 1 通だけになる', async () => {
		await db.getRepository(MiFollowing).insert(follow(remotes[0], 0) as never);
		await db.getRepository(MiNote).insert(noteOf({}) as never);
		// h0 の 3 人と、フォロワーのいない h1 の 2 人
		await db.getRepository(MiNote).insert([8, 16, 24, 1, 9].map(i => reaction(remotes[i], i)) as never);
		const before = await deleteNote(true);
		const after = await deleteNote(false);
		expect(before.jobs.filter(job => job.to !== RELAY)).toHaveLength(6);
		expect(urls(after.jobs)).toEqual([remotes[0].sharedInbox, remotes[1].inbox, remotes[9].inbox, RELAY].sort());
		expect(after.jobs).toHaveLength(4);
	});
});

describe('失敗したとき', () => {
	/** h0 にフォロワー、h1 にメンション先がいるノート */
	async function insertNote(patch: Partial<MiNote> = {}) {
		await db.getRepository(MiFollowing).insert(follow(remotes[0], 0) as never);
		await db.getRepository(MiNote).insert(noteOf({ mentionedRemoteUsers: mention([remotes[1], remotes[8]]), ...patch }) as never);
		return await db.getRepository(MiNote).findOneByOrFail({ id: `${PREFIX}note` });
	}

	const brokenQuery = () => db.query('SELECT "no_such_column"');
	const followingsBroken = (error?: Error) => {
		const query = error ? async () => { throw error; } : brokenQuery;
		const builder: any = new Proxy({}, { get: (_, key) => key === 'getRawMany' ? query : () => builder });
		return { createQueryBuilder: () => builder };
	};

	test.each([
		['メンション先', () => ({ users: { find: brokenQuery } }), {}],
		['リノート・返信した人', () => ({ notes: { delete: async () => {}, createQueryBuilder: () => { throw new Error('db down'); } } }), {}],
		['壊れたメンションの記録', () => ({}), { mentionedRemoteUsers: '{' }],
	] as const)('%s を集められなくても、フォロワーとリレーへは送り、記録する', async (_, options, patch) => {
		for (const visibility of ['public', 'specified'] as const) {
			await clear(MiNote);
			await clear(MiFollowing);
			const note = await insertNote({ ...patch, visibility });
			const services = createServices(options());
			await services.service.delete(alice, note);
			await services.settle();
			expect(urls(services.jobs)).toEqual([remotes[0].sharedInbox, RELAY].sort());
			expect(services.jobs).toHaveLength(2);
			expect(services.error).toHaveBeenCalledTimes(1);
			expect(services.error.mock.calls[0][0]).toMatchObject({ eventName: 'note-delete.recipients.fetch-failed', attributes: { noteId: note.id } });
		}
	});

	test.each([
		['問い合わせの失敗', undefined],
		['接続の失敗', new Error('connect ECONNREFUSED')],
	])('フォロワーの宛先を DB から読めないとき（%s）も、直接の宛先とリレーへは前と同じく送る', async (_, error) => {
		const note = await insertNote();
		const services = createServices({ followings: followingsBroken(error) });
		await services.service.delete(alice, note);
		await services.settle();
		expect(urls(services.jobs)).toEqual([remotes[1].inbox, remotes[8].inbox, RELAY].sort());
		expect(services.jobs).toHaveLength(3);
		expect(services.error).toHaveBeenCalledTimes(1);
	});

	test('キューへ書けなかったときは、もう一度積み直さない', async () => {
		const note = await insertNote();
		const services = createServices({ deliverMany: async () => { throw new Error('redis down'); } });
		await services.service.delete(alice, note);
		await services.settle();
		expect(services.deliverMany).toHaveBeenCalledTimes(1);
		expect(services.error.mock.calls[0][0]).toMatchObject({ eventName: 'note-delete.deliver.failed' });
	});

	test('リレーへは、宛先集めが終わるのを待たずに、呼んだその場で送る', async () => {
		const note = await insertNote();
		for (const old of [true, false]) {
			const services = createServices({ old, users: { find: () => new Promise(() => {}) } });
			void (services.service as any).deliverToConcerned(alice, note, { type: 'Delete' });
			expect(services.deliverToRelays).toHaveBeenCalledTimes(1);
		}
	});
});
