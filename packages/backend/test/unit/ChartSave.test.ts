/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import type { DataSource, EntitySchema } from 'typeorm';
import type Logger from '@/logger.js';
import Chart from '@/core/chart/core.js';

const schema = {
	count: {},
	user: { uniqueIncrement: true },
} as const;

type Diff = { count?: number; user?: string[] };
type Row = { id: number; span: string; group: string | null; date: number; ___count: number; ___user: number; unique_temp___user: string[] };
type Update = { row: Row; set: Record<string, number | (() => string)> };

class GroupedChart extends Chart<typeof schema> {
	constructor(db: DataSource) {
		super(db, async () => () => {}, { info: () => {} } as unknown as Logger, 'saveTest', schema, true);
	}

	protected async tickMajor() { return {}; }
	protected async tickMinor() { return {}; }

	public add(group: string | null, diff: Diff) {
		this.commit(structuredClone(diff), group);
	}
}

/** 問い合わせを 1 回ごとに数える、DB の代わり。group を指定しない検索は、今の時刻のどれかの行を返す（本物と同じ） */
function setup(onQuery: (kind: string, group: string | null) => Promise<void> = () => new Promise(resolve => setImmediate(resolve))) {
	const rows: Row[] = [];
	const updates: Update[] = [];
	const stats = { inFlight: 0, maxInFlight: 0, queries: 0 };

	const query = async <R>(kind: string, group: string | null, result: () => R): Promise<R> => {
		stats.queries++;
		stats.maxInFlight = Math.max(stats.maxInFlight, ++stats.inFlight);
		try {
			await onQuery(kind, group);
			return result();
		} finally {
			stats.inFlight--;
		}
	};

	const getRepository = (entity: EntitySchema) => {
		const span = entity.options.name;
		const find = (group: string | null, date?: number) => rows.find(row => row.span === span && (group == null || row.group === group) && (date == null || row.date === date)) ?? null;
		return {
			extend() { return this; },
			findOneBy: (where: { date: number; group?: string }) => query('find', where.group ?? null, () => find(where.group ?? null, where.date)),
			findOne: ({ where }: { where: { group?: string } }) => query('latest', where.group ?? null, () => find(where.group ?? null)),
			insertOne: (values: Partial<Row>) => query('insert', values.group ?? null, () => {
				const row = { ___count: 0, ___user: 0, unique_temp___user: [], group: null, ...values, span, id: rows.length + 1 } as Row;
				rows.push(row);
				return row;
			}),
			createQueryBuilder() {
				let set: Update['set'];
				let row: Row;
				return {
					update() { return this; },
					set(value: Update['set']) { set = value; return this; },
					where(_: string, { id }: { id: number }) { row = rows[id - 1]; return this; },
					execute: () => query('update', row.group, () => { updates.push({ row, set }); }),
				};
			},
		};
	};

	return { chart: new GroupedChart({ getRepository } as unknown as DataSource), rows, updates, stats };
}

const evaluate = ({ row, set }: Update) => ({
	span: row.span,
	group: row.group,
	set: Object.fromEntries(Object.entries(set).map(([k, v]) => [k, typeof v === 'function' ? v() : v])),
});

const byKey = (a: ReturnType<typeof evaluate>, b: ReturnType<typeof evaluate>) => `${a.group}/${a.span}`.localeCompare(`${b.group}/${b.span}`);

