/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
import {
	HATA_NOTICE_PAGE, hataNoticeAvatarColor, hataNoticeFeature, hataNoticeGroup, hataNoticeRows, hataNoticeTime,
	loadHataNoticeCounts, loadHataNotices, markHataNoticeRead, markHataNoticesRead,
} from './hata-notifications.js';

const now = new Date(2026, 10, 16, 15, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString();

beforeEach(() => api.mockReset());

describe('grouping and time', () => {
	test('today, yesterday and earlier follow the local date', () => {
		expect(hataNoticeGroup(at(16, 0, 1), now)).toBe('today');
		expect(hataNoticeGroup(at(15, 23, 59), now)).toBe('yesterday');
		expect(hataNoticeGroup(at(15, 0), now)).toBe('yesterday');
		expect(hataNoticeGroup(at(14, 23, 59), now)).toBe('earlier');
		expect(hataNoticeGroup('broken', now)).toBe('earlier');
	});

	test('today shows how long ago, yesterday the clock, earlier the date', () => {
		expect(hataNoticeTime(at(16, 14, 59, ), now)).toBe('1分');
		expect(hataNoticeTime(new Date(now.getTime() - 20_000).toISOString(), now)).toBe('今');
		expect(hataNoticeTime(at(16, 12, 30), now)).toBe('2時間');
		expect(hataNoticeTime(at(15, 13, 42), now)).toBe('13:42');
		expect(hataNoticeTime(at(12, 9), now)).toBe('11/12');
		expect(hataNoticeTime('broken', now)).toBe('');
	});
});

describe('rows', () => {
	test('turn each notification into the shared one-line summary with its read state; ordinary notifications are dropped', () => {
		const rows = hataNoticeRows([
			{ notification: { id: 'a', type: 'hatady', subtype: 'reaction', createdAt: at(16, 14), user: { name: 'ゆずき', username: 'yuzu', avatarUrl: null }, title: '雪国' } as never, isRead: false },
			{ notification: { id: 'b', type: 'hataskFlowerBloomed', createdAt: at(15, 9), header: 'Hatask', body: '花が咲きました' } as never, isRead: true },
			{ notification: { id: 'c', type: 'follow', createdAt: at(15, 9) } as never, isRead: false },
		]);
		expect(rows.map(row => [row.id, row.brand, row.name, row.what, row.snippet, row.isRead, row.feature])).toEqual([
			['a', 'hatady', 'ゆずき', 'がリアクション', '雪国', false, 'hatady-home'],
			// お花の通知は、サーバーが送った日本語ではなく、種類から表示する言語の文を出す（hata-home-notices と同じ）
			['b', 'hatask', 'お花が咲きました', '', 'お花が咲きました。Hataskの「おはな」で収穫できます。', true, 'garden'],
		]);
	});

	test('icons and avatar colors are stable', () => {
		expect(hataNoticeFeature('hatask', 'app')).toBe('home');
		expect(hataNoticeFeature('hataFeed', 'hataFeed')).toBe('hatafeed-home');
		expect(hataNoticeAvatarColor('ゆずき')).toBe(hataNoticeAvatarColor('ゆずき'));
		expect(hataNoticeAvatarColor('ゆずき')).toMatch(/^#[0-9A-F]{6}$/);
	});
});

describe('server calls', () => {
	test('the list asks for one app (or all three) a page at a time and says whether there is more', async () => {
		api.mockResolvedValueOnce(Array.from({ length: HATA_NOTICE_PAGE }, (_, i) => ({ notification: { id: `n${i}`, type: 'hataskFlowerReady', createdAt: at(16, 9), header: 'Hatask' }, isRead: true })));
		const page = await loadHataNotices('all');
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/list', { brand: 'all', limit: HATA_NOTICE_PAGE });
		expect(page).toMatchObject({ more: true, lastId: `n${HATA_NOTICE_PAGE - 1}` });
		api.mockResolvedValueOnce([]);
		expect(await loadHataNotices('hatady', 'n29')).toEqual({ rows: [], more: false, lastId: null });
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/list', { brand: 'hatady', limit: HATA_NOTICE_PAGE, untilId: 'n29' });
	});

	test('counts, read-all of one app, and reading one notification', async () => {
		api.mockResolvedValueOnce({ count: 5, hatask: 2, hatady: 3, hataFeed: 0 });
		expect(await loadHataNoticeCounts()).toEqual({ all: 5, hatask: 2, hatady: 3, hataFeed: 0 });
		api.mockResolvedValueOnce({ count: 3 });
		expect(await markHataNoticesRead('hatady')).toBe(3);
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/mark-all-as-read', { brand: 'hatady' });
		api.mockResolvedValueOnce(undefined);
		await markHataNoticeRead('n1');
		expect(api).toHaveBeenLastCalledWith('notifications/mark-as-read', { notificationIds: ['n1'] });
	});
});
