/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DataSource } from 'typeorm';
import type * as Redis from 'ioredis';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { HataTowerRecordService } from '@/core/HataTowerRecordService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiUser } from '@/models/_.js';
import { HataTowerBest1798300400000 } from '../../migration/1798300400000-hata-tower-best.js';

const T0 = Date.parse('2026-12-27T00:00:00Z');

describe('つみつみハタキュの自己最高', () => {
	let app: TestingModule;
	let db: DataSource;
	let redis: Redis.Redis;
	let service: HataTowerRecordService;

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		redis = app.get(DI.redis);
		service = app.get(HataTowerRecordService);
	}, 120000);
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: T0 });
		await db.query('DELETE FROM hata_tower_best');
	});
	afterEach(() => { vi.useRealTimers(); });
	afterAll(async () => { await app?.close(); });

	async function createUser(data: Partial<MiUser> = {}) {
		const id = genAidx(Date.now());
		await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id, ...data });
		return id;
	}

	/** 札を受け取り、十分な時間がたってから記録を送る */
	async function play(userId: string, height: number, mode: 'hatakyu' | 'materials' = 'hatakyu') {
		const ticket = await service.issueTicket(userId, mode);
		vi.setSystemTime(Date.now() + 60000);
		return service.register(userId, { ticket, height, placed: 10, fallen: 3 });
	}

	test('札は本人が 1 回だけ使える。同じ記録の再送には同じ結果を返す', async () => {
		const [me, other] = [await createUser(), await createUser()];
		const result = { height: 50, placed: 10, fallen: 3 };
		const ticket = await service.issueTicket(me, 'hatakyu');
		vi.setSystemTime(T0 + 60000);
		const first = await service.register(me, { ticket, ...result });
		expect(await service.register(me, { ticket, ...result })).toEqual(first);
		await expect(service.register(me, { ticket, ...result, height: 60 })).rejects.toMatchObject({ reason: 'invalidTicket' });
		const mine = await service.issueTicket(me, 'hatakyu');
		vi.setSystemTime(T0 + 120000);
		await expect(service.register(other, { ticket: mine, ...result })).rejects.toMatchObject({ reason: 'invalidTicket' });
		const [key] = await redis.keys(`*hata:tower:ticket:${await service.issueTicket(me, 'hatakyu')}`);
		expect(await redis.ttl(key.slice(key.indexOf('hata:tower:')))).toBeGreaterThan(3 * 60 * 60 - 10);
	});

	test('保存に失敗しても、同じ札で送り直せる', async () => {
		const me = await createUser();
		const ticket = await service.issueTicket(me, 'hatakyu');
		vi.setSystemTime(T0 + 60000);
		const result = { ticket, height: 50, placed: 10, fallen: 3 };
		const query = vi.spyOn(db, 'query').mockRejectedValueOnce(new Error('down'));
		await expect(service.register(me, result)).rejects.toThrow('down');
		query.mockRestore();
		expect(await service.register(me, result)).toMatchObject({ best: 50, isNewBest: true });
	});

	test('高い記録だけで書き換え、同時に送っても高い方が残る', async () => {
		const me = await createUser();
		expect(await play(me, 120)).toEqual({ best: 120, isNewBest: true, rank: 1 });
		expect(await play(me, 90)).toEqual({ best: 120, isNewBest: false, rank: 1 });
		expect(await play(me, 120)).toMatchObject({ isNewBest: false });
		expect(await play(me, 130)).toMatchObject({ best: 130, isNewBest: true });
		const tickets = [await service.issueTicket(me, 'hatakyu'), await service.issueTicket(me, 'hatakyu')];
		vi.setSystemTime(Date.now() + 60000);
		await Promise.all([140, 135].map((height, i) => service.register(me, { ticket: tickets[i], height, placed: 10, fallen: 3 })));
		expect((await service.ranking('hatakyu', me)).mine).toMatchObject({ height: 140 });
	});

	test.each([
		['匹数に対して高すぎる', { height: 551, placed: 10, fallen: 3 }, 60000],
		['3 匹落とす前', { height: 50, placed: 10, fallen: 2 }, 60000],
		['置いた数より多く落とした', { height: 50, placed: 3, fallen: 4 }, 60000],
		['匹数に対して早すぎる', { height: 50, placed: 10, fallen: 3 }, 5999],
	])('あり得ない記録は断る：%s', async (_, result, elapsed) => {
		const me = await createUser();
		const ticket = await service.issueTicket(me, 'hatakyu');
		vi.setSystemTime(T0 + elapsed);
		await expect(service.register(me, { ticket, ...result })).rejects.toMatchObject({ reason: 'implausible' });
		expect((await service.ranking('hatakyu', me)).mine).toBeNull();
	});

	test('順位は高い順、同じ高さなら先に出した人が上。凍結・削除中の人は数えない', async () => {
		const [first, second, top, suspended, deleted] = [await createUser(), await createUser(), await createUser(), await createUser(), await createUser()];
		await play(first, 100);
		await play(second, 100);
		await play(top, 200);
		await play(suspended, 300);
		await play(deleted, 300);
		await db.getRepository(MiUser).update(suspended, { isSuspended: true });
		await db.getRepository(MiUser).update(deleted, { isDeleted: true });
		const { entries, mine } = await service.ranking('hatakyu', second);
		expect(entries.map(e => [e.rank, e.userId, e.height])).toEqual([[1, top, 200], [2, first, 100], [3, second, 100]]);
		expect(mine).toEqual({ rank: 3, height: 100, placed: 10 });
		expect((await service.ranking('hatakyu', null)).mine).toBeNull();
	});

	test('モードごとに別の記録になる', async () => {
		const me = await createUser();
		await play(me, 100);
		await play(me, 60, 'materials');
		expect((await service.ranking('hatakyu', me)).mine).toMatchObject({ height: 100 });
		expect((await service.ranking('materials', me)).mine).toMatchObject({ height: 60 });
	});

	test('一覧は 50 人まで。51 位の本人の順位は出る', async () => {
		const users: string[] = [];
		for (let i = 0; i < 51; i++) users.push(await createUser());
		for (const [i, id] of users.entries()) await db.query('INSERT INTO hata_tower_best ("userId", mode, height, placed, "achievedAt") VALUES ($1, \'hatakyu\', $2, 10, now())', [id, 300 - i]);
		const { entries, mine } = await service.ranking('hatakyu', users[50]);
		expect(entries).toHaveLength(50);
		expect(mine?.rank).toBe(51);
	});

	test('利用者を消すと記録も消え、移行は戻してやり直せる', async () => {
		const me = await createUser();
		await play(me, 100);
		await db.query('DELETE FROM "user" WHERE id = $1', [me]);
		expect(await db.query('SELECT 1 FROM hata_tower_best')).toHaveLength(0);
		const runner = db.createQueryRunner();
		const migration = new HataTowerBest1798300400000();
		await migration.down(runner);
		await migration.up(runner);
		await runner.release();
		expect(await db.query('SELECT 1 FROM hata_tower_best')).toHaveLength(0);
	});
});
