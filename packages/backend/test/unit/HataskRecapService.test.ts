/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HataskRecapError, HataskRecapService } from '@/core/HataskRecapService.js';
import { HataskRecapSettingsError } from '@/misc/hatask-recap.js';
import type { HataskRecapGlobal, HataskRecapPersonal, HataskRecapSettings } from '@/misc/hatask-recap.js';

const settings: HataskRecapSettings = { startsAt: '2026-12-15T00:00:00.000Z', endsAt: '2027-01-16T00:00:00.000Z', year: 2026 };
const now = new Date('2026-12-20T03:00:00Z');
const personal = { version: 1, year: 2026, title: { id: 'mypace', value: null } } as unknown as HataskRecapPersonal;
const global = (year = 2026) => ({ version: 1, year, computedAt: now.toISOString(), notes: { total: 12 } }) as unknown as HataskRecapGlobal;

type Row = { makeCount: number; createdAt: Date; data: unknown };

function fixture(options: { settings?: HataskRecapSettings | null; limit?: number; rows?: Record<string, Row>; insertResult?: unknown[] } = {}) {
	const meta = { hataskRecap: options.settings === undefined ? settings : options.settings };
	const cache = new Map<string, string>();
	const redis = {
		get: vi.fn(async (key: string) => cache.get(key) ?? null),
		set: vi.fn(async (key: string, value: string) => { cache.set(key, value); return 'OK'; }),
	};
	const rows = new Map(Object.entries(options.rows ?? {}));
	const sql: string[] = [];
	const db = {
		query: vi.fn(async (text: string, params: unknown[]) => {
			sql.push(text);
			if (text.includes('INSERT INTO hatask_recap')) {
				if (options.insertResult) return options.insertResult;
				const [, userId, year, createdAt, data, limit] = params as [string, string, number, Date, string, number];
				const key = `${userId}:${year}`;
				const row = rows.get(key);
				if (row && row.makeCount >= limit) return [];
				const next = { makeCount: (row?.makeCount ?? 0) + 1, createdAt, data: JSON.parse(data) };
				rows.set(key, next);
				return [{ makeCount: next.makeCount, createdAt }];
			}
			if (text.includes('FROM hatask_recap')) {
				const [userId, year] = params as [string, number];
				const row = rows.get(`${userId}:${year}`);
				return row ? [row] : [];
			}
			throw new Error(`unexpected SQL: ${text}`);
		}),
	};
	const metaService = { update: vi.fn(async (data: Record<string, unknown>) => ({ ...meta, ...data })) };
	const roleService = { getUserPolicies: vi.fn(async () => ({ hataRecapLimit: options.limit ?? 3 })) };
	const idService = { gen: vi.fn(() => 'recap-id') };
	const stats = {
		collectPersonal: vi.fn(async () => personal),
		collectGlobal: vi.fn(async (year: number) => global(year)),
	};
	const service = new HataskRecapService(meta as never, redis as never, db as never, metaService as never, roleService as never, idService as never, stats as never);
	return { service, meta, cache, redis, db, sql, rows, metaService, roleService, stats };
}

const reason = async (promise: Promise<unknown>) => {
	try {
		await promise;
	} catch (error) {
		expect(error).toBeInstanceOf(HataskRecapError);
		return (error as HataskRecapError).reason;
	}
	throw new Error('did not throw');
};

