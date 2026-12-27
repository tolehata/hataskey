/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import ListEndpoint from '@/server/api/endpoints/hatask/flowers/list.js';

function fixture() {
	const conditions: string[] = [];

	function capture(value: unknown) {
		if (typeof value === 'string') conditions.push(value);
		else if (value != null && typeof value === 'object' && 'whereFactory' in value) (value.whereFactory as (query: typeof qb) => void)(qb);
	}

	const qb = {
		innerJoinAndSelect: vi.fn(() => qb), innerJoin: vi.fn(() => qb),
		where: vi.fn((value: unknown) => { capture(value); return qb; }),
		andWhere: vi.fn((value: unknown) => { capture(value); return qb; }),
		orWhere: vi.fn((value: unknown) => { capture(value); return qb; }),
		setParameters: vi.fn(() => qb), orderBy: vi.fn(() => qb), addOrderBy: vi.fn(() => qb), limit: vi.fn(() => qb), offset: vi.fn(() => qb),
		getCount: vi.fn().mockResolvedValue(1), getMany: vi.fn().mockResolvedValue([]),
	};
	const following = { select: () => following, where: () => following, andWhere: () => following, getQuery: () => 'SELECT 1 FROM following', getParameters: () => ({ followingViewerId: 'viewer' }) };
	const manager = { query: vi.fn().mockResolvedValue([]) };
	const flowers = { createQueryBuilder: () => qb, manager };
	const profiles = { findOneBy: vi.fn().mockResolvedValue({ hataskFlowerVisibility: 'private' }) };
	const queryService = { generateMutedUserQueryForUsers: vi.fn(), generateBlockQueryForUsers: vi.fn() };
	const users = { packMany: vi.fn().mockResolvedValue([{ id: 'owner' }]) };
	const endpoint = new ListEndpoint(flowers as never, profiles as never, { createQueryBuilder: () => following } as never, queryService as never, users as never);
	return { endpoint, qb, manager, queryService, conditions };
}

const viewer = { id: 'viewer' } as never;

describe('community flower species name projection', () => {
	test('reads original names only for the page already filtered by audience, mute and blocking', async () => {
		const f = fixture();
		f.qb.getMany.mockResolvedValue([{ id: 'visible', clientFlowerId: 'harvest', userId: 'owner', user: { id: 'owner' }, name: '記念の花', emoji: '🌹', hanakotoba: '', harvestedAt: new Date('2026-11-13') }]);
		f.manager.query.mockResolvedValue([
			{ id: 'harvest', userId: 'owner', speciesId: 'legacy', speciesName: 'きらめくバラ' },
			{ id: 'harvest', userId: 'unshared-owner', speciesId: 'legacy', speciesName: '水晶草' },
		]);
		const result = await f.endpoint.exec({ page: 1, limit: 12, order: 'newest' }, viewer, null, null);
		expect(result.items).toHaveLength(1);
		expect(result.items[0]).toMatchObject({ id: 'visible', name: '記念の花', speciesId: 'legacy', speciesName: 'きらめくバラ' });
		expect(f.manager.query).toHaveBeenCalledExactlyOnceWith(expect.any(String), ['owner', 'harvest']);
		expect(f.conditions.join('\n')).toContain('flower.userId != :viewerId');
		expect(f.conditions.join('\n')).toContain('profile.hataskFlowerVisibility = :publicVisibility');
		expect(f.conditions.join('\n')).toContain('profile.hataskFlowerVisibility = :followersVisibility AND EXISTS');
		// 未来の日時の花は、先頭に出さない
		expect(f.qb.andWhere).toHaveBeenCalledWith('flower.harvestedAt <= :latestHarvestedAt', { latestHarvestedAt: expect.any(Date) });
		expect(f.queryService.generateMutedUserQueryForUsers).toHaveBeenCalledWith(f.qb, viewer);
		expect(f.queryService.generateBlockQueryForUsers).toHaveBeenCalledWith(f.qb, viewer);
	});

	test('does not inspect any harvest when no flower is visible', async () => {
		const f = fixture();
		f.qb.getCount.mockResolvedValue(0);
		await expect(f.endpoint.exec({ page: 1, limit: 12, order: 'newest' }, viewer, null, null)).resolves.toMatchObject({ items: [], total: 0 });
		expect(f.manager.query).not.toHaveBeenCalled();
	});
});
