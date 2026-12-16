/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { DataSource } from 'typeorm';
import { entities } from '@/postgres.js';
import { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';
import { HataConcrntSignin1797400000000 } from '../../migration/1797400000000-hata-concrnt-signin.js';

const url = process.env.HATA_CONCRNT_SIGNIN_TEST_URL;
if (url && !/^hataskey_concrnt_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1))) throw new Error('Use a disposable hataskey_concrnt_test_* database');

// 実際の migration とエンティティを、使い捨ての DB の中のテスト専用スキーマに当てる。
describe.skipIf(!url)('コンカレントでのログインの連携の表（PostgreSQL）', () => {
	const schema = 'concrnt_' + randomUUID().replaceAll('-', '');
	let db: DataSource;
	const migration = new HataConcrntSignin1797400000000();
	const insert = (row: { id: string; ccid: string; userId?: string | null; applicationId?: string | null }) => db.query(
		'INSERT INTO "hata_concrnt_signin" ("id","ccid","userId","applicationId","linkedAt") VALUES ($1,$2,$3,$4,now())',
		[row.id, row.ccid, row.userId ?? null, row.applicationId ?? null],
	);
	const failedConstraint = async (promise: Promise<unknown>) => {
		try {
			await promise;
		} catch (e) {
			return (e as { driverError?: { constraint?: string } }).driverError?.constraint ?? 'other';
		}
		return null;
	};
	const names = async (sql: string) => (await db.query(sql, [schema]) as { n: string }[]).map(r => r.n).sort();

	beforeAll(async () => {
		db = await new DataSource({ type: 'postgres', url, entities, schema, synchronize: false, extra: { options: '-c search_path=' + schema } }).initialize();
		await db.query('CREATE SCHEMA "' + schema + '"');
		await db.query('CREATE TABLE "user" ("id" varchar(32) PRIMARY KEY)');
		await db.query('CREATE TABLE "registration_application" ("id" varchar(32) PRIMARY KEY)');
		await db.query('CREATE TABLE "meta" ("id" varchar(32) PRIMARY KEY)');
		await db.query(`INSERT INTO "meta" ("id") VALUES ('x')`);
		await migration.up(db);
		await migration.down(db);
		await migration.up(db);
	}, 30000);

	beforeEach(async () => {
		await db.query('TRUNCATE "hata_concrnt_signin"');
		await db.query('TRUNCATE "user", "registration_application" CASCADE');
		await db.query(`INSERT INTO "user" ("id") VALUES ('u1'),('u2')`);
		await db.query(`INSERT INTO "registration_application" ("id") VALUES ('a1'),('a2')`);
	});

	afterAll(async () => {
		if (!db?.isInitialized) return;
		try {
			await db.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
		} finally {
			await db.destroy();
		}
	});

	test('down すると表と列が消え、もう一度 up できる', async () => {
		await migration.down(db);
		expect(await names(`SELECT table_name AS n FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'hata_concrnt_signin'`)).toEqual([]);
		expect(await names(`SELECT column_name AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'meta' AND column_name = 'enableConcrntSignin'`)).toEqual([]);
		await migration.up(db);
		expect(await names(`SELECT table_name AS n FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'hata_concrnt_signin'`)).toEqual(['hata_concrnt_signin']);
	});

	test('entity と DB の列・一意・外部キー・CHECK の名前と形が一致する', async () => {
		const meta = db.getMetadata(MiHataConcrntSignin);
		const columns = await db.query(
			`SELECT column_name AS name, data_type AS type, is_nullable = 'YES' AS nullable, character_maximum_length AS length
			 FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'hata_concrnt_signin'`, [schema]) as { name: string; type: string; nullable: boolean; length: number | null }[];
		const expected = Object.fromEntries(meta.columns.map(c => [c.propertyName, c]));
		expect(columns.map(c => c.name).sort()).toEqual(Object.keys(expected).sort());
		for (const c of columns) {
			expect(c.nullable, c.name).toBe(expected[c.name].isNullable);
			if (c.length != null) expect(c.length, c.name).toBe(Number(expected[c.name].length));
		}
		expect(columns.find(c => c.name === 'linkedAt')?.type).toBe('timestamp with time zone');
		expect(await names(`SELECT conname AS n FROM pg_constraint WHERE connamespace = $1::regnamespace AND conrelid = '"${schema}"."hata_concrnt_signin"'::regclass AND contype = 'f'`))
			.toEqual(meta.foreignKeys.map(f => f.name).sort());
		expect(await names(`SELECT conname AS n FROM pg_constraint WHERE connamespace = $1::regnamespace AND conrelid = '"${schema}"."hata_concrnt_signin"'::regclass AND contype = 'c'`))
			.toEqual(meta.checks.map(c => c.name!).sort());
		expect(await names(`SELECT indexname AS n FROM pg_indexes WHERE schemaname = $1 AND tablename = 'hata_concrnt_signin' AND indexname LIKE 'IDX_%'`))
			.toEqual(meta.indices.map(i => i.name!).sort());
		expect(meta.indices.every(i => i.isUnique)).toBe(true);
	});

	test('meta の列は NOT NULL で、既定は false', async () => {
		expect(await db.query(`SELECT is_nullable AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'meta' AND column_name = 'enableConcrntSignin'`, [schema])).toEqual([{ n: 'NO' }]);
	});

	// check_migrations_clean.js と同じく、migration のあとに entity との差（未作成の migration）が出ないこと。代用の表の差は除き、この表と列だけを見る
	test('entity と migration に差が無く、TypeORM が足す変更を求めない', async () => {
		const { upQueries, downQueries } = await db.driver.createSchemaBuilder().log();
		const mine = [...upQueries, ...downQueries].map(q => q.query).filter(q => /hata_concrnt_signin|enableConcrntSignin/.test(q));
		expect(mine).toEqual([]);
	});

	test('meta の列は既定で false になる', async () => {
		expect(await db.query(`SELECT "enableConcrntSignin" AS v FROM "meta"`)).toEqual([{ v: false }]);
	});

	test('同じ ccid・同じ userId・同じ applicationId の 2 行目は一意の制約で失敗する', async () => {
		await insert({ id: 'r1', ccid: 'con1a', userId: 'u1' });
		expect(await failedConstraint(insert({ id: 'r2', ccid: 'con1a', userId: 'u2' }))).toBe('IDX_hata_concrnt_signin_ccid');
		expect(await failedConstraint(insert({ id: 'r3', ccid: 'con1b', userId: 'u1' }))).toBe('IDX_hata_concrnt_signin_user');
		await insert({ id: 'r4', ccid: 'con1c', applicationId: 'a1' });
		expect(await failedConstraint(insert({ id: 'r5', ccid: 'con1d', applicationId: 'a1' }))).toBe('IDX_hata_concrnt_signin_application');
	});

	test('userId と applicationId は片方だけ入れられる', async () => {
		expect(await failedConstraint(insert({ id: 'r1', ccid: 'c1', userId: 'u1', applicationId: 'a1' }))).toBe('CHK_hata_concrnt_signin_owner');
		expect(await failedConstraint(insert({ id: 'r2', ccid: 'c2' }))).toBe('CHK_hata_concrnt_signin_owner');
		expect(await failedConstraint(insert({ id: 'r3', ccid: 'c3', userId: 'u1' }))).toBeNull();
	});

	test('存在しない user・申請は外部キーで弾かれる', async () => {
		expect(await failedConstraint(insert({ id: 'r1', ccid: 'c1', userId: 'nobody' }))).toBe('FK_hata_concrnt_signin_user');
		expect(await failedConstraint(insert({ id: 'r2', ccid: 'c2', applicationId: 'nobody' }))).toBe('FK_hata_concrnt_signin_application');
	});

	test('user を消すと行が消える。申請を消すと行が消える。ほかの行は残る', async () => {
		await insert({ id: 'r1', ccid: 'c1', userId: 'u1' });
		await insert({ id: 'r2', ccid: 'c2', applicationId: 'a1' });
		await insert({ id: 'r3', ccid: 'c3', userId: 'u2' });
		await db.query(`DELETE FROM "user" WHERE "id" = 'u1'`);
		expect((await db.query('SELECT "id" FROM "hata_concrnt_signin" ORDER BY "id"') as { id: string }[]).map(r => r.id)).toEqual(['r2', 'r3']);
		await db.query(`DELETE FROM "registration_application" WHERE "id" = 'a1'`);
		expect((await db.query('SELECT "id" FROM "hata_concrnt_signin" ORDER BY "id"') as { id: string }[]).map(r => r.id)).toEqual(['r3']);
	});
});
