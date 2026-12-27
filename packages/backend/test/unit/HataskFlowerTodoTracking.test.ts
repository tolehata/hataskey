/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HATASK_FLOWER_REMOVED_TODO_MAX, HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { hataskSqlite } from '../hatask-sqlite.js';

vi.mock('@/core/NotificationService.js', () => ({ NotificationService: class {} }));

type Todo = { id: string; text: string; done: boolean };
const minute = 60_000;
const todo = (id: string, done = false): Todo => ({ id, text: `やること ${id}`, done });

// ToDo の初出の記録とごほうびの台帳だけを、実際の SQL で動かす。
function fixture() {
	const { sql, query } = hataskSqlite(`
		CREATE TABLE hatask_flower_todo ("userId" TEXT, id TEXT, "createdAt" TEXT, PRIMARY KEY("userId",id));
		CREATE TABLE hatask_drop_ledger ("userId" TEXT, source TEXT, "sourceId" TEXT, day TEXT, title TEXT, "createdAt" TEXT, PRIMARY KEY("userId",source,"sourceId"));
	`);
	const reads: number[] = [];
	const wallet = { userId: 'owner', drops: 0, timezone: 'Asia/Tokyo', flower: { id: 'f', speciesId: 'legacy', season: 'winter', memory: [], startedAt: Date.now(), lastGrowthAt: Date.now(), totalMinutes: 0, targetMinutes: 1000, progress: 0 }, seeds: [], rareSeeds: [] };
	let todos: Todo[] = [];
	const manager = { query: async (statement: string, params: unknown[] = []) => {
		if (statement.startsWith('SELECT * FROM hatask_drop_wallet')) return [wallet];
		if (statement.startsWith('SELECT value FROM registry_item')) return [{ value: todos }];
		if (/hatask_flower_todo|hatask_drop_ledger/.test(statement)) {
			const rows = query(statement, params);
			if (/^SELECT id,"createdAt" FROM hatask_flower_todo/.test(statement)) reads.push(rows.length);
			return rows;
		}
		return [];
	} };
	const service = new HataskFlowerV2Service({ transaction: async (run: (m: typeof manager) => unknown) => run(manager) } as never, { gen: () => 'id' } as never, {} as never);
	vi.spyOn(service as never as { festival: () => Promise<unknown> }, 'festival').mockResolvedValue({});
	const save = async (next: Todo[]) => {
		const previous = todos;
		todos = next;
		return service.onTodosCommitted(manager as never, 'owner', previous, next);
	};
	const count = (userId = 'owner') => (sql.prepare('SELECT count(*) AS n FROM hatask_flower_todo WHERE "userId"=?').get(userId) as { n: number }).n;
	return { sql, reads, save, count, show: () => service.show('owner') };
}

describe('ToDo の初出の記録', () => {
	beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-20T03:00:00Z') }); });
	afterEach(() => { vi.useRealTimers(); });

	test('保存でも状態の読みでも、要る ToDo の行だけを読む', async () => {
		const f = fixture();
		const insert = f.sql.prepare('INSERT INTO hatask_flower_todo VALUES (?,?,?)');
		for (let i = 0; i < 100; i++) insert.run('owner', `old${i}`, '2026-12-01T00:00:00.000Z');
		await f.save([todo('a'), todo('b')]);
		expect(f.reads).toEqual([]);
		vi.setSystemTime(Date.now() + 31 * minute);
		expect(await f.save([todo('a', true), todo('b')])).toEqual({ a: { granted: true } });
		expect(f.reads).toEqual([1]);
		const { todoRewards } = await f.show();
		expect(f.reads).toEqual([1, 2]);
		expect(todoRewards).toEqual({ a: { granted: true, why: 'rewarded' }, b: { granted: false } });
	});

	test('毎回 ToDo を差し替えても、記録は今の ToDo と一定の数までしか残らない', async () => {
		const f = fixture();
		f.sql.prepare('INSERT INTO hatask_flower_todo VALUES (?,?,?)').run('other', 'x', '2026-01-01T00:00:00.000Z');
		const kept = todo('kept');
		for (let round = 0; round < 5; round++) {
			vi.setSystemTime(Date.now() + minute);
			await f.save([kept, ...Array.from({ length: 3000 }, (_, i) => todo(`r${round}-${i}`))]);
		}
		expect(f.count()).toBe(3001 + HATASK_FLOWER_REMOVED_TODO_MAX);
		// 今ある ToDo の記録は、いちばん古くても消えない。ほかの人の記録にも触れない。
		expect(await f.save([{ ...kept, done: true }])).toEqual({ kept: { granted: false, why: 'young', left: 26 } });
		expect(f.count('other')).toBe(1);
	});

	test('消した ToDo を元に戻しても、待ち時間は最初からにならない', async () => {
		const f = fixture();
		await f.save([todo('a')]);
		vi.setSystemTime(Date.now() + 40 * 24 * 60 * minute);
		await f.save([]);
		await f.save([todo('b')]);
		await f.save([todo('a'), todo('b')]);
		expect(await f.save([todo('a', true), todo('b', true)])).toEqual({ a: { granted: true }, b: { granted: false, why: 'young', left: 30 } });
	});
});
