/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { getVisibleHataskFlowerSpecies } from '@/misc/hatask-flower-image-identity.js';

describe('visible flower image identities', () => {
	test('reads the authorized page in one batch using both owner and flower identity', async () => {
		const rows = [
			{ id: 'same-client-id', userId: 'alice', speciesId: 'sp2' },
			{ id: 'same-client-id', userId: 'bob', speciesId: 'su1' },
		];
		const manager = { query: vi.fn().mockResolvedValue(rows) };
		const result = await getVisibleHataskFlowerSpecies(manager as never, [
			{ id: 'visible-a', userId: 'alice', clientFlowerId: 'same-client-id' },
			{ id: 'visible-b', userId: 'bob', clientFlowerId: 'same-client-id' },
		]);
		expect(manager.query).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('(harvest."userId" = $1 AND harvest.id = $2) OR (harvest."userId" = $3 AND harvest.id = $4)'), ['alice', 'same-client-id', 'bob', 'same-client-id']);
		expect([...result]).toEqual([['visible-a', { speciesId: 'sp2' }], ['visible-b', { speciesId: 'su1' }]]);
	});
	test('does not associate an identically named or numbered flower owned by someone else', async () => {
		const manager = { query: vi.fn().mockResolvedValue([{ id: 'local', userId: 'other', speciesId: 'legacy', speciesName: 'ふわふわのバラ' }]) };
		const result = await getVisibleHataskFlowerSpecies(manager as never, [{ id: 'visible', userId: 'owner', clientFlowerId: 'local' }]);
		expect(result.has('visible')).toBe(false);
	});
	test('an empty authorized page never triggers an unbounded read', async () => {
		const manager = { query: vi.fn() };
		expect(await getVisibleHataskFlowerSpecies(manager as never, [])).toEqual(new Map());
		expect(manager.query).not.toHaveBeenCalled();
	});
	test('projects only the original name of migrated legacy flowers without loading private entry data', async () => {
		const rows = [
			{ id: 'migrated', userId: 'owner', speciesId: 'legacy', speciesName: 'ふわふわのバラ' },
			{ id: 'catalog', userId: 'owner', speciesId: 'sp2', speciesName: 'チューリップ' },
			{ id: 'unknown', userId: 'owner', speciesId: 'unrecognized', speciesName: 'ヒマワリ' },
		];
		const manager = { query: vi.fn().mockResolvedValue(rows) };
		const result = await getVisibleHataskFlowerSpecies(manager as never, rows.map(row => ({ id: `public-${row.id}`, userId: row.userId, clientFlowerId: row.id })));
		expect([...result]).toEqual([
			['public-migrated', { speciesId: 'legacy', speciesName: 'ふわふわのバラ' }],
			['public-catalog', { speciesId: 'sp2' }],
			['public-unknown', { speciesId: 'unrecognized' }],
		]);
		const sql = manager.query.mock.calls[0][0] as string;
		expect(sql.split('FROM')[0].trim()).toBe(`SELECT harvest.id, harvest."userId", harvest."speciesId",\n\t\tCASE WHEN harvest."speciesId" = 'legacy' THEN harvest.entry ->> 'name' END AS "speciesName"`);
		expect(rows[0].speciesName).toBe('ふわふわのバラ');
	});
	test.each([null, '', '   ', 17, { name: 'バラ' }])('does not return malformed original names: %s', async speciesName => {
		const manager = { query: vi.fn().mockResolvedValue([{ id: 'migrated', userId: 'owner', speciesId: 'legacy', speciesName }]) };
		expect(await getVisibleHataskFlowerSpecies(manager as never, [{ id: 'public', userId: 'owner', clientFlowerId: 'migrated' }])).toEqual(new Map([['public', { speciesId: 'legacy' }]]));
	});
});
