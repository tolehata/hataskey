/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiFollowing, MiUser } from '@/models/_.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { ReactionService } from '@/core/ReactionService.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

// リアクションを付けたときと取り消したときの宛先を、本物の DB のフォローと利用者で比べる。外へは何も送らない。
const PREFIX = 'rdr';
const alice = { id: `${PREFIX}alice`, host: null, isBot: false };
const remote = (name: string) => ({
	id: `${PREFIX}${name}`, host: `${name}.example`, uri: `https://${name}.example/u`,
	inbox: `https://${name}.example/u/inbox`, sharedInbox: `https://${name}.example/inbox`,
});
const author = remote('author'), visible = remote('visible'), follower = remote('follower');
const local = { id: `${PREFIX}local`, host: null };

let db: DataSource;
const clear = (entity: any) => db.getRepository(entity).createQueryBuilder().delete().where('id LIKE :id', { id: `${PREFIX}%` }).execute();

beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
	await clear(MiUser);
	await db.getRepository(MiUser).insert([alice, local, author, visible, follower].map(user => ({ ...user, username: user.id, usernameLower: user.id })) as never);
}, 60000);
afterAll(async () => {
	if (db == null) return;
	await clear(MiUser);
	await db.destroy();
});
beforeEach(async () => {
	await clear(MiFollowing);
	await db.getRepository(MiFollowing).insert({
		id: `${PREFIX}f`, followerId: follower.id, followeeId: alice.id,
		followerHost: follower.host, followerInbox: follower.inbox, followerSharedInbox: follower.sharedInbox,
	} as never);
});

async function run(kind: 'create' | 'delete', patch: Record<string, unknown>, users: Record<string, unknown> = {}) {
	const jobs: string[] = [];
	const executed: Promise<void>[] = [];
	const manager = new ApDeliverManagerService(
		db.getRepository(MiFollowing), {} as never,
		{ deliverMany: async (_: unknown, __: unknown, inboxes: Map<string, boolean>) => { jobs.push(...inboxes.keys()); } } as never,
		{ getLogger: () => ({ createSubLogger: () => ({}) }) } as never,
	);
	const createDeliverManager = manager.createDeliverManager.bind(manager);
	Object.defineProperty(manager, 'createDeliverManager', { value: (...args: Parameters<typeof createDeliverManager>) => {
		const dm = createDeliverManager(...args);
		const execute = dm.execute.bind(dm);
		Object.defineProperty(dm, 'execute', { value: () => {
			const promise = execute();
			executed.push(promise);
			return promise;
		} });
		return dm;
	} });
	const repository = db.getRepository(MiUser);
	const find = vi.fn((options: any) => repository.find(options));
	const error = vi.fn();
	const service: any = Object.create(ReactionService.prototype);
	Object.assign(service, {
		meta: { enableReactionsBuffering: true, enableChartsForRemoteUser: false, mediaSilencedHosts: [] },
		usersRepository: { find, findOneBy: (where: any) => repository.findOneBy(where), ...users },
		noteReactionsRepository: { findOneBy: async () => ({ id: 'reaction', reaction: '👍' }) },
		utageService: { saveReaction: async () => {}, removeReaction: async () => ({ affected: 1 }) },
		userEntityService: { isLocalUser: (user: any) => user.host == null, isRemoteUser: (user: any) => user.host != null },
		noteEntityService: { isVisibleForMe: async () => true },
		userBlockingService: { checkBlocked: async () => false },
		reactionsBufferingService: { create: async () => {}, delete: async () => {} },
		idService: { gen: () => 'reaction', parse: () => ({ date: new Date(0) }) },
		trendingService: { isEligibleForTrending: () => false },
		globalEventService: { publishNoteStream: () => {} },
		apRendererService: { addContext: (x: unknown) => x, renderLike: async () => ({ type: 'Like' }), renderUndo: (object: unknown) => ({ type: 'Undo', object }) },
		apDeliverManagerService: manager,
		notificationService: { createNotification: () => {} },
		perUserReactionsChart: { update: () => {} },
		loggerService: { getLogger: () => ({ error }) },
	});
	const note = {
		id: `${PREFIX}note`, userId: author.id, userHost: author.host, visibility: 'public', visibleUserIds: [], localOnly: false,
		renoteId: null, reactionAcceptance: null, reactionAndUserPairCache: [], channelId: null, replyId: null, ...patch,
	};
	await service[kind](alice, note, '👍');
	await Promise.all(executed);
	return { jobs: jobs.sort(), find, error };
}

const DIRECT = { visibility: 'specified', visibleUserIds: [visible.id, local.id, alice.id] };

describe('リアクションの取り消しの宛先', () => {
	test.each(['public', 'home', 'followers'])('%s は、これまでどおりフォロワーと作者', async visibility => {
		const { jobs } = await run('delete', { visibility });
		expect(jobs).toEqual([author.inbox, follower.sharedInbox].sort());
		expect(jobs).toEqual((await run('create', { visibility })).jobs);
	});

	test('ダイレクトは、付けたときと同じ相手だけで、フォロワーのサーバーには送らない', async () => {
		const { jobs, find, error } = await run('delete', DIRECT);
		expect(jobs).toEqual([author.inbox, visible.inbox].sort());
		expect(jobs).toEqual((await run('create', DIRECT)).jobs);
		expect(find).toHaveBeenCalledTimes(1);
		expect(error).not.toHaveBeenCalled();
	});

	test('ダイレクトで、作者が visibleUserIds にもいるときは 1 通だけ', async () => {
		expect((await run('delete', { ...DIRECT, visibleUserIds: [author.id] })).jobs).toEqual([author.inbox]);
	});

	test('ダイレクトで、visibleUserIds が空でも作者には届く', async () => {
		expect((await run('delete', { ...DIRECT, visibleUserIds: [] })).jobs).toEqual([author.inbox]);
	});

	test('作者がローカルのダイレクトは、visibleUserIds のリモートの人だけ', async () => {
		const patch = { ...DIRECT, userId: local.id, userHost: null };
		expect((await run('delete', patch)).jobs).toEqual([visible.inbox]);
		expect((await run('create', patch)).jobs).toEqual([visible.inbox]);
	});

	test('知らない公開範囲は、これまでどおり広く送る', async () => {
		expect((await run('delete', { visibility: 'unknown' })).jobs).toEqual([author.inbox, follower.sharedInbox].sort());
	});

	test('作者が見つからなくても、ほかの宛先には届く', async () => {
		const users = { findOneBy: async () => null };
		expect((await run('delete', {}, users)).jobs).toEqual([follower.sharedInbox]);
		expect((await run('delete', DIRECT, users)).jobs).toEqual([visible.inbox]);
	});

	test('visibleUserIds の人を読めなかったら、取り消しは失敗させず、広く送って記録する', async () => {
		const { jobs, error } = await run('delete', DIRECT, { find: async () => { throw new Error('db down'); } });
		expect(jobs).toEqual([author.inbox, follower.sharedInbox].sort());
		expect(error.mock.calls[0][0]).toMatchObject({ eventName: 'reaction-delete.recipients.fetch-failed', attributes: { noteId: `${PREFIX}note` } });
	});

	test('ローカルだけのノートでは、どこへも送らない', async () => {
		expect((await run('delete', { ...DIRECT, localOnly: true })).jobs).toEqual([]);
	});
});