describe('HataskRecapService の期間と回数', () => {
	test('設定が無いと status は使えず、create は notActive', async () => {
		const f = fixture({ settings: null });
		expect(await f.service.getStatus('u1', now)).toEqual({ active: false, year: null, startsAt: null, endsAt: null, limit: 3, used: 0, remaining: 0, createdAt: null });
		expect(await reason(f.service.create('u1', now))).toBe('notActive');
		expect(f.stats.collectPersonal).not.toHaveBeenCalled();
	});

	test('期間の終わりちょうどは notActive', async () => {
		const f = fixture();
		expect(await reason(f.service.create('u1', new Date(settings.endsAt)))).toBe('notActive');
		expect(await reason(f.service.show('u1', new Date(settings.endsAt)))).toBe('notActive');
		expect((await f.service.getStatus('u1', new Date(settings.endsAt))).active).toBe(false);
	});

	test('上限が 0 なら、集計せずに limitReached', async () => {
		const f = fixture({ limit: 0 });
		expect(await reason(f.service.create('u1', now))).toBe('limitReached');
		expect(f.stats.collectPersonal).not.toHaveBeenCalled();
		expect(f.sql.some(s => s.includes('INSERT'))).toBe(false);
	});

	test('作った回数が上限に届いていたら、集計せずに limitReached', async () => {
		const f = fixture({ rows: { 'u1:2026': { makeCount: 3, createdAt: now, data: personal } } });
		expect(await reason(f.service.create('u1', now))).toBe('limitReached');
		expect(f.stats.collectPersonal).not.toHaveBeenCalled();
	});

	test('集計が落ちたら INSERT せず、回数は増えない', async () => {
		const f = fixture();
		const broken = new Error('stats failed');
		f.stats.collectPersonal.mockRejectedValueOnce(broken);
		await expect(f.service.create('u1', now)).rejects.toBe(broken);
		expect(f.sql.some(s => s.includes('INSERT'))).toBe(false);
		expect((await f.service.getStatus('u1', now)).used).toBe(0);
	});

	test('同時に押されて INSERT が 0 行なら limitReached', async () => {
		const f = fixture({ insertResult: [] });
		expect(await reason(f.service.create('u1', now))).toBe('limitReached');
	});

	test('作れたら used は RETURNING の makeCount', async () => {
		const f = fixture({ rows: { 'u1:2026': { makeCount: 1, createdAt: new Date('2026-12-16T00:00:00Z'), data: personal } } });
		const result = await f.service.create('u1', now);
		expect(result).toEqual({ year: 2026, createdAt: now.toISOString(), used: 2, personal, global: global() });
		const insert = f.db.query.mock.calls.find(([text]) => text.includes('INSERT INTO hatask_recap'));
		expect(insert?.[0]).toContain('WHERE hatask_recap."makeCount" < $6');
		expect(insert?.[1]).toEqual(['recap-id', 'u1', 2026, now, JSON.stringify(personal), 3]);
	});

	test('status の remaining は上限から作った数を引いた数', async () => {
		const createdAt = new Date('2026-12-16T00:00:00Z');
		const f = fixture({ rows: { 'u1:2026': { makeCount: 1, createdAt, data: personal } } });
		expect(await f.service.getStatus('u1', now)).toEqual({ active: true, year: 2026, startsAt: settings.startsAt, endsAt: settings.endsAt, limit: 3, used: 1, remaining: 2, createdAt: createdAt.toISOString() });
	});

	test('show は作っていなければ notFound、作っていれば保存した personal といまの global', async () => {
		const f = fixture();
		expect(await reason(f.service.show('u1', now))).toBe('notFound');
		const createdAt = new Date('2026-12-16T00:00:00Z');
		f.rows.set('u1:2026', { makeCount: 2, createdAt, data: personal });
		expect(await f.service.show('u1', now)).toEqual({ year: 2026, createdAt: createdAt.toISOString(), used: 2, personal, global: global() });
	});

	test('前の年の行があっても、次の年は 0 から数え、前の年の Recap は見せない', async () => {
		const next = { startsAt: '2027-12-15T00:00:00.000Z', endsAt: '2028-01-16T00:00:00.000Z', year: 2027 };
		const at = new Date('2027-12-20T03:00:00Z');
		const f = fixture({ settings: next, rows: { 'u1:2026': { makeCount: 3, createdAt: now, data: personal } } });
		expect(await f.service.getStatus('u1', at)).toMatchObject({ active: true, year: 2027, used: 0, remaining: 3, createdAt: null });
		expect(await reason(f.service.show('u1', at))).toBe('notFound');
		expect((await f.service.create('u1', at)).used).toBe(1);
		expect(f.stats.collectPersonal).toHaveBeenCalledWith('u1', 2027, { start: new Date('2026-12-31T15:00:00Z'), end: at });
	});
});

describe('HataskRecapService の全体の数字と設定', () => {
	test('全体の数字は Redis にあれば集め直さず、無ければ同時に呼ばれても 1 回だけ集める', async () => {
		const f = fixture();
		f.cache.set('hatask:recap:global:v1:2026', JSON.stringify({ ...global(), notes: { total: 99 } }));
		expect((await f.service.getGlobal(2026, now)).notes.total).toBe(99);
		expect(f.stats.collectGlobal).not.toHaveBeenCalled();
		f.cache.clear();
		const [a, b] = await Promise.all([f.service.getGlobal(2026, now), f.service.getGlobal(2026, now)]);
		expect(a).toEqual(global());
		expect(b).toEqual(global());
		expect(f.stats.collectGlobal).toHaveBeenCalledTimes(1);
		expect(f.redis.set).toHaveBeenCalledWith('hatask:recap:global:v1:2026', JSON.stringify(global()), 'EX', 604800);
	});

	test('Redis の古い形や違う年の値は使わない', async () => {
		const f = fixture();
		f.cache.set('hatask:recap:global:v1:2026', JSON.stringify({ ...global(), version: 0 }));
		await f.service.getGlobal(2026, now);
		f.cache.set('hatask:recap:global:v1:2026', JSON.stringify(global(2025)));
		await f.service.getGlobal(2026, now);
		f.cache.set('hatask:recap:global:v1:2026', 'broken');
		await f.service.getGlobal(2026, now);
		expect(f.stats.collectGlobal).toHaveBeenCalledTimes(3);
	});

	test('refreshGlobal は期間の中だけ作り直して上書きし、期間の外では何もしない', async () => {
		const f = fixture();
		f.cache.set('hatask:recap:global:v1:2026', JSON.stringify(global()));
		expect(await f.service.refreshGlobal(now)).toBe(true);
		expect(f.stats.collectGlobal).toHaveBeenCalledTimes(1);
		expect(await f.service.refreshGlobal(new Date(settings.endsAt))).toBe(false);
		expect(f.stats.collectGlobal).toHaveBeenCalledTimes(1);
	});

	test('設定を変えると MetaService.update に正しい値が渡る・全部 null で消える', async () => {
		const f = fixture();
		expect(await f.service.updateSettings({ startsAt: '2026-12-15T09:00:00+09:00', endsAt: '2027-01-16T00:00:00Z', year: 2026 })).toEqual(settings);
		expect(f.metaService.update).toHaveBeenLastCalledWith({ hataskRecap: settings });
		expect(await f.service.updateSettings({ startsAt: null, endsAt: null, year: null })).toBeNull();
		expect(f.metaService.update).toHaveBeenLastCalledWith({ hataskRecap: null });
		await expect(f.service.updateSettings({ startsAt: settings.endsAt, endsAt: settings.startsAt, year: 2026 })).rejects.toBeInstanceOf(HataskRecapSettingsError);
		expect(f.metaService.update).toHaveBeenCalledTimes(2);
	});

	test('保存された設定が壊れていれば使えない', async () => {
		const f = fixture({ settings: { startsAt: 'x', endsAt: settings.endsAt, year: 2026 } });
		expect(f.service.getSettings()).toBeNull();
		expect(await reason(f.service.create('u1', now))).toBe('notActive');
	});
});
