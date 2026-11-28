/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { meta as showMeta } from '@/server/api/endpoints/admin/hatask/flowers/festival/show.js';
import UpdateBoost, { meta as updateMeta } from '@/server/api/endpoints/admin/hatask/flowers/festival/update-boost.js';
import UpdateSchedule, { meta as scheduleMeta } from '@/server/api/endpoints/admin/hatask/flowers/festival/update.js';
import { festivalPourTotal, normalizeFestivalBoost, normalizeFestivalSchedule } from '@/core/hatask-flower-v2.js';

afterEach(() => vi.useRealTimers());

const season = { startsAt: new Date('2026-09-01T00:00:00+09:00'), endsAt: new Date('2026-12-01T00:00:00+09:00') };
const boost = { multiplier: 3, startsAt: '2026-10-10T09:00:00+09:00', endsAt: '2026-10-10T12:00:00+09:00' };
const now = new Date('2026-10-10T10:00:00+09:00');

describe('Hatask festival boost', () => {
	test('saves the current or a future boost in UTC within this season', () => {
		expect(normalizeFestivalBoost(boost, season, now)).toEqual({ multiplier: 3, startsAt: '2026-10-10T00:00:00.000Z', endsAt: '2026-10-10T03:00:00.000Z' });
		expect(normalizeFestivalBoost(boost, season, season.startsAt).multiplier).toBe(3);
	});

	test.each([
		{ multiplier: 1 }, { multiplier: 2.5 }, { multiplier: 100001 },
		{ startsAt: '2026-08-31T00:00:00Z' }, { endsAt: '2026-12-01T12:00:00Z' },
		{ startsAt: boost.endsAt }, { endsAt: now.toISOString() },
		{ startsAt: '2026-09-31T00:00:00Z' }, { endsAt: 'invalid' },
	])('rejects an invalid or expired boost %j', change => {
		expect(() => normalizeFestivalBoost({ ...boost, ...change }, season, now)).toThrow('invalidBoost');
	});

	test.each([
		['2026-10-09T23:59:59.999Z', 4, 5],
		['2026-10-10T00:00:00.000Z', 4, 7],
		['2026-10-10T02:59:59.999Z', 8, 10],
		['2026-10-10T03:00:00.000Z', 4, 5],
	] as const)('applies one pour at %s without exceeding the goal', (instant, total, expected) => {
		expect(festivalPourTotal(total, 10, boost, new Date(instant))).toBe(expected);
	});

	test('an unboosted festival counts one drop', () => {
		expect(festivalPourTotal(4, 10, null, now)).toBe(5);
	});
});

function festivalService(lockedAt = now) {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	const row = { id: '2026-autumn', season: 'autumn', total: 5, goal: 10, ...season, bloomedAt: null as Date | null, boost };
	const wallet = { userId: 'participant', drops: 4 };
	const requests = new Set<string>();
	const query = vi.fn(async (sql: string, args: unknown[] = []) => {
		if (sql.startsWith('SELECT * FROM hatask_drop_wallet')) return [wallet];
		if (sql.startsWith('SELECT * FROM hatask_flower_festival')) {
			if (sql.endsWith('FOR UPDATE')) vi.setSystemTime(lockedAt);
			return [{ ...row }];
		}
		if (sql.startsWith('SELECT target FROM hatask_flower_request')) return requests.has(String(args[1])) ? [{ target: 'festival' }] : [];
		if (sql.startsWith('INSERT INTO hatask_flower_request')) requests.add(String(args[1]));
		return [];
	});
	const db = { transaction: async (fn: (m: { query: typeof query }) => Promise<unknown>) => fn({ query }) };
	const service = new HataskFlowerV2Service(db as never, {} as never, {} as never);
	// The state response (growth, catalog and other unrelated queries) is covered by the seed eligibility tests.
	vi.spyOn(service as unknown as { state: () => Promise<unknown> }, 'state').mockResolvedValue({});
	return { row, wallet, query, service };
}

