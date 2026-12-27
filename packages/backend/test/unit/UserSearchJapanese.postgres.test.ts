/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { In, type DataSource } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { UserSearchService } from '@/core/UserSearchService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiUser, MiUserProfile } from '@/models/_.js';

describe('利用者の検索の LIKE と ILIKE（実際の DB）', () => {
	let app: TestingModule;
	let db: DataSource;
	let service: UserSearchService;
	const ids: string[] = [];

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		service = app.get(UserSearchService);
		const people: [name: string | null, description: string | null][] = [
			['旗鯖のなぎさ', null], ['ﾊﾀｻﾊﾞ HATA', '旗鯖で暮らす'], ['hata', 'はたサーバーの旗鯖'], [null, 'Hata が好き'], ['旗 鯖', '100%の旗_鯖'], ['サーバー', '旗鰆'],
		];
		for (const [i, [name, description]] of people.entries()) {
			const id = genAidx(Date.now());
			ids.push(id);
			await db.getRepository(MiUser).insert({ id, username: `search${id}`, usernameLower: `search${id}`, name, updatedAt: new Date(Date.now() - i * 1000) });
			await db.getRepository(MiUserProfile).insert({ userId: id, description });
		}
	}, 120000);

	afterAll(async () => {
		await db.getRepository(MiUser).delete({ id: In(ids) });
		await app.close();
	});

	/** 検索し、流れた SQL も返す。forceIlike なら、SQL の LIKE を ILIKE に戻して流す。 */
	async function search(query: string, forceIlike = false) {
		const sent: string[] = [];
		const original = PostgresQueryRunner.prototype.query;
		const spy = vi.spyOn(PostgresQueryRunner.prototype, 'query').mockImplementation(function (this: PostgresQueryRunner, sql: string, ...rest: unknown[]) {
			const text = forceIlike ? sql.replace(/("name"|"description") LIKE/g, '$1 ILIKE') : sql;
			sent.push(text);
			return (original as (...args: unknown[]) => Promise<never>).call(this, text, ...rest);
		} as never);
		try {
			const users = await service.search(query, ids[0], { limit: 100, offset: 0, origin: 'combined' });
			return { ids: users.map(user => user.id), sql: sent.join('\n') };
		} finally {
			spy.mockRestore();
		}
	}

	test.each([['旗鯖', 3], ['旗', 5], ['サーバー', 2], ['なぎさ', 1], ['無い語', 0]])('漢字とかなだけの「%s」は LIKE で探し、ILIKE と同じ人が同じ順で当たる', async (query, count) => {
		const actual = await search(query);
		const expected = await search(query, true);
		expect(actual.sql).not.toContain('ILIKE');
		expect(expected.sql.match(/ILIKE/g)).toHaveLength(2);
		expect(actual.ids).toEqual(expected.ids);
		expect(new Set(actual.ids).size).toBe(count);
	});

	test.each([['HATA', 3], ['旗_鯖', 1], ['ﾊﾀ h', 0], ['100%', 1]])('英字や記号を含む「%s」は、今までどおり ILIKE で探す', async (query, count) => {
		const actual = await search(query);
		expect(actual.sql.match(/ILIKE/g)).toHaveLength(2);
		expect(new Set(actual.ids).size).toBe(count);
	});

	test('DB が小文字へ直した結果が、漢字・かなになる文字は無い', async () => {
		const rows: { lowered: string }[] = await db.query(`
			SELECT DISTINCT lower(chr(c)) AS lowered FROM generate_series(1, 1114111) c
			WHERE c NOT BETWEEN 55296 AND 57343 AND lower(chr(c)) <> chr(c)`);
		expect(rows.length).toBeGreaterThan(1000);
		expect(rows.filter(row => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(row.lowered))).toEqual([]);
	});
});
