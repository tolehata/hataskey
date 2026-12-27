/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { And, Equal } from 'typeorm';
import { visibleHataskEventUser } from '@/server/api/endpoints/hatask/events/_visibility.js';
import ShowEndpoint from '@/server/api/endpoints/hata/hatagoes/show.js';

function fixture() {
	const conditions: string[] = [];
	const qb = {
		innerJoinAndSelect: vi.fn(() => qb), leftJoin: vi.fn(() => qb),
		where: vi.fn((value: unknown) => { capture(value); return qb; }),
		andWhere: vi.fn((value: unknown) => { capture(value); return qb; }),
		orWhere: vi.fn((value: unknown) => { capture(value); return qb; }),
		getOne: vi.fn().mockResolvedValue(null),
	};

	function capture(value: unknown) {
		if (typeof value === 'string') conditions.push(value);
		else if (value != null && typeof value === 'object' && 'whereFactory' in value) (value.whereFactory as (query: typeof qb) => void)(qb);
	}

	const events = { findOneBy: vi.fn().mockResolvedValue(null) };
	const harvests = { query: vi.fn().mockResolvedValue([]) };
	const flowers = { createQueryBuilder: vi.fn(() => qb), manager: harvests };
	const rsvps = { find: vi.fn().mockResolvedValue([]) };
	const users = { find: vi.fn().mockResolvedValue([{ id: 'owner', username: 'owner', avatarUrl: null }]), existsBy: vi.fn().mockResolvedValue(true) };
	const queryService = { generateMutedUserQueryForUsers: vi.fn(), generateBlockQueryForUsers: vi.fn() };
	const userEntity = { packMany: vi.fn().mockResolvedValue([{ id: 'owner' }]) };
	const recipeService = { showCookingRecord: vi.fn().mockResolvedValue(null) };
	const endpoint = new ShowEndpoint(events as never, flowers as never, rsvps as never, users as never,
		queryService as never, userEntity as never, recipeService as never);
	return { endpoint, events, flowers, harvests, rsvps, users, queryService, userEntity, recipeService, qb, conditions };
}

const viewer = { id: 'viewer' } as never;