test('control panel requires a secure admin session and validates nullable boost input', async () => {
	for (const meta of [showMeta, updateMeta]) expect(meta).toMatchObject({ requireCredential: true, requireAdmin: true, secure: true });
	expect(showMeta.kind).toBe('read:admin:meta');
	expect(updateMeta.kind).toBe('write:admin:meta');
	const { service, query, row } = festivalService();
	const endpoint = new UpdateBoost(service);
	const call = (request: object) => endpoint.exec(request, { id: 'operator' } as never, null, null);
	await expect(call({ festivalId: row.id, boost: { multiplier: 4 } })).rejects.toMatchObject({ code: 'INVALID_PARAM' });
	await expect(call({ festivalId: '2026-spring', boost })).rejects.toMatchObject({ code: 'HATASK_FLOWER_FESTIVAL_CLOSED' });
	await expect(call({ festivalId: row.id, boost })).resolves.toMatchObject({ boost: { multiplier: 3, startsAt: '2026-10-10T00:00:00.000Z' } });
	await expect(call({ festivalId: row.id, boost: null })).resolves.toMatchObject({ boost: null });
	row.bloomedAt = now;
	await expect(call({ festivalId: row.id, boost: null })).rejects.toMatchObject({ code: 'HATASK_FLOWER_FESTIVAL_CLOSED' });
	expect(query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE hatask_flower_festival SET boost'))).toHaveLength(2);
	expect(query.mock.calls.some(([sql]) => sql.includes('hatask_drop_wallet') || sql.includes('hatask_flower_participant'))).toBe(false);
});

test('a boosted pour spends one drop, enters once and issues the usual full-bloom notices', async () => {
	const { service, wallet, row, query } = festivalService();
	row.total = 9;
	await service.pour(wallet.userId, 'festival', 'retry');
	await service.pour(wallet.userId, 'festival', 'retry');
	expect(wallet.drops).toBe(3);
	expect(query).toHaveBeenCalledWith(expect.stringContaining('WHERE id=$1 FOR UPDATE'), [row.id]);
	expect(query).toHaveBeenCalledWith(expect.stringContaining('SET total=$2'), [row.id, 10, now]);
	expect(query.mock.calls.filter(([sql]) => sql.startsWith('INSERT INTO hatask_flower_participant'))).toHaveLength(1);
	expect(query.mock.calls.filter(([sql]) => sql.includes("'hataskFestivalBloomed'"))).toHaveLength(1);
});

test('a pour that waits for the lock until the boost ends counts one drop', async () => {
	const { service, wallet, row, query } = festivalService(new Date(boost.endsAt));
	await service.pour(wallet.userId, 'festival', 'late');
	expect(query).toHaveBeenCalledWith(expect.stringContaining('SET total=$2'), [row.id, 6, null]);
});

test('waiting past the season boundary closes writes before any drop is spent', async () => {
	const { service, wallet, row } = festivalService(season.endsAt);
	await expect(service.pour(wallet.userId, 'festival', 'late')).rejects.toThrow('HATASK_FLOWER_FESTIVAL_CLOSED');
	expect(wallet.drops).toBe(4);
	await expect(service.updateFestivalBoost(row.id, null)).rejects.toThrow('closed');
});

// 旗鯖fork(2026-11-28 利用者の指示): 開催期間と目標数を管理画面から変える。期間が終わったあとでも、延ばして続けられる。
describe('Hatask festival schedule', () => {
	const festival = { total: 5 };
	const schedule = { startsAt: '2026-09-01T00:00:00+09:00', endsAt: '2026-12-20T00:00:00+09:00', goal: 100000 };

	test('accepts a period beyond the season and a goal up to 100,000', () => {
		expect(normalizeFestivalSchedule(schedule, festival)).toEqual({ startsAt: new Date('2026-08-31T15:00:00.000Z'), endsAt: new Date('2026-12-19T15:00:00.000Z'), goal: 100000 });
		// 終了を過去にする（早く終える）こともできる
		expect(normalizeFestivalSchedule({ ...schedule, endsAt: '2026-09-02T00:00:00+09:00' }, festival).endsAt).toEqual(new Date('2026-09-01T15:00:00.000Z'));
	});

	test.each([
		{ startsAt: schedule.endsAt }, { startsAt: 'invalid' }, { endsAt: '2026-11-31T00:00:00Z' },
		{ goal: 0 }, { goal: 1.5 }, { goal: 100001 }, { goal: 5 }, { goal: 4 },
	])('rejects an invalid period or goal %j', change => {
		expect(() => normalizeFestivalSchedule({ ...schedule, ...change }, festival)).toThrow('invalidSchedule');
	});

	type Row = { id: string; season: string; total: number; goal: number; startsAt: Date; endsAt: Date; bloomedAt: Date | null; boost: null };

	/** 花まつりの表だけを持つ、小さな DB の代わり（この機能が出す SQL の形ごとに答える） */
	function scheduleService(at: string, rows: Row[]) {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(at));
		const wallet = { userId: 'participant', drops: 4 };
		const query = vi.fn(async (sql: string, args: unknown[] = []) => {
			if (sql.startsWith('SELECT * FROM hatask_drop_wallet')) return [wallet];
			if (sql.startsWith('INSERT INTO hatask_flower_festival')) {
				const [id, season, goal, startsAt, endsAt] = args as [string, string, number, Date, Date];
				if (!rows.some(row => row.id === id)) rows.push({ id, season, total: 0, goal, startsAt, endsAt, bloomedAt: null, boost: null });
				return [];
			}
			if (sql.startsWith('SELECT id FROM hatask_flower_festival WHERE "startsAt"<=$1 AND "endsAt">$1 ORDER BY "startsAt",id')) {
				const at = args[0] as Date;
				return rows.filter(row => row.startsAt <= at && row.endsAt > at).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).slice(0, 1).map(row => ({ id: row.id }));
			}
			if (sql.startsWith('SELECT * FROM hatask_flower_festival WHERE id=$1')) return rows.filter(row => row.id === args[0]).map(row => ({ ...row }));
			if (sql.startsWith('SELECT * FROM hatask_flower_festival WHERE "endsAt"<=$1 AND id<>$2 ORDER BY "endsAt" DESC')) {
				const [at, id] = args as [Date, string];
				return rows.filter(row => row.endsAt <= at && row.id !== id).sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime()).slice(0, 1).map(row => ({ ...row }));
			}
			if (sql.startsWith('UPDATE hatask_flower_festival SET "startsAt"=$2,"endsAt"=$3,goal=$4')) {
				const [id, startsAt, endsAt, goal] = args as [string, Date, Date, number];
				Object.assign(rows.find(row => row.id === id)!, { startsAt, endsAt, goal });
				return [];
			}
			if (sql.startsWith('UPDATE hatask_flower_festival SET total=$2')) {
				const [id, total, bloomedAt] = args as [string, number, Date | null];
				Object.assign(rows.find(row => row.id === id)!, { total, bloomedAt });
				return [];
			}
			return [];
		});
		const db = { transaction: async (fn: (m: { query: typeof query }) => Promise<unknown>) => fn({ query }) };
		const service = new HataskFlowerV2Service(db as never, {} as never, {} as never);
		vi.spyOn(service as unknown as { state: () => Promise<unknown> }, 'state').mockResolvedValue({});
		const endpoint = new UpdateSchedule(service);
		const update = (request: object) => endpoint.exec(request, { id: 'operator' } as never, null, null);
		return { rows, wallet, service, update };
	}

	const autumn = (): Row => ({ id: '2026-autumn', season: 'autumn', total: 5, goal: 10, startsAt: new Date('2026-09-01T00:00:00+09:00'), endsAt: new Date('2026-12-01T00:00:00+09:00'), bloomedAt: null, boost: null });

	test('the schedule endpoint requires a secure admin session', () => {
		expect(scheduleMeta).toMatchObject({ requireCredential: true, requireAdmin: true, secure: true, kind: 'write:admin:meta' });
	});

	test('an ended festival is offered as resumable, and extending it makes it the current festival again', async () => {
		// 秋の祭りが満開にならないまま 12/1 に終わり、暦は冬になっている
		const { rows, wallet, service, update } = scheduleService('2026-12-05T10:00:00+09:00', [autumn()]);
		const before = await service.showCurrentFestival();
		expect([before.id, before.resumable?.id, before.resumable?.total]).toEqual(['2026-winter', '2026-autumn', 5]);
		await expect(service.pour(wallet.userId, 'festival', 'closed', undefined, '2026-autumn')).rejects.toThrow('HATASK_FLOWER_FESTIVAL_CLOSED');

		// 終了を 12/20 まで延ばす → 秋の祭りが「いまの祭り」に戻る（進み具合はそのまま）
		const after = await update({ festivalId: '2026-autumn', startsAt: '2026-09-01T00:00:00+09:00', endsAt: '2026-12-20T00:00:00+09:00', goal: 10 });
		expect([after.id, after.total, after.endsAt, after.resumable]).toEqual(['2026-autumn', 5, '2026-12-19T15:00:00.000Z', null]);
		await service.pour(wallet.userId, 'festival', 'resumed', undefined, '2026-autumn');
		expect([rows.find(row => row.id === '2026-autumn')!.total, rows.find(row => row.id === '2026-winter')!.total, wallet.drops]).toEqual([6, 0, 3]);

		// 延ばした期間が終わると、冬の祭りに替わる
		vi.setSystemTime(new Date('2026-12-20T00:00:00+09:00'));
		const later = await service.showCurrentFestival();
		expect([later.id, later.resumable?.id]).toEqual(['2026-winter', '2026-autumn']);
	});

	test('the goal of a running festival can be raised to 100,000, but not to or below what was already poured', async () => {
		const { rows, wallet, service, update } = scheduleService('2026-10-10T10:00:00+09:00', [{ ...autumn(), total: 9 }]);
		const period = { festivalId: '2026-autumn', startsAt: '2026-09-01T00:00:00+09:00', endsAt: '2026-12-01T00:00:00+09:00' };
		await expect(update({ ...period, goal: 100001 })).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(update({ ...period, goal: 9 })).rejects.toMatchObject({ code: 'INVALID_HATASK_FLOWER_FESTIVAL_SCHEDULE' });
		await expect(update({ ...period, goal: 100000 })).resolves.toMatchObject({ id: '2026-autumn', goal: 100000, total: 9 });
		// 目標を上げたので、次の1滴では満開にならない（陽性対照：上げなければ 10 で満開）
		await service.pour(wallet.userId, 'festival', 'one');
		expect([rows[0].total, rows[0].bloomedAt]).toEqual([10, null]);
	});

	test('ending early closes the festival, and a bloomed or unknown festival cannot be changed', async () => {
		const { rows, wallet, service, update } = scheduleService('2026-10-10T10:00:00+09:00', [autumn()]);
		await update({ festivalId: '2026-autumn', startsAt: '2026-09-01T00:00:00+09:00', endsAt: '2026-10-10T09:00:00+09:00', goal: 10 });
		await expect(service.pour(wallet.userId, 'festival', 'late')).rejects.toThrow('HATASK_FLOWER_FESTIVAL_CLOSED');
		expect(wallet.drops).toBe(4);
		rows[0].bloomedAt = new Date('2026-10-09T00:00:00+09:00');
		const change = { startsAt: '2026-09-01T00:00:00+09:00', endsAt: '2026-12-01T00:00:00+09:00', goal: 20 };
		await expect(update({ festivalId: '2026-autumn', ...change })).rejects.toMatchObject({ code: 'HATASK_FLOWER_FESTIVAL_CLOSED' });
		await expect(update({ festivalId: '2020-spring', ...change })).rejects.toMatchObject({ code: 'HATASK_FLOWER_FESTIVAL_CLOSED' });
		// 満開になった祭りは、続けられる祭りとして出さない
		vi.setSystemTime(new Date('2026-12-05T10:00:00+09:00'));
		expect((await service.showCurrentFestival()).resumable).toBeNull();
	});
});

test('only a committed request can be replayed against a different displayed season', async () => {
	const { service, query, wallet, row } = festivalService();
	await expect(service.pour(wallet.userId, 'festival', 'stale-click', undefined, '2026-summer')).rejects.toThrow('HATASK_FLOWER_FESTIVAL_CLOSED');
	expect(wallet.drops).toBe(4);
	await service.pour(wallet.userId, 'festival', 'committed', undefined, row.id);
	row.id = '2026-winter';
	await expect(service.pour(wallet.userId, 'festival', 'committed', undefined, '2026-autumn')).resolves.toEqual({});
	expect(wallet.drops).toBe(3);
	expect(query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE hatask_flower_festival SET total'))).toHaveLength(1);
});
