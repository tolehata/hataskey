/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import type { HatadyActivity } from './hatady-media.js';
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	const i18n = createTestHataskI18n();
	return { i18n };
});
import {
	activityData,
	collectActivityPages,
	collectWorkPages,
} from './hatady-home.js';
import { hatadySeconds } from './hatady-ui.js';
import { requireHatadyActivityPage } from './hatady-media.js';

const today = new Date(2026, 8, 13, 12);

function log(id: string, kind = 'study', daysAgo = 0, seconds: number | null = 60): HatadyActivity {
	const date = new Date(today);
	date.setDate(date.getDate() - daysAgo);
	return {
		id,
		type: kind as any,
		occurredAt: date.toISOString(),
		isMine: true,
		visibility: 'private',
		study: { id, kind, title: id, durationSeconds: seconds, durationMinutes: 999 },
	};
}

describe('Hatady home data boundaries', () => {
	test('deleted works retain session title, kind and exact seconds', () => {
		const row: HatadyActivity = {
			id: 'session',
			type: 'movie_viewing',
			occurredAt: today.toISOString(),
			isMine: true,
			visibility: 'public',
			media: {
				work: null,
				session: {
					id: 'session',
					workId: null,
					createdAt: today.toISOString(),
					updatedAt: today.toISOString(),
					occurredAt: today.toISOString(),
					kind: 'movie_viewing',
					visibility: 'public',
					durationSeconds: 61,
					durationMinutes: 1,
					workSnapshot: { title: 'saved title', kind: 'movie', genre: 'drama' },
				},
			},
		};
		expect(activityData(row)).toMatchObject({
			title: 'saved title',
			kind: 'movie',
			genre: 'drama',
			seconds: 61,
			workId: null,
		});
		expect(requireHatadyActivityPage({ items: [row], nextCursor: null, hasMore: false }).items).toEqual([row]);
	});
	test('explicit null, explicit zero and legacy minute-only values stay distinct', () => {
		expect(hatadySeconds({ durationSeconds: null, durationMinutes: 30 })).toBeNull();
		expect(hatadySeconds({ durationSeconds: 0, durationMinutes: 30 })).toBe(0);
		expect(hatadySeconds({ durationMinutes: 30 })).toBe(1800);
	});
	test('a later page is collected instead of being omitted', async () => {
		const get = vi
			.fn()
			.mockResolvedValueOnce({ items: [log('a')], nextCursor: 'next', hasMore: true })
			.mockResolvedValueOnce({
				items: [log('b', 'work'), log('c', 'work'), log('d', 'work')],
				nextCursor: null,
				hasMore: false,
			});
		const all = await collectActivityPages(get);
		expect(all.map((row) => row.id)).toEqual(['a', 'b', 'c', 'd']);
		expect(get).toHaveBeenLastCalledWith('next');
	});
	test('failed, invalid and repeating pages are rejected rather than counted as complete', async () => {
		const repeat = vi.fn().mockResolvedValue({ items: [log('a')], nextCursor: 'same', hasMore: true });
		await expect(collectActivityPages(repeat)).rejects.toThrow('Incomplete');
		await expect(
			collectActivityPages(async () => {
				throw new Error('offline');
			}),
		).rejects.toThrow('offline');
		expect(() => requireHatadyActivityPage({ items: [null], hasMore: false })).toThrow('Incomplete');
		expect(() => requireHatadyActivityPage(null)).toThrow('Invalid');
		await expect(collectWorkPages(async () => ({ items: [] }) as any)).rejects.toThrow('Invalid');
	});
});