describe('HataGoes direct details', () => {
	test('rechecks event audience, blocking and suspension of the author before packing a saved event', async () => {
		const f = fixture();
		const event = {
			id: 'event', userId: 'owner', title: '予定', emoji: '📅', date: '2026-10-02', dateEnd: '', timeStart: '12:00', timeEnd: '13:00',
			allDay: false, color: '#123456', rsvp: false, rsvpClosed: false, visibility: 'specified', visibleUserIds: ['member'], createdAt: new Date('2026-10-01'),
		};
		f.events.findOneBy.mockResolvedValue(event);
		await expect(f.endpoint.exec({ kind: 'event', id: 'event' }, viewer, null, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATAGOES_ITEM' });
		event.visibleUserIds.push('viewer');
		f.users.existsBy.mockResolvedValueOnce(false);
		await expect(f.endpoint.exec({ kind: 'event', id: 'event' }, viewer, null, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATAGOES_ITEM' });
		await expect(f.endpoint.exec({ kind: 'event', id: 'event' }, viewer, null, null)).resolves.toMatchObject({ kind: 'event', item: { id: 'event', title: '予定', date: '2026-10-02' } });
		// 予定の一覧・参加の回答と同じ条件（ブロックは両方向、凍結・削除。中身の試しは HataskEventRelations.test.ts）で作者を見る
		const [{ id }] = f.users.existsBy.mock.calls[0] as unknown as [{ id: ReturnType<typeof And> }];
		const expected = And(Equal('owner'), visibleHataskEventUser('viewer')).value as unknown as { value: unknown; objectLiteralParameters?: unknown; getSql?: (column: string) => string }[];
		const actual = id.value as unknown as typeof expected;
		expect(actual[0].value).toBe('owner');
		expect(actual[1].objectLiteralParameters).toEqual({ eventViewerId: 'viewer' });
		expect(actual[1].getSql!('x')).toBe(expected[1].getSql!('x'));
	});

	test('shows the viewer their own event without checking the author', async () => {
		const f = fixture();
		f.users.existsBy.mockResolvedValue(false);
		f.events.findOneBy.mockResolvedValue({ id: 'event', userId: 'viewer', title: '自分の予定', date: '2026-10-02', rsvp: false, visibility: 'specified', visibleUserIds: [], createdAt: new Date('2026-10-01') });
		await expect(f.endpoint.exec({ kind: 'event', id: 'event' }, viewer, null, null)).resolves.toMatchObject({ item: { title: '自分の予定' } });
		expect(f.users.existsBy).not.toHaveBeenCalled();
	});

	test('cooking details are fetched only through the owner-scoped service method', async () => {
		const f = fixture();
		f.recipeService.showCookingRecord.mockResolvedValueOnce({ id: 'record', title: '夕食', memo: '記録' });
		await expect(f.endpoint.exec({ kind: 'cookingRecord', id: 'record' }, viewer, null, null)).resolves.toMatchObject({ kind: 'cookingRecord', item: { memo: '記録' } });
		expect(f.recipeService.showCookingRecord).toHaveBeenCalledWith(viewer, 'record');
		await expect(f.endpoint.exec({ kind: 'cookingRecord', id: 'other' }, viewer, null, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATAGOES_ITEM' });
	});

	test('flower detail uses the community visibility rules and returns list fields', async () => {
		const f = fixture();
		await expect(f.endpoint.exec({ kind: 'flower', id: 'hidden' }, viewer, null, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATAGOES_ITEM' });
		expect(f.harvests.query).not.toHaveBeenCalled();
		f.qb.getOne.mockResolvedValue({
			id: 'flower', userId: 'owner', user: { id: 'owner' }, clientFlowerId: 'local', emoji: '🌸', name: '花', hanakotoba: '希望', harvestedAt: new Date('2026-10-01'),
		});
		f.harvests.query.mockResolvedValue([{ id: 'local', userId: 'owner', speciesId: 'sp1' }]);
		await expect(f.endpoint.exec({ kind: 'flower', id: 'flower' }, viewer, null, null)).resolves.toMatchObject({ kind: 'flower', item: { id: 'flower', clientFlowerId: 'local', speciesId: 'sp1', emoji: '🌸', user: { id: 'owner' } } });
		expect(f.harvests.query).toHaveBeenCalledWith(expect.stringContaining('(harvest."userId" = $1 AND harvest.id = $2)'), ['owner', 'local']);
		expect(f.conditions.join('\n')).toContain('user.host IS NULL');
		expect(f.conditions.join('\n')).toContain('user.isSuspended = FALSE');
		expect(f.conditions.join('\n')).toContain('profile.hataskFlowerVisibility = :publicVisibility');
		expect(f.queryService.generateMutedUserQueryForUsers).toHaveBeenCalledWith(f.qb, viewer);
		expect(f.queryService.generateBlockQueryForUsers).toHaveBeenCalledWith(f.qb, viewer);
	});

	test('returns the original migrated species name only after the visible flower is found', async () => {
		const f = fixture();
		f.qb.getOne.mockResolvedValue({ id: 'flower', userId: 'owner', user: { id: 'owner' }, clientFlowerId: 'local', emoji: '🌹', name: '記念の花', hanakotoba: '', harvestedAt: new Date('2026-10-01') });
		f.harvests.query.mockResolvedValue([{ id: 'local', userId: 'owner', speciesId: 'legacy', speciesName: 'きらめくバラ' }]);
		await expect(f.endpoint.exec({ kind: 'flower', id: 'flower' }, viewer, null, null)).resolves.toMatchObject({ item: { name: '記念の花', speciesId: 'legacy', speciesName: 'きらめくバラ' } });
		expect(f.harvests.query).toHaveBeenCalledOnce();
	});
});