describe('Chart.save', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test('group が null の差分は全グループに入り、届いた順も変わらない', async () => {
		const { chart, updates } = setup();
		const groups = ['a', 'b', 'c', 'd', 'e', 'f'];
		for (const group of groups) chart.add(group, { count: 1 });
		await chart.save();
		updates.length = 0;

		const buffer: { group: string | null; diff: Diff }[] = [];
		for (let i = 0; i < 200; i++) {
			const group = i % 7 === 3 ? null : groups[(i * 5) % groups.length];
			buffer.push({ group, diff: { count: i % 4 - 1, user: [`u${i % 23}`, `v${i}`] } });
		}
		for (const { group, diff } of buffer) chart.add(group, diff);
		await chart.save();

		// 期待する値は、元の書き方（グループごとに buffer 全体を絞り込む）で求める。
		// null のグループは、今の時刻にある最初の行（a）を選び、その行のグループの差分も入る
		const expected = [...groups, 'a'].flatMap(group => {
			const diffs = buffer.filter(q => q.group == null || q.group === group).map(q => q.diff);
			const count = diffs.reduce((sum, diff) => sum + (diff.count ?? 0), 0);
			const user = diffs.flatMap(diff => diff.user ?? []);
			return ['ChartXsaveTest', 'ChartDayXsaveTest'].map(span => ({
				span, group,
				set: {
					...(count === 0 ? {} : { ___count: count > 0 ? `LEAST("___count"::bigint + ${count}, 2147483647)` : `GREATEST("___count"::bigint - ${-count}, -2147483648)` }),
					unique_temp___user: `array_cat("unique_temp___user", ARRAY[${user.map(u => `'${u}'`).join(',')}]::varchar[])`,
					___user: new Set(user).size,
				},
			}));
		});
		expect(updates.map(evaluate).sort(byKey)).toEqual(expected.sort(byKey));
	});

	test('グループが多くても、差分を見る回数は差分の数に比例する', async () => {
		const { chart, updates } = setup();
		const size = 10000;
		let reads = 0;
		(chart as unknown as { buffer: unknown[] }).buffer = Array.from({ length: size }, (_, i) => ({
			diff: { count: 1 },
			get group() { reads++; return `g${i % 4000}`; },
		}));
		await chart.save();
		expect(updates).toHaveLength(4000 * 2);
		expect(reads).toBeLessThanOrEqual(size * 3);
	});

	test('同時に出す問い合わせは 8 本まで', async () => {
		const { chart, updates, stats } = setup();
		for (let i = 0; i < 100; i++) chart.add(`g${i}`, { count: 1 });
		await chart.save();
		expect(updates).toHaveLength(200);
		expect(stats.maxInFlight).toBeLessThanOrEqual(8);
	});

	test('保存の途中に届いた差分は、次の保存で書く', async () => {
		let added = false;
		const { chart, updates } = setup(async kind => {
			if (kind === 'update' && !added) {
				added = true;
				// まだ順番が来ていないグループ・書き終えたグループ・新しいグループ
				for (const group of ['g0', 'g19', 'new']) chart.add(group, { count: 100 });
			}
		});
		for (let i = 0; i < 20; i++) chart.add(`g${i}`, { count: 1 });
		await chart.save();
		expect(updates).toHaveLength(40);
		expect(updates.map(evaluate).every(({ set }) => set.___count === 'LEAST("___count"::bigint + 1, 2147483647)')).toBe(true);

		updates.length = 0;
		await chart.save();
		expect(updates.map(evaluate).map(({ group, set }) => `${group} ${set.___count}`).sort()).toEqual(
			['g0', 'g19', 'new'].flatMap(group => Array(2).fill(`${group} LEAST("___count"::bigint + 100, 2147483647)`)).sort());
	});

	test('1 つのグループが失敗しても残りは書き、失敗を伝え、書けなかった差分は持ち越さない', async () => {
		let failing = true;
		const { chart, updates, stats } = setup(async (_, group) => {
			if (failing && group === 'g1') throw new Error('write failed');
		});
		for (let i = 0; i < 30; i++) chart.add(`g${i}`, { count: 1 });
		await expect(chart.save()).rejects.toThrow('write failed');
		await vi.waitFor(() => expect(new Set(updates.map(u => u.row.group)).size).toBe(29));

		failing = false;
		updates.length = 0;
		const before = stats.queries;
		await chart.save();
		expect(updates).toHaveLength(0);
		expect(stats.queries).toBe(before);
	});

	test('保存の途中で時間が変わっても、全グループを始めた時刻の集計に入れる', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 0, 1, 23, 59, 59) });
		const { chart, rows } = setup(async kind => {
			if (kind === 'update') vi.setSystemTime(Date.UTC(2026, 0, 2, 0, 0, 1));
		});
		for (let i = 0; i < 20; i++) chart.add(`g${i}`, { count: 1 });
		await chart.save();
		expect(rows).toHaveLength(40);
		expect(new Set(rows.map(row => `${row.span} ${row.date}`))).toEqual(new Set([
			`ChartXsaveTest ${Date.UTC(2026, 0, 1, 23) / 1000}`,
			`ChartDayXsaveTest ${Date.UTC(2026, 0, 1) / 1000}`,
		]));
	});
});
