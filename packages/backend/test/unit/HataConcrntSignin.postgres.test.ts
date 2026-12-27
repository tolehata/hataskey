/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import bcrypt from 'bcryptjs';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type * as Redis from 'ioredis';
import { createPostgresDataSource, entities } from '@/postgres.js';
import type { Config } from '@/config.js';
import { IdService } from '@/core/IdService.js';
import { DeleteAccountService } from '@/core/DeleteAccountService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { RegistrationApplicationReviewService } from '@/core/RegistrationApplicationReviewService.js';
import { SignupService } from '@/core/SignupService.js';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';
import { MiAntenna } from '@/models/Antenna.js';
import { MiHatadyNotification } from '@/models/HatadyNotification.js';
import { MiHataigoChatMessage } from '@/models/HataigoChatMessage.js';
import { MiPasswordResetRequest } from '@/models/PasswordResetRequest.js';
import { MiRegistrationApplication } from '@/models/RegistrationApplication.js';
import { MiRoleAssignment } from '@/models/RoleAssignment.js';
import { MiUsedUsername } from '@/models/UsedUsername.js';
import { MiUser } from '@/models/User.js';
import { MiUserIp } from '@/models/UserIp.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { MiUserSecurityKey } from '@/models/UserSecurityKey.js';
import type { MiMeta } from '@/models/Meta.js';
import type { HataConcrntSigninsRepository, UserProfilesRepository, UsersRepository } from '@/models/_.js';
import { CleanProcessorService } from '@/queue/processors/CleanProcessorService.js';
import { DeleteAccountProcessorService } from '@/queue/processors/DeleteAccountProcessorService.js';
import { SigninApiService } from '@/server/api/SigninApiService.js';
import { SigninWithConcrntApiService } from '@/server/api/SigninWithConcrntApiService.js';
import ApproveEndpoint from '@/server/api/endpoints/admin/approve-registration.js';
import ListEndpoint from '@/server/api/endpoints/admin/registration-applications.js';
import RejectEndpoint from '@/server/api/endpoints/admin/reject-registration.js';
import LinkMove from '@/server/api/endpoints/hata/concrnt/signin/link-move.js';
import Link from '@/server/api/endpoints/hata/concrnt/signin/link.js';
import LinkConfirm from '@/server/api/endpoints/hata/concrnt/signin/link-confirm.js';
import LinkStatus from '@/server/api/endpoints/hata/concrnt/signin/link-status.js';
import ChangePassword from '@/server/api/endpoints/i/change-password.js';
import LinkStart from '@/server/api/endpoints/hata/concrnt/signin/link-start.js';
import ResetPassword from '@/server/api/endpoints/reset-password.js';
import ApplyEndpoint from '@/server/api/endpoints/registration/apply.js';
import { HataConcrntSignin1797400000000 } from '../../migration/1797400000000-hata-concrnt-signin.js';
import { createFakeConcrntApp } from './helpers/concrnt-fake-app.js';
import { FakeRedis } from './helpers/fake-redis.js';

