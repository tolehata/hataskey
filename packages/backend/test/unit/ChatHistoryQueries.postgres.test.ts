/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { Brackets, In, type DataSource } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { ChatService } from '@/core/ChatService.js';
import { ChatEntityService } from '@/core/entities/ChatEntityService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiChatMessage, MiChatRoom, MiDriveFile, MiEmoji, MiMuting, MiUser } from '@/models/_.js';

const REMOTE = 'chat-history.remote.example';

describe('1 対 1 のチャットの一覧と組み立て（実際の DB）', () => {
	let app: TestingModule;
	let db: DataSource;
	let service: ChatService;
	let entityService: ChatEntityService;
	const users: Record<string, string> = {};
	const files: string[] = [];
	const partners = Array.from({ length: 12 }, (_, i) => `partner${i}`);

	// 新しい順に見分けられるよう、時刻を 1 件ずつ進めた ID を使う
	let clock = Date.now() - 1000 * 60 * 60;
	const id = () => genAidx(clock += 1000);

	async function createUser(name: string, host: string | null = null) {
		users[name] = id();
		await db.getRepository(MiUser).insert({ id: users[name], username: `${name}${users[name]}`, usernameLower: `${name}${users[name]}`, host });
	}

	async function send(from: string, to: string, data: Partial<MiChatMessage> = {}) {
		await db.getRepository(MiChatMessage).insert({ id: id(), fromUserId: users[from], toUserId: users[to], text: `${from} → ${to}`, ...data });
	}

	/** 相手 1 人につき 1 本ずつ引く、まとめる前の求め方。 */
	async function historyOneByOne(meId: string, limit: number): Promise<MiChatMessage[]> {
		const history: MiChatMessage[] = [];
		const mutingQuery = db.getRepository(MiMuting).createQueryBuilder('muting').select('muting.muteeId').where('muting.muterId = :muterId', { muterId: meId });
		for (let i = 0; i < limit; i++) {
			const found = history.map(m => m.fromUserId === meId ? m.toUserId! : m.fromUserId);
			const query = db.getRepository(MiChatMessage).createQueryBuilder('message')
				.orderBy('message.id', 'DESC')
				.where(new Brackets(qb => { qb.where('message.fromUserId = :meId', { meId }).orWhere('message.toUserId = :meId', { meId }); }))
				.andWhere('message.toRoomId IS NULL')
				.andWhere(`message.fromUserId NOT IN (${mutingQuery.getQuery()})`)
				.andWhere(`message.toUserId NOT IN (${mutingQuery.getQuery()})`);
			if (found.length > 0) {
				query.andWhere('message.fromUserId NOT IN (:...found)', { found });
				query.andWhere('message.toUserId NOT IN (:...found)', { found });
			}
			const message = await query.setParameters(mutingQuery.getParameters()).limit(1).getOne();
			if (message == null) break;
			history.push(message);
		}
		return history;
	}

	async function countQueries<T>(run: () => Promise<T>): Promise<[T, number]> {
		const query = vi.spyOn(PostgresQueryRunner.prototype, 'query');
		try {
			const result = await run();
			return [result, query.mock.calls.length];
		} finally {
			query.mockRestore();
		}
	}

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		service = app.get(ChatService);
		entityService = app.get(ChatEntityService);

		for (const name of ['me', 'light', 'nobody', 'muted', ...partners]) await createUser(name);
		await createUser('remote', REMOTE);
		await db.getRepository(MiMuting).insert({ id: id(), muterId: users.me, muteeId: users.muted });
		await db.getRepository(MiEmoji).insert({ id: id(), updatedAt: new Date(), name: 'wave', host: REMOTE, originalUrl: `https://${REMOTE}/wave.png`, publicUrl: `https://${REMOTE}/wave.png`, type: 'image/png' });
		for (let i = 0; i < 3; i++) {
			files.push(id());
			await db.getRepository(MiDriveFile).insert({
				id: files[i], userId: users.me, md5: `${i}`.repeat(32), name: `${i}.png`, type: 'image/png', size: 1, storedInternal: false,
				url: `https://cherrypick.local/files/${i}`, properties: { width: 10, height: 20 }, isLink: false,
			});
		}
		const room = id();
		await db.getRepository(MiChatRoom).insert({ id: room, name: 'room', ownerId: users.me, description: '' });

		for (let round = 0; round < 3; round++) {
			for (const [i, partner] of partners.entries()) {
				await send('me', partner);
				if ((i + round) % 2 === 0) await send(partner, 'me');
				await send(partner, partners[(i + 1) % partners.length]); // 自分に関わらない会話
			}
			await send('remote', 'me', { text: 'hello :wave:', emojis: ['wave'], fileId: files[round], reactions: [`${users.me}/:a:`, `${users.partner0}/👍`] });
			await send('me', 'remote', { fileId: files[0], reactions: [`${users.remote}/🎉`] });
			await send('light', 'me');
			await send('light', 'partner1');
			await send('muted', 'me');
			await send('me', 'muted');
			await db.getRepository(MiChatMessage).insert({ id: id(), fromUserId: users.me, toRoomId: room, text: 'room' });
		}
	}, 120000);

	afterEach(() => { vi.restoreAllMocks(); });

	afterAll(async () => {
		// 部屋・メッセージ・ミュートは外部キーで一緒に消える
		await db.getRepository(MiUser).delete({ id: In(Object.values(users)) });
		await db.getRepository(MiDriveFile).delete({ id: In(files) });
		await db.getRepository(MiEmoji).delete({ host: REMOTE });
		await app.close();
	});

	test('相手ごとの最新の 1 件が、1 人ずつ引いたときと同じ順・同じ件数で並ぶ', async () => {
		for (const viewer of ['me', 'light', 'nobody', 'muted', 'remote', 'partner1']) {
			for (const limit of [1, 3, 10, 100]) {
				const expected = await historyOneByOne(users[viewer], limit);
				const [actual, count] = await countQueries(() => service.userHistory(users[viewer], limit));
				expect(actual, `${viewer} ${limit}`).toEqual(expected);
				expect(count).toBe(1);
			}
		}
		// ミュートした相手とグループは出ない（12 人＋リモート＋light）
		expect(await service.userHistory(users.me, 100)).toHaveLength(14);
		expect(await service.userHistory(users.nobody, 10)).toEqual([]);
	});

	test('1 対 1 のメッセージは、まとめて組み立てても 1 件ずつのときと同じで、SQL の本数は件数で増えない', async () => {
		const few = await service.userTimeline(users.me, users.remote, 2);
		const many = await service.userTimeline(users.me, users.remote, 20);
		expect(many).toHaveLength(6);
		const expected = await Promise.all(many.map(message => entityService.packMessageLiteFor1on1(message)));
		expect(expected.filter(message => message.fromUserId === users.remote).map(message => message.emojis)).toEqual(Array(3).fill({ wave: expect.stringContaining('wave') }));
		expect(expected.filter(message => message.file != null)).toHaveLength(6);

		const [, fewCount] = await countQueries(() => entityService.packMessagesLiteFor1on1(few));
		const [actual, manyCount] = await countQueries(() => entityService.packMessagesLiteFor1on1(many));
		expect(actual).toEqual(expected);
		expect([fewCount, manyCount]).toEqual([2, 2]);
	});

	test('一覧のメッセージも、まとめて組み立てた結果が 1 件ずつのときと同じになる', async () => {
		const history = await service.userHistory(users.me, 100);
		const me = { id: users.me };
		const expected = await Promise.all(history.map(message => entityService.packMessageDetailed(message, me)));
		await entityService.packMessagesDetailed(history, me); // キャッシュを温める
		const [actual, count] = await countQueries(() => entityService.packMessagesDetailed(history, me));
		expect(actual).toEqual(expected);
		const [, few] = await countQueries(() => entityService.packMessagesDetailed(history.slice(0, 3), me));
		expect(count).toBe(few);
	});

	test('添付のファイルの行が無いときは、まとめても 1 件ずつのときと同じ失敗になる', async () => {
		const [message] = await service.userTimeline(users.me, users.remote, 1);
		const broken = { ...message, fileId: 'missing' } as MiChatMessage;
		await expect(entityService.packMessageLiteFor1on1(broken)).rejects.toThrow();
		await expect(entityService.packMessagesLiteFor1on1([broken])).rejects.toThrow();
	});
});
