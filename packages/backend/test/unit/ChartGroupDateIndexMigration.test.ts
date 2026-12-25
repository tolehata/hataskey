/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { entities } from '@/core/chart/entities.js';
import { ChartGroupDateIndex1798100000000 } from '../../migration/1798100000000-chart-group-date-index.js';

const mode = vi.hoisted(() => ({ concurrently: false }));
vi.mock('../../migration/js/migration-config.js', () => ({ isConcurrentIndexMigrationEnabled: () => mode.concurrently }));

async function run(direction: 'up' | 'down', found: { indisvalid: boolean }[] = [], isTransactionActive = false): Promise<string[]> {
	const query = vi.fn(async (sql: string) => sql.startsWith('SELECT') ? found : undefined);
	await new ChartGroupDateIndex1798100000000()[direction]({ query, isTransactionActive });
	return query.mock.calls.map(call => call[0]).filter(sql => !sql.startsWith('SELECT'));
}

describe('ChartGroupDateIndex1798100000000', () => {
	beforeEach(() => {
		mode.concurrently = false;
	});

	test('グループ付きのチャートの表すべてに、entity と同じ名前・同じ並びで作る', async () => {
		const expected = entities
			.map(entity => entity.options)
			.filter(options => 'group' in options.columns && !options.tableName!.includes('__test')) // 試験用の表は本番に無い
			.map(options => {
				const index = options.indices!.find(index => index.name != null)!;
				expect(index.columns).toEqual(['group', 'date']);
				expect(index.unique ?? false).toBe(false);
				return `CREATE INDEX "${index.name}" ON "${options.tableName}" ("group", "date" DESC)`;
			});
		expect(expected).toHaveLength(12);
		expect((await run('up')).sort()).toEqual(expected.sort());
	});

	test('(date, group) の一意は残し、グループの無い表には足さない', () => {
		for (const { options } of entities) {
			const columns = 'group' in options.columns ? ['date', 'group'] : ['date'];
			expect(options.indices![0]).toEqual({ columns, unique: true });
			expect(options.uniques).toEqual([{ columns }]);
			expect(options.indices).toHaveLength(columns.length);
		}
	});

	test.each([false, true])('有効な索引があれば飛ばし、途中の失敗で残った無効な索引は作り直す（CONCURRENTLY: %s）', async concurrently => {
		mode.concurrently = concurrently;
		const word = concurrently ? 'INDEX CONCURRENTLY' : 'INDEX';
		expect(new ChartGroupDateIndex1798100000000().transaction).toBe(concurrently ? false : undefined);
		expect(await run('up', [{ indisvalid: true }])).toEqual([]);
		const created = await run('up');
		expect(created).toHaveLength(12);
		expect(created.every(statement => statement.startsWith(`CREATE ${word} "`))).toBe(true);
		const remade = await run('up', [{ indisvalid: false }]);
		expect(remade).toHaveLength(24);
		expect(remade.every((statement, i) => statement.startsWith(i % 2 === 0 ? `DROP ${word} IF EXISTS` : `CREATE ${word} "`))).toBe(true);
	});

	// migration:revert は、旗があってもトランザクションの中で走る。その中では CONCURRENTLY を使えない
	test('トランザクションの中の down は CONCURRENTLY を付けない', async () => {
		mode.concurrently = true;
		expect((await run('down', [], true)).every(statement => statement.startsWith('DROP INDEX IF EXISTS'))).toBe(true);
	});

	test('down は足した索引だけを消す', async () => {
		const names = (sql: string[]) => sql.map(statement => /"(IDX_[^"]+)"/.exec(statement)![1]).sort();
		const down = await run('down');
		expect(down.every(statement => statement.startsWith('DROP INDEX IF EXISTS'))).toBe(true);
		expect(names(down)).toEqual(names(await run('up')));
	});

	test.each([false, true])('本物の DB で当て直しても entity と差が出ず、down で足す前に戻る（CONCURRENTLY: %s）', async concurrently => {
		mode.concurrently = concurrently;
		const config = loadConfig();
		const db = new DataSource({
			type: 'postgres',
			host: config.db.host,
			port: config.db.port,
			username: config.db.user,
			password: config.db.pass,
			database: config.db.db,
			synchronize: true,
			dropSchema: true,
			entities,
		});
		await db.initialize();
		const queryRunner = db.createQueryRunner();
		try {
			const pending = async () => (await db.driver.createSchemaBuilder().log()).upQueries.map(({ query }) => query);
			const definitions = async (): Promise<string[]> => (await queryRunner.query(`SELECT indexdef FROM pg_indexes WHERE indexname LIKE 'IDX%_group_date' AND tablename NOT LIKE '%test%'`)).map((row: { indexdef: string }) => row.indexdef);
			const migration = new ChartGroupDateIndex1798100000000();
			expect(await pending()).toEqual([]);

			await queryRunner.startTransaction();
			await migration.down(queryRunner);
			await queryRunner.commitTransaction();
			expect(await definitions()).toEqual([]);
			expect(await pending()).toHaveLength(12);

			await migration.up(queryRunner);
			await migration.up(queryRunner); // 途中で止まったあとの、やり直し
			expect(await pending()).toEqual([]);
			const created = await definitions();
			expect(created).toHaveLength(12);
			expect(created.every(definition => definition.endsWith('USING btree ("group", date DESC)'))).toBe(true);
		} finally {
			await queryRunner.release();
			await db.destroy();
		}
	});
});
