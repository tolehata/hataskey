/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { CleanProcessorService } from '@/queue/processors/CleanProcessorService.js';

vi.mock('@/core/ReversiService.js', () => ({ ReversiService: class {} }));
vi.mock('@/core/IdService.js', () => ({ IdService: class {} }));

const NOW = Date.parse('2026-11-25T00:00:00Z');

type Operator = { _type: string; _value: Date };

/** 実際の条件を行に当てはめて消す。条件が変われば、消える行も変わる */
function repository<T extends object>(rows: T[]) {
	return {
		rows,
		delete: vi.fn(async (where: Record<string, unknown>) => {
			const matches = (row: T) => Object.entries(where).every(([key, expected]) => {
				const actual = (row as Record<string, unknown>)[key];
				const { _type, _value } = expected as Operator;
				if (_type === 'lessThanOrEqual') return (actual as Date).getTime() <= _value.getTime();
				if (_type === 'lessThan') return (actual as Date).getTime() < _value.getTime();
				return actual === expected;
			});
			rows.splice(0, rows.length, ...rows.filter(row => !matches(row)));
		}),
		update: vi.fn(),
	};
}

function fixture(rows: { id: string; expiresAt: Date }[]) {
	const messages = repository(rows);
	const empty = () => repository<object>([]);
	const logger = { info: vi.fn(), succ: vi.fn(), error: vi.fn() };
	const historyDelete = vi.fn();
	const service = new CleanProcessorService(
		{ deactivateAntennaThreshold: 0 } as never, empty() as never, empty() as never, empty() as never,
		{ ...empty(), createQueryBuilder: () => { const qb = { where: () => qb, andWhere: () => qb, getMany: async () => [] }; return qb; } } as never,
		empty() as never, messages as never,
		{ logger: { createSubLogger: () => logger } } as never, { cleanOutdatedGames: vi.fn() } as never, {} as never,
		{ manager: { delete: historyDelete } } as never,
	);
	return { service, messages, logger, historyDelete };
}

afterEach(() => { vi.useRealTimers(); });

describe('廃止した HataIgo のチャットの保存期限', () => {
	test('期限を過ぎたものだけを毎日の整理で消す', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: NOW });
		const f = fixture([
			{ id: 'old', expiresAt: new Date(NOW - 86_400_000) },
			{ id: 'justExpired', expiresAt: new Date(NOW) },
			{ id: 'tomorrow', expiresAt: new Date(NOW + 1) },
			{ id: 'later', expiresAt: new Date(NOW + 30 * 86_400_000) },
		]);
		await f.service.process();
		expect(f.historyDelete.mock.calls[0][1].createdAt._value.getTime()).toBe(NOW - 15 * 86_400_000);
		expect(f.messages.rows.map(row => row.id)).toEqual(['tomorrow', 'later']);
		expect(f.logger.succ).toHaveBeenCalledTimes(1);

		vi.setSystemTime(NOW + 30 * 86_400_000);
		await f.service.process();
		expect(f.messages.rows).toEqual([]);
	});
});
