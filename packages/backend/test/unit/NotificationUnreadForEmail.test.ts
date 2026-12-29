/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { NotificationService } from '@/core/NotificationService.js';
import type { MiNotification } from '@/models/Notification.js';

const SINCE = Date.parse('2026-12-18T00:00:00.000Z');
const UNTIL = Date.parse('2026-12-18T03:00:00.000Z');
const at = (ms: number) => new Date(ms).toISOString();

type Row = { entryId: string; id: string; type: string; createdAt: string };

// xrevrange は新しい順に返す。
function makeService(rows: Row[], options: { cursor?: string | null; hidden?: string[] } = {}) {
	const hidden = new Set(options.hidden ?? []);
	const entries = rows.map((row): [string, string[]] => [row.entryId, ['data', JSON.stringify({ id: row.id, type: row.type, createdAt: row.createdAt, notifierId: 'u1' })]]);
	const redisClient = {
		xrevrange: vi.fn().mockResolvedValue(entries),
		get: vi.fn(async (key: string) => key.startsWith('latestReadNotification:') ? (options.cursor ?? null) : null),
		hgetall: vi.fn(async () => ({})),
		eval: vi.fn().mockResolvedValue(0),
	};
	const notificationEntityService = { packMany: vi.fn(async (notifications: MiNotification[]) => notifications.filter(x => !hidden.has(x.id))) };
	const service = new NotificationService(
		{} as never,
		redisClient as never,
		{} as never,
		{ findBy: vi.fn(async () => []), findOneBy: vi.fn() } as never,
		{ findBy: vi.fn(async () => []), findOneBy: vi.fn() } as never,
		notificationEntityService as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
	);
	return { service, notificationEntityService };
}

describe('getUnreadNotificationsForEmail', () => {
	test('returns unread, visible notifications of the selected kinds within (since, until]', async () => {
		// 新しい順。f1 の entryId を既読の目印にするので、f1 と m1 は既読。
		const { service, notificationEntityService } = makeService([
			{ entryId: '1007-0', id: 'm4', type: 'mention', createdAt: at(UNTIL + 1) },
			{ entryId: '1006-0', id: 'm3', type: 'mention', createdAt: at(UNTIL) },
			{ entryId: '1005-0', id: 'r1', type: 'reaction', createdAt: at(SINCE + 2000) },
			{ entryId: '1004-0', id: 'm2', type: 'mention', createdAt: at(SINCE + 1000) },
			{ entryId: '1003-0', id: 'q1', type: 'quote', createdAt: at(SINCE + 900) },
			{ entryId: '1002-0', id: 'f1', type: 'follow', createdAt: at(SINCE + 800) },
			{ entryId: '1001-0', id: 'm1', type: 'mention', createdAt: at(SINCE) },
		], { cursor: '1002-0', hidden: ['q1'] });
		const result = await service.getUnreadNotificationsForEmail('owner', { since: SINCE, until: UNTIL, types: ['mention', 'quote', 'follow'] });
		expect(result.map(x => x.id)).toEqual(['m3', 'm2']);
		expect(notificationEntityService.packMany.mock.calls[0][0].map((x: { id: string }) => x.id)).toEqual(['m3', 'm2', 'q1']);
	});

	test('returns nothing without packing when no kind is selected', async () => {
		const { service, notificationEntityService } = makeService([
			{ entryId: '1004-0', id: 'm2', type: 'mention', createdAt: at(SINCE + 1000) },
		]);
		expect(await service.getUnreadNotificationsForEmail('owner', { since: SINCE, until: UNTIL, types: [] })).toEqual([]);
		expect(notificationEntityService.packMany).not.toHaveBeenCalled();
	});

	test('treats a selected kind that has no records as zero without error', async () => {
		const { service, notificationEntityService } = makeService([
			{ entryId: '1004-0', id: 'm2', type: 'mention', createdAt: at(SINCE + 1000) },
		]);
		expect(await service.getUnreadNotificationsForEmail('owner', { since: SINCE, until: UNTIL, types: ['receiveFollowRequest'] })).toEqual([]);
		expect(notificationEntityService.packMany).not.toHaveBeenCalled();
	});
});
