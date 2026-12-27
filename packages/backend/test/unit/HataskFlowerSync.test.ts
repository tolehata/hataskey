/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import SyncEndpoint from '@/server/api/endpoints/hatask/flowers/sync.js';
import { HATASK_LEGACY_FLOWER_MAX } from '@/server/api/endpoints/hatask/flowers/_shared.js';
import { hataskSqlite } from '../hatask-sqlite.js';

const owner = { id: 'owner' } as never;
const legacy = { clientFlowerId: 'flower', emoji: '🌷', name: 'Old client', hanakotoba: '', harvestedAt: '2026-09-20T00:00:00.000Z' };

function fixture(options: { alreadyHarvested?: boolean; concurrentHarvest?: boolean } = {}) {
	let locked = false, pendingHarvest = false;
	let authoritative = options.alreadyHarvested ?? false;
	let publicName = authoritative ? 'Server harvest' : '';
	const steps: string[] = [];
	let values: { name: string }[] = [];
	const qb = {
		insert: () => qb, into: () => qb, orUpdate: () => qb,
		values: (rows: typeof values) => { values = rows; return qb; },
		execute: vi.fn(async () => { steps.push('legacy-write'); publicName = values[0].name; }),
	};
	const manager = {
		query: vi.fn(async (sql: string, params: unknown[]) => {
			if (sql.startsWith('SELECT pg_advisory')) {
				expect(params).toEqual(['hatask-flower:owner']);
				steps.push('wallet-lock'); locked = true; return [];
			}
			if (!sql.startsWith('SELECT id FROM hatask_flower_harvest')) return sql.includes('count(*)') ? [{ count: 0 }] : [];
			steps.push('authoritative-read');
			const rows = authoritative ? [{ id: 'flower' }] : [];
			// A V2 harvest reaches its wallet lock immediately after this SELECT.
			if (options.concurrentHarvest) {
				if (locked) pendingHarvest = true;
				else { authoritative = true; publicName = 'Server harvest'; }
			}
			return rows;
		}),
		getRepository: () => ({ createQueryBuilder: () => qb }),
		transaction: async (callback: (m: unknown) => Promise<unknown>) => {
			try { return await callback(manager); } finally {
				locked = false;
				if (pendingHarvest) { authoritative = true; publicName = 'Server harvest'; }
			}
		},
	};
	const endpoint = new SyncEndpoint({ manager, createQueryBuilder: () => qb } as never, { gen: () => 'generated' } as never);
	return { endpoint, steps, qb, name: () => publicName };
}

describe('legacy flower sync and server harvest', () => {
	test('cannot overwrite a V2 harvest committed between the legacy read and write', async () => {
		const f = fixture({ concurrentHarvest: true });
		await f.endpoint.exec({ flowers: [legacy] }, owner, null, null);
		expect(f.name()).toBe('Server harvest');
		expect(f.steps).toEqual(['wallet-lock', 'authoritative-read', 'legacy-write']);
	});

	test('skips already-authoritative IDs without rewriting their public projection', async () => {
		const f = fixture({ alreadyHarvested: true });
		expect(await f.endpoint.exec({ flowers: [legacy] }, owner, null, null)).toEqual({ synced: 0 });
		expect(f.qb.execute).not.toHaveBeenCalled();
		expect(f.name()).toBe('Server harvest');
	});

	test('still imports legacy records, retaining the last duplicate payload', async () => {
		const f = fixture();
		expect(await f.endpoint.exec({ flowers: [legacy, { ...legacy, name: 'Newest legacy' }] }, owner, null, null)).toEqual({ synced: 1 });
		expect(f.name()).toBe('Newest legacy');
	});
});

