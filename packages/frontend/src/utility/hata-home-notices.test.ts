/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import locales from '../../../../locales/index.js';
import { updateI18n } from '@/i18n.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
import { hataHomeNotice, hataNoticeAge, loadHataHomeNotices } from './hata-home-notices.js';
import type * as Misskey from 'cherrypick-js';

const n = (value: Record<string, unknown>) => ({ id: 'n1', createdAt: '2026-11-16T05:00:00.000Z', ...value }) as unknown as Misskey.entities.Notification;
const user = { id: 'u1', username: 'minato', name: 'みなと', avatarUrl: 'https://example.com/a.png' };

beforeEach(() => { api.mockReset(); });
afterEach(() => { updateI18n(locales['ja-JP']); });

describe('home notice rows', () => {
	test('a Hatady reaction shows who did what, with the record title', () => {
		expect(hataHomeNotice(n({ type: 'hatady', subtype: 'reaction', user, title: '初霜がおりてた。', sourceNotificationId: 's', targetType: 'log', targetId: 'l' }))).toMatchObject({
			brand: 'hatady', name: 'みなと', what: 'がリアクション', snippet: '初霜がおりてた。', avatarUrl: 'https://example.com/a.png', initial: 'み', path: '/hatady?notificationId=n1',
		});
	});

	test('a Hatady milestone without a person is shown as Hatady', () => {
		expect(hataHomeNotice(n({ type: 'hatady', subtype: 'milestone', sourceNotificationId: 's', targetType: 'none', targetId: null }))).toMatchObject({ name: 'Hatady', what: '', snippet: '連続記録が更新されました。' });
	});

	test('app notices use the header and body, and only keep in-app links', () => {
		const hatask = hataHomeNotice(n({ type: 'app', header: 'Hatask', body: '花が咲きました', icon: null, link: '/hatask?tab=garden' }));
		expect(hatask).toMatchObject({ brand: 'hatask', name: 'Hatask', snippet: '花が咲きました', path: '/hatask?tab=garden' });
		const feed = hataHomeNotice(n({ type: 'hataFeed', header: null, body: 'イシューが更新されました', icon: 'javascript:alert(1)', link: 'https://evil.example/' }));
		expect(feed).toMatchObject({ brand: 'hataFeed', name: 'HataFeed', path: null, avatarUrl: null });
	});

	test('Hatask flower notices use the displayed language, not the Japanese text the server stored', () => {
		const stored = { header: 'Hataskのお花', body: 'お花が咲きました。収穫できます。', icon: null, link: '/hatask?tab=garden' };
		expect(hataHomeNotice(n({ type: 'hataskFlowerBloomed', ...stored }))).toMatchObject({ brand: 'hatask', name: 'お花が咲きました', snippet: 'お花が咲きました。Hataskの「おはな」で収穫できます。', path: '/hatask?tab=garden' });
		updateI18n(locales['en-US']);
		expect(hataHomeNotice(n({ type: 'hataskFlowerBloomed', ...stored }))).toMatchObject({ name: locales['en-US']._notification._types.hataskFlowerBloomed, snippet: locales['en-US']._hata._customNotifications.flowerBloomed });
		expect(hataHomeNotice(n({ type: 'hataskZukanUpdated', ...stored, body: 'お花の図鑑が増えました。' }))).toMatchObject({ name: locales['en-US']._notification._types.hataskZukanUpdated, snippet: locales['en-US']._hata._customNotifications.zukanUpdated });
	});

	test('ordinary notifications are not part of the card', () => {
		expect(hataHomeNotice(n({ type: 'follow', user }))).toBeNull();
	});

	test('age labels', () => {
		const now = new Date('2026-11-16T06:00:00.000Z');
		expect(hataNoticeAge('2026-11-16T05:59:40.000Z', now)).toBe('今');
		expect(hataNoticeAge('2026-11-16T05:57:00.000Z', now)).toBe('3分');
		expect(hataNoticeAge('2026-11-16T05:00:00.000Z', now)).toBe('1時間');
		expect(hataNoticeAge('2026-11-14T06:00:00.000Z', now)).toBe('2日');
		expect(hataNoticeAge('not a date', now)).toBe('');
	});
});

describe('loading', () => {
	test('asks only for the three apps without marking anything read, and keeps the first rows', async () => {
		api.mockResolvedValue([
			n({ id: 'a', type: 'follow', user }),
			n({ id: 'b', type: 'app', header: 'Hatask', body: '1', link: null }),
			n({ id: 'c', type: 'app', header: 'HataFeed', body: '2', link: null }),
			n({ id: 'd', type: 'app', header: 'Hatask', body: '3', link: null }),
		]);
		const rows = await loadHataHomeNotices(2);
		expect(api).toHaveBeenCalledWith('i/notifications', expect.objectContaining({ markAsRead: false, includeBrands: ['hatask', 'hatady', 'hataFeed'], includeHataskApp: true }));
		expect(rows.map(row => row.id)).toEqual(['b', 'c']);
	});
});
