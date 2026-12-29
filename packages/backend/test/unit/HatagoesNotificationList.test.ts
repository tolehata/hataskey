/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の新しい通知ページ用の一覧と「すべて既読」。既読の判定は未読件数と同じものを使う。
import { describe, expect, test, vi } from 'vitest';
import { NotificationService } from '@/core/NotificationService.js';
import List, { meta as listMeta, paramDef as listParams } from '@/server/api/endpoints/hata/hatagoes/notifications/list.js';
import MarkAll, { meta as markMeta } from '@/server/api/endpoints/hata/hatagoes/notifications/mark-all-as-read.js';
import type { MiNotification } from '@/models/Notification.js';
import type { MiLocalUser } from '@/models/User.js';

const me = { id: 'owner', host: null } as MiLocalUser;

// 新しい順。n5 Hatask（未読）、n4 ふつうの通知（未読）、n3 Hatady（行が既読）、n2 HataFeed（行が未読）、n1 Hatask（1件だけ既読）、n0 Hatask（目印より前）。
const entries: [string, string[]][] = [
	['1005-0', ['data', JSON.stringify({ id: 'n5', type: 'hataskFlowerBloomed' })]],
	['1004-0', ['data', JSON.stringify({ id: 'n4', type: 'follow', notifierId: 'u1' })]],
	['1003-0', ['data', JSON.stringify({ id: 'n3', type: 'hatady', sourceNotificationId: 's3' })]],
	['1002-0', ['data', JSON.stringify({ id: 'n2', type: 'hataFeed', sourceNotificationId: 's2' })]],
	['1001-0', ['data', JSON.stringify({ id: 'n1', type: 'app', header: 'Hatask', link: '/hatask' })]],
	['1000-0', ['data', JSON.stringify({ id: 'n0', type: 'hataskFlowerReady' })]],
];

function makeService() {
	const redisClient = {
		xrevrange: vi.fn().mockResolvedValue(entries),
		get: vi.fn(async (key: string) => key.startsWith('latestReadNotification:') ? '1000-0' : null),
		hgetall: vi.fn(async () => ({ n1: '1001-0' })),
		eval: vi.fn().mockResolvedValue(0),
	};
	const pick = (rows: { id: string; isRead: boolean }[]) => vi.fn(async (where: { id: { _value: string[] } }) => rows.filter(row => where.id._value.includes(row.id)));
	const notificationEntityService = { filterVisibleIds: vi.fn(async (notifications: MiNotification[]) => new Set(notifications.map(x => x.id))) };
	return new NotificationService(
		{} as never, redisClient as never, {} as never,
		{ findBy: pick([{ id: 's3', isRead: true }]), findOneBy: vi.fn() } as never,
		{ findBy: pick([{ id: 's2', isRead: false }]), findOneBy: vi.fn() } as never,
		notificationEntityService as never,
		{} as never,
		{} as never, {} as never, {} as never, {} as never, {} as never,
	);
}

describe('NotificationService.getUnreadNotificationBrands', () => {
	test('returns the unread ids with their brand, using the same reads as the unread count', async () => {
		const service = makeService();
		const unread = await service.getUnreadNotificationBrands('owner');
		expect([...unread]).toEqual([['n5', 'hatask'], ['n4', 'standard'], ['n2', 'hataFeed']]);
		expect(await service.getUnreadNotificationCountsByBrand('owner')).toEqual({ standard: 1, hatask: 1, hatady: 0, hataFeed: 1 });
	});
});

describe('hata/hatagoes/notifications/list', () => {
	test('needs a sign-in and reading notifications; only the three apps', () => {
		expect(listMeta).toMatchObject({ requireCredential: true, kind: 'read:notifications' });
		expect(listParams.properties.brand.enum).toEqual(['all', 'hatask', 'hatady', 'hataFeed']);
	});

	test('returns each notification with whether it is read, and never marks anything read', async () => {
		const getNotifications = vi.fn(async () => [{ id: 'n5' }, { id: 'n3' }, { id: 'n2' }] as MiNotification[]);
		const getUnreadNotificationBrands = vi.fn(async () => new Map([['n5', 'hatask'], ['n2', 'hataFeed']]));
		const markNotificationsRead = vi.fn();
		const packMany = vi.fn(async (rows: MiNotification[]) => rows.map(row => ({ id: row.id, type: 'app' })));
		const endpoint = new List({ packMany } as never, { getNotifications, getUnreadNotificationBrands, markNotificationsRead } as never);
		const result = await endpoint.exec({}, me, null, null);
		expect(getNotifications).toHaveBeenCalledWith('owner', { untilId: undefined, limit: 30, includeBrands: ['hatask', 'hatady', 'hataFeed'], includeHataskApp: true });
		expect(result).toEqual([
			{ notification: { id: 'n5', type: 'app' }, isRead: false },
			{ notification: { id: 'n3', type: 'app' }, isRead: true },
			{ notification: { id: 'n2', type: 'app' }, isRead: false },
		]);
		expect(markNotificationsRead).not.toHaveBeenCalled();
		await endpoint.exec({ brand: 'hatady', limit: 10, untilId: 'n9' }, me, null, null);
		expect(getNotifications).toHaveBeenLastCalledWith('owner', { untilId: 'n9', limit: 10, includeBrands: ['hatady'], includeHataskApp: true });
		await expect(endpoint.exec({ brand: 'standard' }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
	});
});

describe('hata/hatagoes/notifications/mark-all-as-read', () => {
	test('needs a sign-in and writing notifications', () => {
		expect(markMeta).toMatchObject({ requireCredential: true, kind: 'write:notifications' });
	});

	test('marks only the unread of the chosen app (or all three apps), never ordinary notifications, in chunks of 100', async () => {
		const unread = new Map<string, string>([['s1', 'standard'], ['a1', 'hatask'], ['d1', 'hatady'], ['f1', 'hataFeed']]);
		for (let i = 0; i < 150; i++) unread.set(`a${i + 2}`, 'hatask');
		const markNotificationsRead = vi.fn(async (_user: string, ids: string[]) => ids);
		const endpoint = new MarkAll({ getUnreadNotificationBrands: vi.fn(async () => unread), markNotificationsRead } as never);
		expect(await endpoint.exec({ brand: 'hatady' }, me, null, null)).toEqual({ count: 1 });
		expect(markNotificationsRead).toHaveBeenLastCalledWith('owner', ['d1']);
		markNotificationsRead.mockClear();
		expect(await endpoint.exec({}, me, null, null)).toEqual({ count: 153 });
		const marked = markNotificationsRead.mock.calls.flatMap(call => call[1]);
		expect(marked).toHaveLength(153);
		expect(marked).not.toContain('s1');
		expect(markNotificationsRead.mock.calls.map(call => call[1].length)).toEqual([100, 53]);
	});
});