describe('古い画面からの花の同期で受け取る範囲', () => {
	const now = new Date('2026-12-20T00:00:00.000Z');
	const v2 = '2026-09-26T00:00:00.000Z';

	// 花の育成がサーバーに移ったあとの DB。画面を開くと財布と台帳ができてから同期が走る。
	function database(startedAt: string | null = v2) {
		vi.useFakeTimers({ toFake: ['Date'], now });
		const { sql, query } = hataskSqlite(`
			CREATE TABLE hatask_flower (id TEXT, "userId" TEXT, "clientFlowerId" TEXT, emoji TEXT, name TEXT, hanakotoba TEXT, "harvestedAt" TEXT, PRIMARY KEY("userId","clientFlowerId"));
			CREATE TABLE hatask_flower_harvest (id TEXT PRIMARY KEY, "userId" TEXT);
			CREATE TABLE hatask_drop_ledger ("userId" TEXT, "createdAt" TEXT);
		`);
		if (startedAt != null) sql.prepare('INSERT INTO hatask_drop_ledger VALUES (?,?),(?,?)').run('someone', startedAt, 'owner', now.toISOString());
		let rows: Record<string, unknown>[] = [], updated: string[] = [];
		const qb = {
			insert: () => qb, into: () => qb,
			values: (value: typeof rows) => { rows = value; return qb; },
			orUpdate: (columns: string[]) => { updated = columns; return qb; },
			execute: async () => {
				for (const row of rows) query(`INSERT INTO hatask_flower VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT("userId","clientFlowerId") DO UPDATE SET ${updated.map(name => `"${name}"=excluded."${name}"`).join(',')}`,
					[row.id, row.userId, row.clientFlowerId, row.emoji, row.name, row.hanakotoba, row.harvestedAt]);
			},
		};
		const manager = {
			query: async (statement: string, params: unknown[]) => statement.startsWith('SELECT pg_advisory') ? [] : query(statement, params),
			getRepository: () => ({ createQueryBuilder: () => qb }),
			transaction: async (run: (m: unknown) => Promise<unknown>) => run(manager),
		};
		const endpoint = new SyncEndpoint({ manager } as never, { gen: () => 'id' } as never);
		const sync = (...flowers: Partial<typeof legacy>[]) => endpoint.exec({ flowers: flowers.map(flower => ({ ...legacy, ...flower })) }, owner, null, null);
		const stored = () => query('SELECT "clientFlowerId",name,"harvestedAt" FROM hatask_flower ORDER BY "clientFlowerId"');
		return { sql, sync, stored };
	}

	afterEach(() => { vi.useRealTimers(); });

	test('移る前の花は、久しぶりに開いた人の分も受け取る', async () => {
		const f = database();
		expect(await f.sync({ clientFlowerId: 'a' }, { clientFlowerId: 'b', harvestedAt: '2026-09-25T23:59:59.000Z' })).toEqual({ synced: 2 });
		expect(f.stored()).toHaveLength(2);
	});

	test('移ったあとの日時の新しい花と、未来の日時の花は受け取らない', async () => {
		const f = database();
		expect(await f.sync({ clientFlowerId: 'ok' }, { clientFlowerId: 'today', harvestedAt: '2026-12-19T00:00:00.000Z' }, { clientFlowerId: 'future', harvestedAt: '9999-01-01T00:00:00.000Z' })).toEqual({ synced: 1 });
		expect(f.stored().map(row => row.clientFlowerId)).toEqual(['ok']);
		// まだだれも新しい花を育てていないサーバーでは、今日までの花を受け取り、未来の花だけを断る
		const fresh = database(null);
		expect(await fresh.sync({ clientFlowerId: 'today', harvestedAt: '2026-12-20T00:01:00.000Z' }, { clientFlowerId: 'future', harvestedAt: '2026-12-21T00:00:00.000Z' })).toEqual({ synced: 1 });
	});

	test('同期済みの花の改名は通し、収穫の日時は動かさない', async () => {
		const f = database();
		f.sql.prepare('INSERT INTO hatask_flower VALUES (?,?,?,?,?,?,?)').run('id', 'owner', 'flower', '🌷', '前の名前', '', '2026-10-05T00:00:00.000Z');
		expect(await f.sync({ name: '新しい名前', harvestedAt: '2026-12-19T00:00:00.000Z' })).toEqual({ synced: 1 });
		expect(f.stored()).toEqual([{ clientFlowerId: 'flower', name: '新しい名前', harvestedAt: new Date('2026-10-05T00:00:00.000Z') }]);
	});

	test('サーバーの収穫記録に無い花は、1 人あたりの数までにする。同期済みの花の更新は止めない', async () => {
		const f = database();
		const insert = f.sql.prepare('INSERT INTO hatask_flower VALUES (?,?,?,?,?,?,?)');
		for (let i = 0; i < HATASK_LEGACY_FLOWER_MAX - 1; i++) insert.run('id', 'owner', `old${i}`, '🌷', '花', '', legacy.harvestedAt);
		// 収穫記録のある花と、ほかの人の花は数えない
		insert.run('id', 'owner', 'harvested', '🌷', '花', '', now.toISOString());
		insert.run('id', 'other', 'theirs', '🌷', '花', '', legacy.harvestedAt);
		f.sql.exec(`INSERT INTO hatask_flower_harvest VALUES ('harvested', 'owner')`);
		expect(await f.sync({ clientFlowerId: 'new1' }, { clientFlowerId: 'new2' }, { clientFlowerId: 'old0', name: '改名' })).toEqual({ synced: 2 });
		expect(await f.sync({ clientFlowerId: 'new2' })).toEqual({ synced: 0 });
		expect(f.stored().filter(row => row.name === '改名')).toHaveLength(1);
	});
});