// 掃除の処理が読むだけで、ここでは使わない
vi.mock('@/core/ReversiService.js', () => ({ ReversiService: class {} }));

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
		// where の null・undefined の扱いは本番と同じにする（本番は無視するので、条件が消えてほかの人の行が返りうる）。ここでは読むだけで、つながない
		const { invalidWhereValuesBehavior } = createPostgresDataSource({ db: { disableCache: true } } as Config).options;
		expect(invalidWhereValuesBehavior).toEqual({ null: 'ignore', undefined: 'ignore' });
		db = await new DataSource({ type: 'postgres', url, entities, schema, synchronize: false, invalidWhereValuesBehavior, extra: { options: '-c search_path=' + schema } }).initialize();
		await db.query('CREATE SCHEMA "' + schema + '"');
		await db.query('CREATE TABLE "user" ("id" varchar(32) PRIMARY KEY, "isSuspended" boolean NOT NULL DEFAULT false)');
		await db.query('CREATE TABLE "registration_application" ("id" varchar(32) PRIMARY KEY)');
		await db.query('CREATE TABLE "meta" ("id" varchar(32) PRIMARY KEY)');
		await db.query(`INSERT INTO "meta" ("id") VALUES ('x')`);
		// 列の名前だけを合わせた代用の表
		await db.query(`CREATE TABLE "user_profile" (${db.getMetadata(MiUserProfile).columns.map(c => `"${c.databaseName}" text`).join(', ')})`);
		await migration.up(db);
		await migration.down(db);
		await migration.up(db);
	}, 30000);

	beforeEach(async () => {
		await db.query('TRUNCATE "hata_concrnt_signin"');
		await db.query('TRUNCATE "user", "registration_application" CASCADE');
		await db.query(`INSERT INTO "user" ("id") VALUES ('u1'),('u2')`);
		await db.query('TRUNCATE "user_profile"');
		await db.query(`INSERT INTO "user_profile" ("userId") VALUES ('u1'),('u2')`);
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

	describe('HataConcrntSigninService', () => {
		let ids = 0;
		let service: HataConcrntSigninService;
		const identity = (ccid: string) => ({ ccid, name: 'ふゆ', domain: 'concrnt.example' });
		type Row = { id: string; ccid: string; userId: string | null; applicationId: string | null };
		const all = async () => await db.query('SELECT "id","ccid","userId","applicationId" FROM "hata_concrnt_signin" ORDER BY "ccid"') as Row[];
		const count = async (table: string) => Number((await db.query(`SELECT count(*) AS n FROM "${table}"`))[0].n);

		beforeEach(() => {
			service = new HataConcrntSigninService(
				{ url: 'https://hata.example' } as Config,
				{ enableConcrntSignin: true } as MiMeta,
				new FakeRedis() as unknown as Redis.Redis,
				db,
				db.getRepository(MiHataConcrntSignin) as HataConcrntSigninsRepository,
				db.getRepository(MiUser) as UsersRepository,
				{ gen: () => `s${++ids}` } as IdService,
			);
		});
		afterEach(async () => {
			await db.query('DROP TRIGGER IF EXISTS "test_fail_insert" ON "hata_concrnt_signin"');
		});

		describe.each([['undefined', undefined], ['null', null], ['空の文字列', '']])('ID が %s のとき', (_, value) => {
			const missing = value as unknown as string;
			let before: Row[];

			// 条件が消えると返ってしまう、ほかの人と申請の行
			beforeEach(async () => {
				await service.link('u1', identity('con1a'));
				await db.transaction(manager => service.attachApplication(manager, 'a1', identity('con1b')));
				before = await all();
			});

			test('読む方は、だれも返さない', async () => {
				expect(await service.resolve(missing)).toEqual({ kind: 'none' });
				expect(await service.show(missing)).toBeNull();
				expect(await service.canMove(missing, 'u1')).toBe(false);
				expect(await service.canMove('con1a', missing)).toBe(false);
				expect(await service.forApplications([missing])).toEqual(new Map());
				expect([...(await service.forApplications([missing, 'a1'])).keys()]).toEqual(['a1']);
			});

			test('書く方は断り、行は変わらない', async () => {
				const tx = (fn: (manager: EntityManager) => Promise<void>) => db.transaction(fn);
				for (const call of [
					() => service.link(missing, identity('con1a')),
					() => service.link(missing, identity('con1c')),
					() => service.link('u1', identity(missing)),
					() => service.link('u2', identity(missing)),
					() => service.move(missing, identity('con1a')),
					() => service.move('u1', identity(missing)),
					() => service.move('u2', identity(missing)),
					() => service.unlink(missing),
					() => service.recordUse({ ccid: missing }),
					() => tx(m => service.attachApplication(m, missing, identity('con1c'))),
					() => tx(m => service.attachApplication(m, 'a2', identity(missing))),
					() => tx(m => service.approveApplication(m, missing, 'u2', new Date())),
					() => tx(m => service.approveApplication(m, 'a1', missing, new Date())),
					() => tx(m => service.deleteForApplication(m, missing)),
				]) await expect(call(), call.toString()).rejects.toThrow('missing Concrnt sign-in id');
				expect(await all()).toEqual(before);
			});
		});

		test('link を 2 人が同じ ccid で同時に：片方が linked、片方が taken', async () => {
			for (let i = 0; i < 10; i++) {
				await db.query('TRUNCATE "hata_concrnt_signin"');
				const results = await Promise.all([service.link('u1', identity('con1a')), service.link('u2', identity('con1a'))]);
				expect(results.toSorted()).toEqual(['linked', 'taken']);
				expect(await all()).toMatchObject([{ ccid: 'con1a', userId: results[0] === 'linked' ? 'u1' : 'u2' }]);
			}
		});

		// 2 つの取引が、どちらも「空いている」と見てから書く形を必ず作る
		test('link：どちらも空いていると見たあとに書いても、一意制約で片方だけになる', async () => {
			let waiting = 0;
			let release!: () => void;
			const both = new Promise<void>(r => { release = r; });
			const raced = async (userId: string, ccid: string) => {
				const s = new HataConcrntSigninService(
					{ url: 'https://hata.example' } as Config, { enableConcrntSignin: true } as MiMeta, new FakeRedis() as never,
					{ transaction: (fn: Parameters<DataSource['transaction']>[1]) => db.transaction(async manager => {
						const repository = manager.getRepository(MiHataConcrntSignin);
						const insertRow = repository.insert.bind(repository);
						vi.spyOn(repository, 'insert').mockImplementation(async row => {
							if (++waiting === 2) release();
							await both;
							return await insertRow(row);
						});
						vi.spyOn(manager, 'getRepository').mockReturnValue(repository as never);
						return await fn(manager);
					}) } as unknown as DataSource,
					db.getRepository(MiHataConcrntSignin) as HataConcrntSigninsRepository, db.getRepository(MiUser) as UsersRepository, { gen: () => `s${++ids}` } as IdService);
				return await s.link(userId, identity(ccid)).catch(e => e.reason ?? e);
			};
			expect((await Promise.all([raced('u1', 'con1a'), raced('u2', 'con1a')])).sort()).toEqual(['linked', 'taken']);
			await db.query('TRUNCATE "hata_concrnt_signin"');
			expect((await Promise.all([raced('u1', 'con1a'), raced('u1', 'con1b')])).sort()).toEqual(['alreadyHasLink', 'linked']);
			await db.query('TRUNCATE "hata_concrnt_signin"');
			expect(await Promise.all([raced('u1', 'con1a'), raced('u1', 'con1a')])).toEqual(['linked', 'linked']);
			expect(await all()).toHaveLength(1);
		});

		test('link：いない人への連携は、外部キーのエラーのまま投げる', async () => {
			expect(await failedConstraint(service.link('nobody', identity('con1a')))).toBe('FK_hata_concrnt_signin_user');
		});

		test('move：以前の人から移る。もう一度呼んでも同じ', async () => {
			await service.link('u1', identity('con1a'));
			expect(await service.canMove('con1a', 'u2')).toBe(true);
			expect(await service.move('u2', identity('con1a'))).toBe('u1');
			expect(await service.move('u2', identity('con1a'))).toBeNull();
			expect(await all()).toMatchObject([{ ccid: 'con1a', userId: 'u2' }]);
			expect(await service.show('u1')).toBeNull();
		});

		test('move：挿入の直前で失敗すると、以前の行が残る', async () => {
			await service.link('u1', identity('con1a'));
			const before = await all();
			await db.query(`CREATE OR REPLACE FUNCTION "${schema}"."test_fail_insert"() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$ LANGUAGE plpgsql`);
			await db.query(`CREATE TRIGGER "test_fail_insert" BEFORE INSERT ON "hata_concrnt_signin" FOR EACH ROW EXECUTE FUNCTION "${schema}"."test_fail_insert"()`);
			await expect(service.move('u2', identity('con1a'))).rejects.toThrow('test failure');
			expect(await all()).toEqual(before);
		});

		test('move：以前の持ち主が凍結中なら moveForbidden で、行は変わらない', async () => {
			await service.link('u1', identity('con1a'));
			const before = await all();
			await db.query(`UPDATE "user" SET "isSuspended" = true WHERE "id" = 'u1'`);
			expect(await service.canMove('con1a', 'u2')).toBe(false);
			await expect(service.move('u2', identity('con1a'))).rejects.toMatchObject({ reason: 'moveForbidden' });
			expect(await all()).toEqual(before);
		});

		test('move：自分に別の連携があれば alreadyHasLink で、行は変わらない', async () => {
			await service.link('u1', identity('con1a'));
			await service.link('u2', identity('con1b'));
			const before = await all();
			expect(await service.canMove('con1a', 'u2')).toBe(false);
			await expect(service.move('u2', identity('con1a'))).rejects.toMatchObject({ reason: 'alreadyHasLink' });
			expect(await all()).toEqual(before);
		});

		test('move：以前の持ち主が審査中の申請なら移り、申請は残る', async () => {
			await db.transaction(manager => service.attachApplication(manager, 'a1', identity('con1a')));
			expect(await service.canMove('con1a', 'u2')).toBe(true);
			expect(await service.move('u2', identity('con1a'))).toBeNull();
			expect(await all()).toMatchObject([{ ccid: 'con1a', userId: 'u2', applicationId: null }]);
			expect(await count('registration_application')).toBe(2);
		});

		test('move を 2 人が同時に：行は 1 つで、どちらかの人のもの', async () => {
			for (let i = 0; i < 10; i++) {
				await db.query('TRUNCATE "hata_concrnt_signin"');
				await db.transaction(manager => service.attachApplication(manager, 'a1', identity('con1a')));
				await Promise.all([service.move('u1', identity('con1a')), service.move('u2', identity('con1a'))]);
				const rows = await all();
				expect(rows).toHaveLength(1);
				expect(['u1', 'u2']).toContain(rows[0].userId);
			}
		});

		test('attachApplication：taken のとき、呼び出し側の取引ごと戻る（申請の行も残らない）', async () => {
			await service.link('u1', identity('con1a'));
			await expect(db.transaction(async manager => {
				await manager.query(`INSERT INTO "registration_application" ("id") VALUES ('a3')`);
				await service.attachApplication(manager, 'a3', identity('con1a'));
			})).rejects.toMatchObject({ reason: 'taken' });
			expect(await count('registration_application')).toBe(2);
		});

		// 呼び出し側が taken を飲み込んではいけないことの記録
		test('attachApplication：taken を取引の中で捕まえて続けても、PostgreSQL が取引を止めている', async () => {
			await service.link('u1', identity('con1a'));
			await expect(db.transaction(async manager => {
				await service.attachApplication(manager, 'a1', identity('con1a')).catch(() => {});
				await manager.query('SELECT 1');
			})).rejects.toMatchObject({ driverError: { code: '25P02' } });
		});

		test('承認で人に移り、取引が失敗すれば申請のまま。拒否で消える。行が無ければ何もしない', async () => {
			await db.transaction(manager => service.attachApplication(manager, 'a1', identity('con1a')));
			await expect(db.transaction(async manager => {
				await service.approveApplication(manager, 'a1', 'u1', new Date());
				throw new Error('rollback');
			})).rejects.toThrow('rollback');
			expect(await all()).toMatchObject([{ userId: null, applicationId: 'a1' }]);
			const now = new Date('2026-12-20T00:00:00Z');
			await db.transaction(manager => service.approveApplication(manager, 'a1', 'u1', now));
			expect(await service.show('u1')).toMatchObject({ ccid: 'con1a', applicationId: null, linkedAt: now });
			await db.transaction(manager => service.approveApplication(manager, 'a2', 'u2', now));
			await db.transaction(manager => service.attachApplication(manager, 'a2', identity('con1b')));
			expect(await service.forApplications(['a1', 'a2'])).toEqual(new Map([['a2', identity('con1b')]]));
			await db.transaction(manager => service.deleteForApplication(manager, 'a2'));
			expect(await all()).toHaveLength(1);
			await service.unlink('u1');
			expect(await all()).toEqual([]);
		});

		// 設定の API を、本物の表と取引の上で動かす
		describe('設定の API', () => {
			const PASSWORD = 'correct-horse-battery';
			let profiles: UserProfilesRepository;
			let argon: string;
			let hash: string;
			const run = (endpoint: Link | LinkMove | LinkStatus | LinkConfirm, userId: string, params: object) =>
				(endpoint as { exec: (...args: unknown[]) => Promise<unknown> }).exec(params, { id: userId }, null, null);
			const settled = async (promises: Promise<unknown>[]) => (await Promise.all(promises.map(p => p.then(v => (v as { status: string }).status, e => e.code ?? e)))).toSorted();
			const passwordOf = async (id: string) => (await db.query('SELECT "password" FROM "user_profile" WHERE "userId" = $1', [id]))[0].password as string;

			beforeAll(async () => {
				profiles = db.getRepository(MiUserProfile) as UserProfilesRepository;
				argon = await argon2.hash(PASSWORD);
				hash = await bcrypt.hash(PASSWORD, 4);
			});
			beforeEach(async () => {
				await db.query('TRUNCATE "user_profile"');
				await db.query('INSERT INTO "user_profile" ("userId","password") VALUES ($1,$3),($2,$3)', ['u1', 'u2', argon]);
				service = new HataConcrntSigninService(
					{ url: 'https://hata.example' } as Config, { enableConcrntSignin: true } as MiMeta, new FakeRedis() as never, db,
					db.getRepository(MiHataConcrntSignin) as HataConcrntSigninsRepository, db.getRepository(MiUser) as UsersRepository, { gen: () => `s${++ids}` } as IdService);
			});

			test('link：2 人が同じ相手と同時に連携すると、片方だけ。負けた人の引換券は残る', async () => {
				const endpoint = new Link(profiles, {} as never, service);
				for (let i = 0; i < 10; i++) {
					await db.query('TRUNCATE "hata_concrnt_signin"');
					const proofs = await Promise.all(['u1', 'u2'].map(async () => (await service.proofs.issue('identity', identity('con1a'))).proofToken));
					const results = await Promise.all(proofs.map((proofToken, n) => run(endpoint, ['u1', 'u2'][n], { password: PASSWORD, proofToken }) as Promise<{ status: string }>));
					expect(results.map(x => x.status).toSorted()).toEqual(['linked', 'taken']);
					const winner = results.findIndex(x => x.status === 'linked');
					expect(await all()).toMatchObject([{ ccid: 'con1a', userId: ['u1', 'u2'][winner] }]);
					expect(await service.proofs.read('identity', proofs[winner])).toBeNull();
					expect(await service.proofs.read('identity', proofs[1 - winner])).not.toBeNull();
				}
			});

			test('link：同じ人が違う相手と同時に連携すると、片方だけ', async () => {
				const endpoint = new Link(profiles, {} as never, service);
				for (let i = 0; i < 10; i++) {
					await db.query('TRUNCATE "hata_concrnt_signin"');
					const proofs = await Promise.all(['con1a', 'con1b'].map(async ccid => (await service.proofs.issue('identity', identity(ccid))).proofToken));
					expect(await settled(proofs.map(proofToken => run(endpoint, 'u1', { password: PASSWORD, proofToken })))).toEqual(['CONCRNT_ACCOUNT_ALREADY_HAS_LINK', 'linked']);
					expect(await all()).toHaveLength(1);
				}
			});

			test('link-status は何度受け取っても書かない。link-confirm を同時に押すと、成立は 1 回で行は 1 つ', async () => {
				const endpoint = new LinkStatus(service);
				for (let i = 0; i < 5; i++) {
					await db.query('TRUNCATE "hata_concrnt_signin"');
					const app = createFakeConcrntApp();
					const { postUri, pollToken } = await service.start({ purpose: 'link', userId: 'u1' });
					await service.receivePost({ id_token: app.approve(postUri) });
					const answers = await Promise.all([1, 2, 3].map(() => run(endpoint, 'u1', { pollToken }))) as { status: string; ccid: string; proofToken: string }[];
					expect(answers).toMatchObject(Array(3).fill({ status: 'confirm', ccid: app.ccid, proofToken: answers[0].proofToken }));
					expect(await all()).toEqual([]);
					expect(await settled([1, 2, 3].map(() => run(new LinkConfirm(service), 'u1', { proofToken: answers[0].proofToken })))).toEqual(['CONCRNT_PROOF_EXPIRED', 'CONCRNT_PROOF_EXPIRED', 'linked']);
					expect(await all()).toMatchObject([{ ccid: app.ccid, userId: 'u1' }]);
				}
			});

			test('link-confirm：2 人が同じ相手の確認を持って同時に押すと、片方だけが linked で、もう片方は taken', async () => {
				const endpoint = new LinkConfirm(service);
				for (let i = 0; i < 10; i++) {
					await db.query('TRUNCATE "hata_concrnt_signin"');
					const tickets = await Promise.all(['u1', 'u2'].map(async userId => (await service.proofs.issue('link', { ...identity('con1a'), userId, startedAt: Date.now() })).proofToken));
					expect(await settled(tickets.map((proofToken, n) => run(endpoint, ['u1', 'u2'][n], { proofToken })))).toEqual(['linked', 'taken']);
					expect(await all()).toHaveLength(1);
				}
			});

			test('link-confirm：本人の行が鍵で待たされている間に解除の印が置かれたら、連携しない', async () => {
				const { proofToken } = await service.proofs.issue('link', { ...identity('con1a'), userId: 'u1', startedAt: Date.now() });
				let result!: Promise<unknown>;
				await db.transaction(async manager => {
					await manager.query(`SELECT 1 FROM "user_profile" WHERE "userId" = 'u1' FOR UPDATE`);
					result = run(new LinkConfirm(service), 'u1', { proofToken }).catch(e => e.code);
					await new Promise(resolve => setTimeout(resolve, 200));
					await service.unlink('u1');
				});
				expect(await result).toBe('CONCRNT_PROOF_EXPIRED');
				expect(await all()).toEqual([]);
			});

			test('link-move：知らせるときには、ほかの接続からも移ったあとの行が見える。取引が失敗したら知らせない', async () => {
				const seen: Row[][] = [];
				const endpoint = new LinkMove(service, { notifyMoved: async (id: string) => { expect(id).toBe('u1'); seen.push(await all()); } } as never);
				const ticket = async () => (await service.proofs.issue('move', { ...identity('con1a'), userId: 'u2', startedAt: Date.now() })).proofToken;
				await service.link('u1', identity('con1a'));
				await db.query(`CREATE OR REPLACE FUNCTION "${schema}"."test_fail_insert"() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$ LANGUAGE plpgsql`);
				await db.query(`CREATE TRIGGER "test_fail_insert" BEFORE INSERT ON "hata_concrnt_signin" FOR EACH ROW EXECUTE FUNCTION "${schema}"."test_fail_insert"()`);
				await expect(run(endpoint, 'u2', { proofToken: await ticket() })).rejects.toThrow();
				expect(seen).toEqual([]);
				await db.query('DROP TRIGGER "test_fail_insert" ON "hata_concrnt_signin"');
				expect(await run(endpoint, 'u2', { proofToken: await ticket() })).toEqual({ status: 'linked' });
				await vi.waitFor(() => expect(seen).toMatchObject([[{ ccid: 'con1a', userId: 'u2' }]]));
			});

			test('bcrypt の置き換えは本人の行だけ。確かめている間に変わったパスワードは上書きしない', async () => {
				const endpoint = new Link(profiles, {} as never, service);
				const attempt = async () => await run(endpoint, 'u1', { password: PASSWORD, proofToken: 'unknown' }).catch(e => e.code);
				await db.query('UPDATE "user_profile" SET "password" = $1', [hash]);
				expect(await attempt()).toBe('CONCRNT_PROOF_EXPIRED');
				expect(await passwordOf('u1')).toMatch(/^\$argon2/);
				expect(await argon2.verify(await passwordOf('u1'), PASSWORD)).toBe(true);
				expect(await passwordOf('u2')).toBe(hash);

				await db.query('UPDATE "user_profile" SET "password" = $1', [hash]);
				const find = profiles.findOneByOrFail.bind(profiles);
				const spy = vi.spyOn(profiles, 'findOneByOrFail').mockImplementationOnce(async where => {
					const read = await find(where);
					await db.query(`UPDATE "user_profile" SET "password" = 'changed' WHERE "userId" = 'u1'`);
					return read;
				});
				expect(await attempt()).toBe('CONCRNT_PROOF_EXPIRED');
				spy.mockRestore();
				expect(await passwordOf('u1')).toBe('changed');
			});
		});
	});
});

