/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { DataSource, getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import { loadConfig } from '@/config.js';
import '@/models/_.js';
import '@/models/HataskFlowerV2.js';
import { isConcurrentIndexMigrationEnabled } from '../../migration/js/migration-config.js';
import { NoteIdIndexForPinAndFavorite1780059833698 } from '../../migration/1780059833698-NoteIdIndexForPinAndFavorite.js';
import { NoteLowerTextStatistics1798000000000 } from '../../migration/1798000000000-note-lower-text-statistics.js';
import { NoteChannelIdIndex1798000100000 } from '../../migration/1798000100000-note-channel-id-index.js';
import { NoteReactionUserIdIndex1798000200000 } from '../../migration/1798000200000-note-reaction-user-id-index.js';
import { UserUsernameLowerPatternIndex1798000300000 } from '../../migration/1798000300000-user-username-lower-pattern-index.js';
import { RenoteMutingIndex1798000400000 } from '../../migration/1798000400000-renote-muting-index.js';
import { HataskHatadyIndexes1798000500000 } from '../../migration/1798000500000-hatask-hatady-indexes.js';
import { ChatMessageUriIndex1798000600000 } from '../../migration/1798000600000-chat-message-uri-index.js';
import { DropReplacedIndexes1798200000000 } from '../../migration/1798200000000-drop-replaced-indexes.js';
import { HashtagNamePatternIndex1798300300000 } from '../../migration/1798300300000-hashtag-name-pattern-index.js';

// build していない環境でも移行のファイルを読めるようにする（索引の移行は設定ファイルの中身を使わない）
vi.mock('../../built/config.js', () => ({ path: '' }));

const FLAG = 'CHERRYPICK_MIGRATION_CREATE_INDEX_CONCURRENTLY';
const UPSTREAM_FLAG = 'MISSKEY_MIGRATION_CREATE_INDEX_CONCURRENTLY';
const SCHEMA = 'hata_index_migration_test';

const migrations = [
	NoteLowerTextStatistics1798000000000,
	NoteChannelIdIndex1798000100000,
	NoteReactionUserIdIndex1798000200000,
	UserUsernameLowerPatternIndex1798000300000,
	RenoteMutingIndex1798000400000,
	HataskHatadyIndexes1798000500000,
	ChatMessageUriIndex1798000600000,
	DropReplacedIndexes1798200000000,
	HashtagNamePatternIndex1798300300000,
];

// 移行の前の表と、関わる索引だけを本番と同じ名前で用意する
const BEFORE = `
	CREATE TABLE "note" ("id" varchar(32) PRIMARY KEY, "text" text, "channelId" varchar(32));
	CREATE INDEX "IDX_f22169eb10657bded6d875ac8f" ON "note" ("channelId");
	CREATE TABLE "note_reaction" ("id" varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "noteId" varchar(32) NOT NULL);
	CREATE INDEX "IDX_13761f64257f40c5636d0ff95e" ON "note_reaction" ("userId");
	CREATE TABLE "user" ("id" varchar(32) PRIMARY KEY, "usernameLower" varchar(128) NOT NULL);
	CREATE INDEX "IDX_a27b942a0d6dcff90e3ee9b5e8" ON "user" ("usernameLower");
	CREATE TABLE "hashtag" ("id" varchar(32) PRIMARY KEY, "name" varchar(128) NOT NULL);
	CREATE UNIQUE INDEX "IDX_347fec870eafea7b26c8a73bac" ON "hashtag" ("name");
	CREATE TABLE "renote_muting" ("id" varchar(32) PRIMARY KEY, "muterId" varchar(32) NOT NULL, "muteeId" varchar(32) NOT NULL);
	CREATE TABLE "muting" ("id" varchar(32) PRIMARY KEY, "muterId" varchar(32) NOT NULL, "muteeId" varchar(32) NOT NULL);
	CREATE INDEX "IDX_93060675b4a79a577f31d260c6" ON "muting" ("muterId");
	CREATE INDEX "IDX_ec96b4fed9dae517e0dbbe0675" ON "muting" ("muteeId");
	CREATE INDEX "IDX_renote_muting_muterId" ON "muting" ("muterId");
	CREATE INDEX "IDX_renote_muting_muteeId" ON "muting" ("muteeId");
	CREATE TABLE "hatask_flower_notice" ("userId" varchar(32), "type" varchar(32), "sourceId" varchar(64), "sentAt" timestamptz, PRIMARY KEY ("userId", "type", "sourceId"));
	CREATE TABLE "hatady_media_reaction" ("id" varchar(32) PRIMARY KEY, "sessionId" varchar(32));
	CREATE TABLE "hatady_notification" ("id" varchar(32) PRIMARY KEY, "logId" varchar(32), "commentId" varchar(32), "mediaSessionId" varchar(32));
	CREATE TABLE "chat_message" ("id" varchar(32) PRIMARY KEY, "uri" varchar(512));
	INSERT INTO "chat_message" SELECT 'm' || lpad(i::text, 3, '0'), CASE WHEN i % 4 = 0 THEN 'https://remote.example/notes/' || i END FROM generate_series(1, 200) i;
	INSERT INTO "chat_message" VALUES ('m999', 'https://remote.example/notes/8');
	INSERT INTO "note" SELECT 'n' || i, 'text ' || i, CASE WHEN i % 10 = 0 THEN 'c1' END FROM generate_series(1, 200) i;
	INSERT INTO "renote_muting" VALUES ('r1', 'u1', 'u2'), ('r2', 'u1', 'u2');
`;

describe('並行して索引を作る旗', () => {
	afterEach(() => { vi.unstubAllEnvs(); });

	test.each([FLAG, UPSTREAM_FLAG])('%s のどちらの名前でも効く', async name => {
		vi.stubEnv(FLAG, '');
		vi.stubEnv(UPSTREAM_FLAG, '');
		expect(isConcurrentIndexMigrationEnabled()).toBe(false);
		expect(new NoteIdIndexForPinAndFavorite1780059833698().transaction).toBeUndefined();

		vi.stubEnv(name, '1');
		expect(isConcurrentIndexMigrationEnabled()).toBe(true);
		const migration = new NoteIdIndexForPinAndFavorite1780059833698();
		expect(migration.transaction).toBe(false);
		const query = vi.fn().mockResolvedValue([]);
		await migration.up({ query });
		expect(query.mock.calls.filter(([sql]) => sql.startsWith('CREATE INDEX CONCURRENTLY'))).toHaveLength(2);
	});
});

describe('高速化の索引の移行', () => {
	let db: DataSource;
	let runner: QueryRunner;

	beforeAll(async () => {
		const config = loadConfig();
		db = await new DataSource({ type: 'postgres', host: config.db.host, port: config.db.port, username: config.db.user, password: config.db.pass, database: config.db.db }).initialize();
		runner = db.createQueryRunner();
	});

	afterAll(async () => {
		await runner.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
		await runner.release();
		await db.destroy();
	});

	beforeEach(async () => {
		vi.stubEnv(UPSTREAM_FLAG, '');
		await runner.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
		await runner.query(`CREATE SCHEMA "${SCHEMA}"`);
		await runner.query(`SET search_path TO "${SCHEMA}"`);
		await runner.query(BEFORE);
	});

	afterEach(() => { vi.unstubAllEnvs(); });

	async function indexes(): Promise<Map<string, string>> {
		const rows: { name: string; def: string; indisvalid: boolean }[] = await runner.query(`
			SELECT c.relname AS name, pg_get_indexdef(i.indexrelid) AS def, i.indisvalid
			FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
			WHERE c.relnamespace = $1::regnamespace`, [SCHEMA]);
		expect(rows.filter(row => !row.indisvalid)).toEqual([]);
		return new Map(rows.map(row => [row.name, row.def]));
	}

	async function run(direction: 'up' | 'down', inTransaction: boolean) {
		for (const Migration of direction === 'up' ? migrations : migrations.toReversed()) {
			if (inTransaction) await runner.startTransaction();
			await new Migration()[direction](runner);
			if (inTransaction) await runner.commitTransaction();
		}
	}

	async function plan(sql: string): Promise<string> {
		const rows: Record<string, string>[] = await runner.query(`EXPLAIN (COSTS OFF) ${sql}`);
		return rows.map(row => row['QUERY PLAN']).join('\n');
	}

	// revert は、旗があってもトランザクションの中で走る
	test.each(['', '1'])('旗が「%s」でも up・やり直し・down が通り、down で元の索引に戻る', async flag => {
		vi.stubEnv(FLAG, flag);
		const before = await indexes();

		await run('up', flag !== '1');
		const after = await indexes();
		await run('up', flag !== '1');
		expect(await indexes()).toEqual(after);

		expect([...before.keys()].filter(name => !after.has(name)).sort()).toEqual(['IDX_13761f64257f40c5636d0ff95e', 'IDX_renote_muting_muteeId', 'IDX_renote_muting_muterId']);
		expect([...after.keys()].filter(name => !before.has(name)).sort()).toEqual([
			'IDX_hata_chat_message_uri',
			'IDX_hata_hashtag_name_pattern',
			'IDX_hata_note_channelId_id',
			'IDX_hata_note_reaction_userId_id',
			'IDX_hata_renote_muting_muterId_muteeId',
			'IDX_hata_user_usernameLower_pattern',
			'IDX_hatady_media_reaction_session',
			'IDX_hatady_notification_commentId',
			'IDX_hatady_notification_logId',
			'IDX_hatady_notification_media_session',
			'IDX_hatask_flower_notice_pending',
		]);
		expect(await runner.query('SELECT stxname FROM pg_statistic_ext WHERE stxnamespace = $1::regnamespace', [SCHEMA])).toEqual([{ stxname: 'STAT_hata_note_lower_text' }]);
		// 重複したミュートの行も消さない
		expect(await runner.query('SELECT id FROM "renote_muting" ORDER BY id')).toEqual([{ id: 'r1' }, { id: 'r2' }]);
		// 同じ uri のチャットの行も消さない
		expect(await runner.query(`SELECT id FROM "chat_message" WHERE "uri" = 'https://remote.example/notes/8' ORDER BY id`)).toEqual([{ id: 'm008' }, { id: 'm999' }]);

		await run('down', true);
		expect(await indexes()).toEqual(before);
	});

	test('CONCURRENTLY の失敗で残った無効な索引を作り直す', async () => {
		// 重複する値への一意な索引は途中で失敗し、無効な索引が残る
		await expect(runner.query('CREATE UNIQUE INDEX CONCURRENTLY "IDX_hata_note_channelId_id" ON "note" ("channelId")')).rejects.toThrow();
		for (const flag of ['1', '']) {
			vi.stubEnv(FLAG, flag);
			await new NoteChannelIdIndex1798000100000().up(runner);
			expect((await indexes()).get('IDX_hata_note_channelId_id')).toContain('("channelId", id DESC) WHERE ("channelId" IS NOT NULL)');
			await runner.query('DROP INDEX "IDX_hata_note_channelId_id"');
			await expect(runner.query('CREATE UNIQUE INDEX CONCURRENTLY "IDX_hata_note_channelId_id" ON "note" ("channelId")')).rejects.toThrow();
		}
	});

	test.each(['', '1'])('チャットの uri の索引は、旗が「%s」のとき、残った無効な索引も作り直し、作成・削除の文が旗に合う', async flag => {
		vi.stubEnv(FLAG, flag);
		const before = await indexes();
		await expect(runner.query('CREATE UNIQUE INDEX CONCURRENTLY "IDX_hata_chat_message_uri" ON "chat_message" ("uri")')).rejects.toThrow();
		expect(await runner.query(`SELECT indisvalid FROM pg_index WHERE indexrelid = '"IDX_hata_chat_message_uri"'::regclass`)).toEqual([{ indisvalid: false }]);

		const migration = new ChatMessageUriIndex1798000600000();
		expect(migration.transaction).toBe(flag === '1' ? false : undefined);
		const query = vi.spyOn(runner, 'query');
		const step = async (direction: 'up' | 'down') => {
			query.mockClear();
			if (flag !== '1') await runner.startTransaction();
			await migration[direction](runner);
			if (flag !== '1') await runner.commitTransaction();
			return query.mock.calls.map(([sql]) => sql).filter(sql => /^(CREATE|DROP) INDEX/.test(sql));
		};
		const option = flag === '1' ? 'CONCURRENTLY ' : '';
		const drop = `DROP INDEX ${option}IF EXISTS "IDX_hata_chat_message_uri"`;
		try {
			expect(await step('up')).toEqual([drop, `CREATE INDEX ${option}"IDX_hata_chat_message_uri" ON "chat_message" ("uri") WHERE "uri" IS NOT NULL`]);
			const created = (await indexes()).get('IDX_hata_chat_message_uri');
			expect(created).toMatch(/^CREATE INDEX .* USING btree \(uri\) WHERE \(uri IS NOT NULL\)$/);
			expect(await step('up')).toEqual([]);
			expect(await step('down')).toEqual([drop]);
			expect(await indexes()).toEqual(before);
		} finally {
			query.mockRestore();
		}
	});

	test('チャットの uri で引いた結果は、索引の前と後で変わらない', async () => {
		const uris = ['https://remote.example/notes/8', 'https://remote.example/notes/12', 'https://remote.example/notes/13', ''];
		const find = () => Promise.all(uris.map(uri => runner.query('SELECT * FROM "chat_message" WHERE "uri" = $1 LIMIT 1', [uri])));
		const before = await find();
		expect(before.map(rows => rows.length)).toEqual([1, 1, 0, 0]);
		await new ChatMessageUriIndex1798000600000().up(runner);
		await runner.query('SET enable_seqscan = off');
		try {
			expect(await find()).toEqual(before);
		} finally {
			await runner.query('RESET enable_seqscan');
		}
	});

	test('対象の問い合わせが新しい索引で引ける', async () => {
		await run('up', true);
		// 小さな表でも、条件と並びに合う索引を選ばせる
		await runner.query('SET enable_seqscan = off; SET enable_bitmapscan = off; SET enable_sort = off');
		try {
			for (const [sql, index] of [
				[`SELECT * FROM "note" WHERE "channelId" = 'c1' AND "id" < 'n9' ORDER BY "id" DESC LIMIT 10`, 'IDX_hata_note_channelId_id'],
				[`SELECT * FROM "note_reaction" WHERE "userId" = 'u1' ORDER BY "id" DESC LIMIT 10`, 'IDX_hata_note_reaction_userId_id'],
				[`SELECT * FROM "user" WHERE "usernameLower" LIKE 'ab\\_c%'`, 'IDX_hata_user_usernameLower_pattern'],
				[`SELECT * FROM "hashtag" WHERE "name" LIKE 'ab\\_c%'`, 'IDX_hata_hashtag_name_pattern'],
				[`SELECT "muteeId" FROM "renote_muting" WHERE "muterId" = 'u1'`, 'IDX_hata_renote_muting_muterId_muteeId'],
				[`SELECT * FROM "chat_message" WHERE "uri" = 'https://remote.example/notes/8' LIMIT 1`, 'IDX_hata_chat_message_uri'],
				[`SELECT * FROM "hatask_flower_notice" WHERE "sentAt" IS NULL AND "type" = ANY('{a,b}'::varchar[]) LIMIT 1000`, 'IDX_hatask_flower_notice_pending'],
				[`SELECT * FROM "hatady_media_reaction" WHERE "sessionId" IN ('s1', 's2')`, 'IDX_hatady_media_reaction_session'],
				[`SELECT * FROM "hatady_notification" WHERE "logId" = 'l1'`, 'IDX_hatady_notification_logId'],
				[`SELECT * FROM "hatady_notification" WHERE "commentId" = 'c1'`, 'IDX_hatady_notification_commentId'],
				[`SELECT * FROM "hatady_notification" WHERE "mediaSessionId" = 'm1'`, 'IDX_hatady_notification_media_session'],
			]) {
				const text = await plan(sql);
				expect(text, sql).toContain(`"${index}"`);
			}
		} finally {
			await runner.query('RESET enable_seqscan; RESET enable_bitmapscan; RESET enable_sort');
		}
	});

	test('LOWER(text) の統計で、当たる件数を見誤らない', async () => {
		const estimate = async () => {
			const [row] = await runner.query(`EXPLAIN (FORMAT JSON) SELECT * FROM "note" WHERE LOWER("text") LIKE '%text%'`);
			return row['QUERY PLAN'][0].Plan['Plan Rows'] as number;
		};
		await runner.query('ANALYZE "note"');
		expect(await estimate()).toBeLessThan(20);
		await new NoteLowerTextStatistics1798000000000().up(runner);
		expect(await estimate()).toBeGreaterThan(150);
	});

	test('entity の宣言が、移行で作る索引の名前・一意・条件と合う', async () => {
		await run('up', true);
		const created = await indexes();
		const declared = getMetadataArgsStorage().indices.filter(index => index.name != null && created.has(index.name));
		expect(declared.map(index => index.name).sort()).toEqual([...created.keys()].filter(name => name.startsWith('IDX_hata')).sort());
		for (const index of declared) {
			expect(index.unique ?? false).toBe(false);
			const where = created.get(index.name!)!.match(/ WHERE \((.+)\)$/)?.[1];
			expect(index.where).toBe(where);
		}
	});
});
