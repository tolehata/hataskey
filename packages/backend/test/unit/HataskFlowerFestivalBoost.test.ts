/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { meta as showMeta } from '@/server/api/endpoints/admin/hatask/flowers/festival/show.js';
import UpdateBoost, { meta as updateMeta } from '@/server/api/endpoints/admin/hatask/flowers/festival/update-boost.js';
import { festivalPourTotal, normalizeFestivalBoost } from '@/core/hatask-flower-v2.js';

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