// 申請から承認・ログイン・削除までを、本物の migration を全部当てた DB と本物のサービスで通す。
// migration/js は built/config.js から設定の置き場を読むので、先に backend を build しておく。
describe.skipIf(!url)('登録申請での連携（本物の migration を全部当てた PostgreSQL）', () => {
	const PASSWORD = 'correct-horse-battery';
	const DAY = 24 * 60 * 60 * 1000;
	const name = 'hataskey_concrnt_test_' + randomUUID().replaceAll('-', '');
	const idService = new IdService({ id: 'aidx' } as Config);
	const serverMeta = {} as { enableConcrntSignin: boolean; disableRegistration: boolean };
	let admin: DataSource;
	let db: DataSource;
	let redis: FakeRedis;
	let service: HataConcrntSigninService;
	let server: FastifyInstance;
	let signinApi: SigninApiService;
	let apply: ApplyEndpoint;
	let list: ListEndpoint;
	let approve: ApproveEndpoint;
	let reject: RejectEndpoint;
	let changePassword: ChangePassword;
	let deleteAccountService: DeleteAccountService;
	let seq = 0;

	beforeAll(async () => {
		admin = await new DataSource({ type: 'postgres', url }).initialize();
		await admin.query(`CREATE DATABASE "${name}"`);
		const own = new URL(url!);
		own.pathname = '/' + name;
		const { invalidWhereValuesBehavior } = createPostgresDataSource({ db: { disableCache: true } } as Config).options;
		db = await new DataSource({ type: 'postgres', url: own.href, entities, migrations: ['migration/*.js'], migrationsTransactionMode: 'all', invalidWhereValuesBehavior }).initialize();
		await db.runMigrations();
	}, 180000);

	afterAll(async () => {
		await db?.destroy();
		await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
		await admin.destroy();
	});

	const addUser = async (id: string) => {
		await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id, host: null, token: `token-${id}`.padEnd(16, 'x').slice(0, 16) });
		await db.getRepository(MiUserProfile).insert({ userId: id });
	};

	beforeEach(async () => {
		await db.query('DROP TRIGGER IF EXISTS "test_fail" ON "moderation_log"');
		await db.query('DROP TRIGGER IF EXISTS "test_fail" ON "hata_concrnt_signin"');
		await db.query('DROP TRIGGER IF EXISTS "test_fail" ON "password_reset_request"');
		await db.query('DELETE FROM "registration_application"');
		await db.query('DELETE FROM "meta"');
		await db.query('DELETE FROM "user"');
		await db.query('DELETE FROM "used_username"');
		for (const id of ['root', 'u1', 'u2']) await addUser(id);
		await db.query(`INSERT INTO "meta" ("id", "rootUserId", "disableRegistration") VALUES ('x', 'root', true)`);
		Object.assign(serverMeta, { registrationClosed: false, disableRegistration: true, preservedUsernames: [], prohibitedWordsForNameOfUser: [], rootUserId: 'root', enableConcrntSignin: true });

		const repo = <T extends object>(entity: new (...args: never[]) => T) => db.getRepository(entity) as never;
		const config = { url: 'https://hata.example' } as Config;
		redis = new FakeRedis();
		service = new HataConcrntSigninService(config, serverMeta as MiMeta, redis as never, db, repo(MiHataConcrntSignin), repo(MiUser), idService);
		const review = new RegistrationApplicationReviewService(db, { evalCond: () => false } as never, idService);
		const signup = new SignupService(
			db, serverMeta as MiMeta, repo(MiUser), repo(MiUsedUsername),
			{ isKeyWordIncluded: () => false, toPunyNullable: () => null } as never, { notifySystemWebhook: () => {} } as never,
			{ validateLocalUsername: () => true } as never, idService, {} as never, {} as never, { update: () => {} } as never, review, service,
		);
		apply = new ApplyEndpoint(serverMeta as MiMeta, repo(MiRegistrationApplication), repo(MiUser), repo(MiUsedUsername), idService, {} as never, { notifyNewApplication: async () => {} } as never, db, service);
		list = new ListEndpoint(serverMeta as MiMeta, repo(MiRegistrationApplication), review, service);
		approve = new ApproveEndpoint(config, serverMeta as MiMeta, signup, { sendTemplateEmail: async () => {} } as never);
		reject = new RejectEndpoint(serverMeta as MiMeta, db, review, { send: async () => ({ emailSent: true, notificationStatus: 'sent' }) } as never, service);
		changePassword = new ChangePassword(repo(MiUserProfile), {} as never);
		deleteAccountService = new DeleteAccountService(
			serverMeta as MiMeta, repo(MiUser), { deliverToKnownSharedInboxes: async () => {} } as never,
			{ isLocalUser: () => true, genLocalUserUri: () => 'https://hata.example/users/x' } as never, { addContext: (v: unknown) => v, renderDelete: () => ({}) } as never,
			{ createDeleteAccountJob: () => {} } as never, { publishInternalEvent: () => {} } as never, {} as never, {} as never, { cleanup: async () => {} } as never,
			service, { getLogger: () => ({ error: () => {} }) } as never,
		);

		// 履歴・通知・メールを残すところは、ここでは見ない
		const signinService = { signin: (_request: unknown, reply: { code: (status: number) => void }, user: MiUser) => { reply.code(200); return { finished: true, id: user.id, i: user.token }; } } as never;
		const limiter = { limit: async () => null } as never;
		const signins = { insert: async () => {} } as never;
		signinApi = new SigninApiService(config, serverMeta as MiMeta, repo(MiUser), repo(MiUserProfile), repo(MiUserSecurityKey), signins, idService, limiter, signinService, {} as never, {} as never, {} as never);
		server = Fastify();
		server.register(new SigninWithConcrntApiService(config, repo(MiUserProfile), repo(MiUserSecurityKey), signins, idService, limiter, signinService, {} as never, {} as never, service, new LoggerService()).createServer);
		await server.ready();
	}, 30000);
	afterEach(async () => { await server.close(); });

	const root = { id: 'root' } as never;
	const links = async () => await db.query('SELECT "ccid","userId","applicationId","linkedAt" FROM "hata_concrnt_signin" ORDER BY "ccid"') as { ccid: string; userId: string | null; applicationId: string | null; linkedAt: Date }[];
	const applications = async () => await db.query('SELECT * FROM "registration_application" ORDER BY "id"') as { id: string; status: string; username: string; hashedPassword: string; userId: string | null; approvedAt: Date | null }[];
	const identity = (ccid: string) => ({ ccid, name: 'ふゆ', domain: 'concrnt.example' });
	const issue = async (ccid: string) => (await service.proofs.issue('identity', identity(ccid))).proofToken;
	const send = async (extra: object = {}) => {
		const n = ++seq;
		return await apply.exec({ username: `applicant${n}`, password: PASSWORD, reason: '参加したいです', email: `applicant${n}@example.test`, ...extra }, null, null, null);
	};
	const codeOf = (promise: Promise<unknown>) => promise.then(() => 'ok', e => e.code ?? String(e));
	/** 審査の一覧から、いまの revision を取って決める */
	const decide = async (endpoint: ApproveEndpoint | RejectEndpoint, applicationId: string) => {
		const pending = await list.exec({}, root, null, null) as { id: string; review: { revision: string } }[];
		return await (endpoint as { exec: (...args: unknown[]) => Promise<unknown> }).exec({ applicationId, revision: pending.find(x => x.id === applicationId)!.review.revision }, root, null, null);
	};
	const userOf = async (username: string) => await db.getRepository(MiUser).findOneByOrFail({ usernameLower: username.toLowerCase() });
	const signinWithPassword = async (username: string, password: string) => {
		let status = 0;
		const result = await signinApi.signin({ body: { username, password }, ip: '127.0.0.1', headers: {} } as never, { header: () => {}, code: (v: number) => { status = v; } } as never) as { id?: string };
		return { status, id: result.id };
	};
	const failOn = async (table: string, event: string) => {
		await db.query(`CREATE OR REPLACE FUNCTION "test_fail"() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'test failure' USING ERRCODE = 'check_violation'; END $$ LANGUAGE plpgsql`);
		await db.query(`CREATE TRIGGER "test_fail" BEFORE ${event} ON "${table}" FOR EACH ROW EXECUTE FUNCTION "test_fail"()`);
	};

	test('引換券ありで申請 → 承認 → コンカレントで初めてログイン → パスワードの変更が、正しいパスワードで通る', async () => {
		const app = createFakeConcrntApp();
		const post = async (path: string, body: object) => (await server.inject({ method: 'POST', url: '/' + path, payload: body })).json();
		const claims = { name: 'ふゆ' };

		const asked = await post('start', { purpose: 'apply' });
		await service.receivePost({ id_token: app.approve(asked.postUri, claims) });
		const verified = await post('status', { pollToken: asked.pollToken });
		expect(verified).toMatchObject({ status: 'verified', ccid: app.ccid });
		expect(await send({ username: 'NewComer', concrntProofToken: verified.proofToken })).toEqual({ success: true });
		expect(await service.proofs.read('identity', verified.proofToken)).toBeNull();

		const [application] = await applications();
		expect(application).toMatchObject({ status: 'pending', username: 'NewComer' });
		expect(await links()).toMatchObject([{ ccid: app.ccid, userId: null, applicationId: application.id }]);
		expect(await list.exec({}, root, null, null)).toMatchObject([{ id: application.id, concrnt: { ccid: app.ccid, name: 'ふゆ', domain: 'concrnt.example' } }]);

		expect(await decide(approve, application.id)).toEqual({ success: true, emailSent: true });
		const user = await userOf('newcomer');
		const [approved] = await applications();
		expect(approved).toMatchObject({ status: 'approved', userId: user.id });
		expect(await links()).toEqual([{ ccid: app.ccid, userId: user.id, applicationId: null, linkedAt: approved.approvedAt }]);
		expect(await list.exec({ status: 'approved' }, root, null, null)).toMatchObject([{ id: application.id, concrnt: null }]);

		const signin = await post('start', { purpose: 'signin' });
		await service.receivePost({ id_token: app.approve(signin.postUri, claims) });
		expect(await post('status', { pollToken: signin.pollToken })).toMatchObject({ status: 'signed-in', signinResponse: { id: user.id } });

		await expect(changePassword.exec({ currentPassword: 'wrong-password', newPassword: 'x' }, user as never, null, null)).rejects.toMatchObject({ code: 'INCORRECT_PASSWORD' });
		await changePassword.exec({ currentPassword: PASSWORD, newPassword: 'next-password' }, user as never, null, null);
		expect(await signinWithPassword('newcomer', 'next-password')).toEqual({ status: 200, id: user.id });
	});

	test.each(['argon2', 'bcrypt'])('%s のハッシュの申請を承認すると、パスワードでログインできる', async kind => {
		await send({ username: 'member' });
		const [application] = await applications();
		expect(application.hashedPassword).toMatch(/^\$argon2/);
		// 前の版で届いた申請
		if (kind === 'bcrypt') await db.query('UPDATE "registration_application" SET "hashedPassword" = $1', [await bcrypt.hash(PASSWORD, 8)]);
		const [{ hashedPassword }] = await applications();
		await decide(approve, application.id);
		const user = await userOf('member');
		const passwordOf = async () => (await db.getRepository(MiUserProfile).findOneByOrFail({ userId: user.id })).password;
		expect(await passwordOf()).toBe(hashedPassword);
		expect((await signinWithPassword('member', 'wrong-password')).status).toBe(403);
		expect(await signinWithPassword('member', PASSWORD)).toEqual({ status: 200, id: user.id });
		await vi.waitFor(async () => expect(await passwordOf()).toMatch(/^\$argon2/));
		expect(await signinWithPassword('member', PASSWORD)).toEqual({ status: 200, id: user.id });
	});

	test('連携済みの ID なら CONCRNT_ALREADY_LINKED で、申請の行も残らない', async () => {
		await service.link('u1', identity('con1a'));
		const before = await links();
		const concrntProofToken = await issue('con1a');
		expect(await codeOf(send({ concrntProofToken }))).toBe('CONCRNT_ALREADY_LINKED');
		expect(await applications()).toEqual([]);
		expect(await links()).toEqual(before);
		expect(await service.proofs.read('identity', concrntProofToken)).not.toBeNull();
	});

	test.each(['違う申請', '同じ申請'])('同じ引換券で%sを同時に送っても、受け付けるのは 1 つで、もう片方は CONCRNT_ALREADY_LINKED', async kind => {
		for (let i = 0; i < 5; i++) {
			await db.query('DELETE FROM "registration_application"');
			const concrntProofToken = await issue('con1a');
			const same = kind === '同じ申請' ? { username: 'twice', email: 'twice@example.test' } : {};
			// どちらも引換券を読み終えてから書く形を、必ず作る
			let waiting = 0;
			let release!: () => void;
			const both = new Promise<void>(r => { release = r; });
			const read = service.proofs.read.bind(service.proofs);
			const spy = vi.spyOn(service.proofs, 'read').mockImplementation(async (k, t) => {
				const found = await read(k, t);
				if (++waiting === 2) release();
				await both;
				return found;
			});
			const results = await Promise.all([1, 2].map(() => codeOf(send({ ...same, concrntProofToken }))));
			spy.mockRestore();
			expect(results.toSorted()).toEqual(['CONCRNT_ALREADY_LINKED', 'ok']);
			expect(await applications()).toHaveLength(1);
			expect(await links()).toHaveLength(1);
		}
	});

	test('ID 名だけが同時の申請に取られたときは、今までどおりの失敗。引換券は残り、連携の行はできない', async () => {
		const concrntProofToken = await issue('con1a');
		const transaction = db.transaction.bind(db);
		const spy = vi.spyOn(db, 'transaction').mockImplementationOnce((async (fn: never) => {
			await send({ username: 'TAKEN' });
			return await transaction(fn);
		}) as never);
		expect(await codeOf(send({ username: 'taken', concrntProofToken }))).toBe('REGISTRATION_APPLICATION_SAVE_FAILED');
		spy.mockRestore();
		expect(await applications()).toHaveLength(1);
		expect(await links()).toEqual([]);
		expect(await service.proofs.read('identity', concrntProofToken)).not.toBeNull();
	});

	test.each([['取引の最後', 'moderation_log', 'INSERT'], ['連携の行の制約', 'hata_concrnt_signin', 'UPDATE']])('承認が%sで失敗すると、アカウントはできず、連携は申請のまま', async (_, table, event) => {
		await send({ username: 'member', concrntProofToken: await issue('con1a') });
		const before = { applications: await applications(), links: await links() };
		expect(before.links).toHaveLength(1);
		await failOn(table, event);
		await expect(decide(approve, before.applications[0].id)).rejects.toThrow('test failure');
		expect({ applications: await applications(), links: await links() }).toEqual(before);
		expect(await db.getRepository(MiUser).countBy({ usernameLower: 'member' })).toBe(0);
	});

	test('審査の間に ID が別のアカウントに移っていたら、連携なしで承認できる', async () => {
		await send({ username: 'member', concrntProofToken: await issue('con1a') });
		const [{ id }] = await applications();
		expect(await links()).toMatchObject([{ ccid: 'con1a', applicationId: id }]);
		await service.move('u2', identity('con1a'));
		expect(await list.exec({}, root, null, null)).toMatchObject([{ id, concrnt: null }]);
		expect(await decide(approve, id)).toMatchObject({ success: true });
		expect(await links()).toMatchObject([{ ccid: 'con1a', userId: 'u2', applicationId: null }]);
		expect(await service.show((await userOf('member')).id)).toBeNull();
	});

	test('承認と、別のアカウントへの変更が同時でも、どちらも通り、行は変更した人の 1 つになる', async () => {
		for (let i = 0; i < 5; i++) {
			await db.query('DELETE FROM "hata_concrnt_signin"');
			await send({ username: `member${i}`, concrntProofToken: await issue('con1a') });
			const { id } = (await applications()).find(x => x.status === 'pending')!;
			expect(await links()).toMatchObject([{ ccid: 'con1a', applicationId: id }]);
			const results = await Promise.all([codeOf(decide(approve, id)), codeOf(service.move('u2', identity('con1a')))]);
			expect(results).toEqual(['ok', 'ok']);
			expect(await links()).toMatchObject([{ ccid: 'con1a', userId: 'u2', applicationId: null }]);
		}
	});

	test('許可が切のときも、承認で連携が移り、拒否で消える', async () => {
		await send({ username: 'yes', concrntProofToken: await issue('con1a') });
		await send({ username: 'no', concrntProofToken: await issue('con1b') });
		serverMeta.enableConcrntSignin = false;
		for (const application of await applications()) await decide(application.username === 'yes' ? approve : reject, application.id);
		expect(await links()).toMatchObject([{ ccid: 'con1a', userId: (await userOf('yes')).id }]);
	});

	test('拒否すると行が消え、同じ ID で申請し直せる。拒否が失敗したら残る', async () => {
		await send({ concrntProofToken: await issue('con1a') });
		const [{ id }] = await applications();
		await failOn('moderation_log', 'INSERT');
		await expect(decide(reject, id)).rejects.toThrow('test failure');
		expect(await links()).toMatchObject([{ applicationId: id }]);
		await db.query('DROP TRIGGER "test_fail" ON "moderation_log"');
		expect(await decide(reject, id)).toMatchObject({ success: true });
		expect(await links()).toEqual([]);
		expect(await send({ concrntProofToken: await issue('con1a') })).toEqual({ success: true });
		expect(await links()).toHaveLength(1);
	});

	test('定期の掃除：30 日たった審査中の申請と一緒に行が消え、新しい申請と人の連携は残る', async () => {
		for (const ccid of ['con1old', 'con1new']) await send({ username: ccid, concrntProofToken: await issue(ccid) });
		await service.link('u1', identity('con1user'));
		await db.query('UPDATE "registration_application" SET "createdAt" = $1 WHERE "username" = $2', [new Date(Date.now() - 31 * DAY), 'con1old']);
		// 90 日で消える拒否済みの申請。拒否したときに行は消えている
		await send({ username: 'rejected', concrntProofToken: await issue('con1rejected') });
		await decide(reject, (await applications()).find(x => x.username === 'rejected')!.id);
		await db.query(`UPDATE "registration_application" SET "createdAt" = $1 WHERE "status" = 'rejected'`, [new Date(Date.now() - 91 * DAY)]);
		const repo = (entity: never) => db.getRepository(entity) as never;
		await new CleanProcessorService(
			{ deactivateAntennaThreshold: 0 } as Config, repo(MiUserIp as never), repo(MiAntenna as never), repo(MiRegistrationApplication as never), repo(MiRoleAssignment as never),
			repo(MiHatadyNotification as never), repo(MiHataigoChatMessage as never),
			{ logger: { createSubLogger: () => ({ info: () => {}, succ: () => {} }) } } as never, { cleanOutdatedGames: () => {} } as never, idService, db,
		).process();
		await vi.waitFor(async () => expect((await applications()).map(x => x.username)).toEqual(['con1new']));
		expect((await links()).map(x => x.ccid)).toEqual(['con1new', 'con1user']);
	});

	test('アカウントを削除すると、実際に消えるのを待たずに行が消え、同じ ID をほかの人が使える', async () => {
		await service.link('u1', identity('con1a'));
		await service.link('u2', identity('con1b'));
		await deleteAccountService.deleteAccount({ id: 'u1', host: null });
		expect((await db.getRepository(MiUser).findOneByOrFail({ id: 'u1' })).isDeleted).toBe(true);
		expect((await links()).map(x => x.ccid)).toEqual(['con1b']);
		expect(await send({ concrntProofToken: await issue('con1a') })).toEqual({ success: true });
	});

	describe('メールのリンクでのパスワードのリセット', () => {
		const NEXT = 'next-password';
		const repo = <T extends object>(entity: new (...args: never[]) => T) => db.getRepository(entity) as never;
		let token: string;
		const reset = () => new ResetPassword(repo(MiPasswordResetRequest), db, idService, service).exec({ token, password: NEXT }, null, null, null) as Promise<unknown>;
		const start = (userId = 'u1', password = PASSWORD) => new LinkStart(repo(MiUserProfile), {} as never, service).exec({ password }, { id: userId } as never, null, null) as Promise<{ postUri: string; pollToken: string }>;
		const status = (pollToken: string) => new LinkStatus(service).exec({ pollToken }, { id: 'u1' } as never, null, null) as Promise<{ status: string; proofToken: string }>;
		const confirm = (proofToken: string) => new LinkConfirm(service).exec({ proofToken }, { id: 'u1' } as never, null, null) as Promise<{ status: string }>;
		const passwordIs = async (password: string) => await argon2.verify((await db.getRepository(MiUserProfile).findOneByOrFail({ userId: 'u1' })).password!, password);
		const requests = async () => await db.getRepository(MiPasswordResetRequest).count();
		const request = async () => {
			token = randomUUID();
			await db.getRepository(MiPasswordResetRequest).insert({ id: idService.gen(), token, userId: 'u1' });
		};

		beforeEach(async () => {
			await db.getRepository(MiUserProfile).update({ userId: 'u1' }, { password: await argon2.hash(PASSWORD) });
			await request();
		});

		test('本人の連携だけを外し、外したことを答える。連携が無ければ false。どちらもリンクは使い終わる', async () => {
			await service.link('u1', identity('con1a'));
			await service.link('u2', identity('con1b'));
			expect(await reset()).toEqual({ concrntSigninUnlinked: true });
			expect((await links()).map(x => x.ccid)).toEqual(['con1b']);
			expect(await passwordIs(NEXT)).toBe(true);
			expect(await requests()).toBe(0);
			await expect(reset()).rejects.toThrow();
			await request();
			expect(await reset()).toEqual({ concrntSigninUnlinked: false });
		});

		test('許可が切のときも外す', async () => {
			await service.link('u1', identity('con1a'));
			serverMeta.enableConcrntSignin = false;
			expect(await reset()).toEqual({ concrntSigninUnlinked: true });
			expect(await links()).toEqual([]);
		});

		test.each(['連携の行の削除', '解除の印', 'リンクの片付け'])('%sに失敗したら、パスワードも変わらず、同じリンクでやり直せる', async where => {
			await service.link('u1', identity('con1a'));
			const before = await links();
			if (where === '連携の行の削除') await failOn('hata_concrnt_signin', 'DELETE');
			if (where === 'リンクの片付け') await failOn('password_reset_request', 'DELETE');
			const down = vi.spyOn(redis, 'set');
			if (where === '解除の印') down.mockRejectedValue(new Error('Connection is closed.'));
			await expect(reset()).rejects.toThrow();
			expect(await links()).toEqual(before);
			expect(await passwordIs(PASSWORD)).toBe(true);
			expect(await requests()).toBe(1);
			down.mockRestore();
			for (const table of ['hata_concrnt_signin', 'password_reset_request']) await db.query(`DROP TRIGGER IF EXISTS "test_fail" ON "${table}"`);
			expect(await reset()).toEqual({ concrntSigninUnlinked: true });
			expect(await links()).toEqual([]);
			expect(await passwordIs(NEXT)).toBe(true);
		});

		test('リセットの前に始めた連携の要求と、受け取っていた引換券は使えない', async () => {
			const app = createFakeConcrntApp();
			const [waiting, seen] = [await start(), await start()];
			for (const s of [waiting, seen]) await service.receivePost({ id_token: app.approve(s.postUri) });
			const { proofToken } = await status(seen.pollToken);
			const move = (await service.proofs.issue('move', { ...identity('con1a'), userId: 'u1', startedAt: Date.now() })).proofToken;
			expect(await reset()).toEqual({ concrntSigninUnlinked: false });
			expect(await codeOf(status(waiting.pollToken))).toBe('CONCRNT_REQUEST_EXPIRED');
			expect(await codeOf(confirm(proofToken))).toBe('CONCRNT_PROOF_EXPIRED');
			expect(await codeOf(service.move('u1', identity('con1a'), (await service.proofs.read('move', move))!.startedAt).catch(e => { throw Object.assign(e, { code: e.reason }); }))).toBe('proofExpired');
			expect(await links()).toEqual([]);
		});

		test('リセットと「連携する」が同時でも、どちらの順でも連携は残らない', async () => {
			for (let i = 0; i < 10; i++) {
				await request();
				const { proofToken } = await service.proofs.issue('link', { ...identity('con1a'), userId: 'u1', startedAt: Date.now() });
				await Promise.all([reset(), confirm(proofToken).catch(() => {})]);
				expect(await links()).toEqual([]);
				await new Promise(resolve => setTimeout(resolve, 5));
			}
		});

		test('前のパスワードで本人を確かめている間にリセットが済んだら、その要求では連携できない', async () => {
			const app = createFakeConcrntApp();
			const startRequest = service.start.bind(service);
			vi.spyOn(service, 'start').mockImplementationOnce(async input => {
				await reset();
				await new Promise(resolve => setTimeout(resolve, 5));
				return await startRequest(input);
			});
			const started = await start();
			await service.receivePost({ id_token: app.approve(started.postUri) });
			expect(await codeOf(status(started.pollToken))).toBe('CONCRNT_REQUEST_EXPIRED');
			// 新しいパスワードで始めたものは連携できる
			const again = await start('u1', NEXT);
			await service.receivePost({ id_token: app.approve(again.postUri) });
			expect(await confirm((await status(again.pollToken)).proofToken)).toEqual({ status: 'linked' });
		});

		test('設定でのパスワードの変更では、連携が残る', async () => {
			await service.link('u1', identity('con1a'));
			await changePassword.exec({ currentPassword: PASSWORD, newPassword: NEXT }, { id: 'u1' } as never, null, null);
			expect(await passwordIs(NEXT)).toBe(true);
			expect(await links()).toMatchObject([{ ccid: 'con1a', userId: 'u1' }]);
		});
	});

	test('行が残ったままアカウントの実際の削除だけが動いても（Redis と DB の失敗のあとなど）、行は一緒に消える', async () => {
		await service.link('u1', identity('con1a'));
		await service.link('u2', identity('con1b'));
		const empty = { find: async () => [] } as never;
		await new DeleteAccountProcessorService(
			db.getRepository(MiUser) as never, db.getRepository(MiUserProfile) as never, empty, empty, empty, { isRemoteUser: () => false } as never, {} as never, {} as never, {} as never,
			{ logger: { createSubLogger: () => ({ info: () => {}, succ: () => {} }) } } as never, {} as never, { publishInternalEvent: () => {} } as never, { cleanup: async () => {} } as never,
		).process({ data: { user: { id: 'u1' }, soft: false } } as never);
		expect((await links()).map(x => x.ccid)).toEqual(['con1b']);
	});
});
