/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { In, type DataSource } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { ChatService } from '@/core/ChatService.js';
import { IdService } from '@/core/IdService.js';
import { QueueService } from '@/core/QueueService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { ApRequestCreator } from '@/core/activitypub/ApRequestService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { DI } from '@/di-symbols.js';
import { MiChatMessage, MiChatRoom, MiChatRoomMembership, MiUser } from '@/models/_.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の処理を写して、同じ DB で比べる。 */

type DeliverArgs = [name: string, data: { user: { id: string }; content: string; digest: string; to: string; isSharedInbox: boolean }, options: unknown];

/** activity の id は作るたびに変わる UUID なので、そこだけ伏せる（digest は本文から決まる）。 */
const comparable = (jobs: DeliverArgs[]) => jobs.map(([name, data, options]) => [name, {
	...data, digest: null, content: data.content.replace(/"id":"[^"]*\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"\}$/, '"id":"<uuid>"}'),
}, options]);

describe('グループチャットの連合への送信（実際の DB）', () => {
	let app: TestingModule;
	let db: DataSource;
	let service: ChatService;
	let queueService: QueueService;
	let serial = 0;
	const id = () => app.get(IdService).gen();
	const users: string[] = [];
	const jobs: unknown[][] = [];
	let members: { userId: string }[] = [];
	let afterMembersRead: (() => Promise<unknown>) | null = null;

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		service = app.get(ChatService);
		queueService = app.get(QueueService);
	}, 120000);

	beforeEach(() => {
		// 配送のキューには入れず、渡る中身だけを見る
		vi.spyOn(queueService.deliverQueue, 'add').mockImplementation(async (name: string, data: any, options: any) => {
			expect(data.digest).toBe(ApRequestCreator.createDigest(data.content));
			jobs.push(structuredClone([name, data, options]));
			return null as never;
		});
		// 3 秒後の未読の知らせは走らせない
		const setTimeoutOriginal = globalThis.setTimeout;
		vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...args: []) => ms === 3000 ? 0 : setTimeoutOriginal(fn, ms, ...args)) as never);
		const memberships = app.get(DI.chatRoomMembershipsRepository);
		const findBy = memberships.findBy.bind(memberships);
		vi.spyOn(memberships, 'findBy').mockImplementation(async (where: any) => {
			const rows = await findBy(where);
			members = rows.map((row: MiChatRoomMembership) => ({ userId: row.userId }));
			await afterMembersRead?.();
			return rows;
		});
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		// 部屋・参加・メッセージは外部キーで一緒に消える
		if (users.length > 0) await db.getRepository(MiUser).delete({ id: In(users) });
		users.length = jobs.length = 0;
		afterMembersRead = null;
	});

	afterAll(async () => {
		await app?.close();
	});

	async function addUser(host: string | null = null, patch: Partial<MiUser> = {}) {
		const userId = id();
		const username = `chatfed${++serial}`;
		await db.getRepository(MiUser).insert({
			id: userId, username, usernameLower: username, host,
			...(host == null ? {} : { uri: `https://${host}/users/${username}`, inbox: `https://${host}/users/${username}/inbox`, sharedInbox: `https://${host}/inbox` }),
			...patch,
		} as never);
		users.push(userId);
		return userId;
	}

	async function addRoom(ownerId: string, memberIds: string[]) {
		const room = await db.getRepository(MiChatRoom).save({ id: id(), name: 'room', ownerId, description: '', isArchived: false } as MiChatRoom);
		for (const userId of memberIds) await db.getRepository(MiChatRoomMembership).insert({ id: id(), userId, roomId: room.id });
		return room;
	}

	/** 参加者を 1 人ずつ読んでいた、前の処理の写し。 */
	async function legacySend(fromUserId: string, room: MiChatRoom, inserted: MiChatMessage) {
		const usersRepository = db.getRepository(MiUser);
		const userEntityService = app.get(UserEntityService);
		const apRendererService = app.get(ApRendererService);
		const memberships = members.concat({ userId: room.ownerId });
		const allMembers = await Promise.all(memberships.map(m => usersRepository.findOneBy({ id: m.userId })));
		const remoteMembers = allMembers.filter(m => m && userEntityService.isRemoteUser(m)) as any[];
		if (remoteMembers.length > 0) {
			const fullFromUser = await usersRepository.findOneByOrFail({ id: fromUserId });
			const allMembersForRendering = allMembers.filter(m => m != null) as MiUser[];
			const chatMessageObject = await apRendererService.renderChatMessage(inserted, fullFromUser, allMembersForRendering, room.id);
			const activity = {
				type: 'Create',
				actor: userEntityService.genLocalUserUri(fullFromUser.id),
				object: chatMessageObject,
				published: app.get(IdService).parse(inserted.id).date.toISOString(),
			};
			const contextedActivity = apRendererService.addContext(activity as any);
			for (const remoteMember of remoteMembers) {
				queueService.deliver(fullFromUser as any, contextedActivity, remoteMember.inbox, false);
			}
		}
	}

	/** 送信して配送に渡った中身を取り、同じメッセージを前の処理でも送って比べる。 */
	async function send(fromUserId: string, room: MiChatRoom) {
		jobs.length = 0;
		const packed = await service.createMessageToRoom({ id: fromUserId, host: null }, room, { text: 'こんにちは' });
		const current = jobs.splice(0) as DeliverArgs[];
		await legacySend(fromUserId, room, await db.getRepository(MiChatMessage).findOneByOrFail({ id: packed.id }));
		expect(comparable(current)).toEqual(comparable(jobs.splice(0) as DeliverArgs[]));
		return current.map(([, data]) => data);
	}

	const localUri = (userId: string) => app.get(UserEntityService).genLocalUserUri(userId);

	test('リモート混じりの部屋で、to の並び・送る順・本文・回数が前と同じ', async () => {
		const owner = await addUser();
		const local = await addUser();
		const a = await addUser('a.example');
		const b = await addUser('b.example');
		// 同じサーバーの人にも 1 人ずつ送り、inbox の無い人には送らない
		const b2 = await addUser('b.example');
		const sameInbox = await addUser('b.example', { inbox: 'https://b.example/users/shared/inbox' });
		const sameInbox2 = await addUser('b.example', { inbox: 'https://b.example/users/shared/inbox' });
		const noInbox = await addUser('c.example', { inbox: null });
		const joined = [sameInbox2, b2, local, noInbox, b, sameInbox, a];
		const room = await addRoom(owner, joined);

		const deliveries = await send(local, room);
		const rows = await db.getRepository(MiUser).findBy({ id: In(joined) });
		// まとめて読んだ行の並びは、参加者の並びと違う（並べ直さないと to が変わるデータになっている）
		expect(rows.map(row => row.id)).not.toEqual(joined);
		const byId = new Map(rows.map(row => [row.id, row]));
		expect(members.map(m => m.userId)).toEqual(joined);
		expect(JSON.parse(deliveries[0].content).object.to).toEqual([...joined, owner].map(userId => byId.get(userId)?.uri ?? localUri(userId)));
		expect(deliveries.map(d => d.to)).toEqual([sameInbox2, b2, b, sameInbox, a].map(userId => byId.get(userId)!.inbox));
		expect(new Set(deliveries.map(d => d.content)).size).toBe(1);
		expect(deliveries.every(d => d.user.id === local && !d.isSharedInbox)).toBe(true);
	});

	test('部屋主がリモートで参加者の行も持つとき、前と同じく 2 回数える', async () => {
		const sender = await addUser();
		const owner = await addUser('a.example');
		const other = await addUser('b.example');
		const deliveries = await send(sender, await addRoom(owner, [other, owner, sender]));
		expect(deliveries).toHaveLength(3);
		expect(deliveries[1].to).toBe(deliveries[2].to);
		expect(JSON.parse(deliveries[0].content).object.to).toHaveLength(4);
	});

	test('参加者を読んだあとに消えた人は、前と同じく除く', async () => {
		const owner = await addUser();
		const [a, gone, b, goneLocal] = [await addUser('a.example'), await addUser('b.example'), await addUser('c.example'), await addUser()];
		const room = await addRoom(owner, [b, gone, goneLocal, a]);
		afterMembersRead = () => db.getRepository(MiUser).delete({ id: In([gone, goneLocal]) });
		const deliveries = await send(owner, room);
		expect(members.map(m => m.userId)).toEqual([b, gone, goneLocal, a]);
		expect(deliveries.map(d => new URL(d.to).host)).toEqual(['c.example', 'a.example']);
		expect(JSON.parse(deliveries[0].content).object.to).toHaveLength(3);
	});

	test('ローカルだけの部屋では何も送らず、リモートの人の発言も送り直さない', async () => {
		const owner = await addUser();
		const local = await addUser();
		expect(await send(local, await addRoom(owner, [local]))).toEqual([]);

		const remote = await addUser('a.example');
		const other = await addUser('b.example');
		await service.createMessageToRoom({ id: remote, host: 'a.example' }, await addRoom(owner, [other, remote]), { text: 'hi', uri: 'https://a.example/notes/1' });
		expect(jobs).toEqual([]);
	});

	test.each([['ローカルだけ', null], ['リモート混じり', 'a.example']] as const)('%sの部屋で、参加者が増えても問い合わせの数が変わらない', async (_label, host) => {
		const owner = await addUser();
		const few = await addRoom(owner, [await addUser(host)]);
		const memberIds: string[] = [];
		for (let i = 0; i < 49; i++) memberIds.push(await addUser(i % 5 === 0 ? host : null));
		const many = await addRoom(owner, memberIds);
		const count = async (work: () => Promise<unknown>) => {
			const query = vi.spyOn(PostgresQueryRunner.prototype, 'query');
			try {
				await work();
				return query.mock.calls.length;
			} finally {
				query.mockRestore();
			}
		};
		const post = (room: MiChatRoom) => () => service.createMessageToRoom({ id: owner, host: null }, room, { text: 'hi' });
		await post(few)();
		const fewCount = await count(post(few));
		expect(await count(post(many))).toBe(fewCount);

		// 前の処理は、送信の部分だけで参加者の数だけ問い合わせていた
		const inserted = await db.getRepository(MiChatMessage).findOneByOrFail({ toRoomId: many.id });
		expect(await count(() => legacySend(owner, many, inserted))).toBeGreaterThanOrEqual(50);
	});
});
