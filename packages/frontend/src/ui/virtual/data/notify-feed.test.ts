/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物の通知のつなぎ（useNotifyFeed。設計 7.15）を、偽のストリームと偽の API で確かめる。
import { EventEmitter } from 'eventemitter3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useNotifyFeed } from './notify-feed.js';
import type * as Misskey from 'cherrypick-js';
import { notificationBrand } from '@/utility/notification-brand.js';
import {
	resetNotificationToastSuppressionForTest,
	shouldSuppressNotificationToasts,
} from '@/utility/notification-toast-suppression.js';

const mocks = vi.hoisted(() => ({
	me: { id: 'me1', unreadNotificationsCount: 3 } as { id: string; unreadNotificationsCount?: number } | null,
	view: { value: null as unknown },
	refresh: vi.fn(),
}));

vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/stream.js', () => ({ useStream: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: mocks.refresh }));
vi.mock('@/utility/hatasaba-device-prefs.js', () => ({
	get hataNotificationView() { return mocks.view; },
	HATA_NOTIFICATION_CATEGORIES: ['standard', 'hatady', 'hatask', 'hataFeed'],
}));

class FakeConnection extends EventEmitter<{ notification: (n: Misskey.entities.Notification) => void }> {
	public disposed = 0;
	public dispose(): void {
		this.disposed++;
		this.removeAllListeners();
	}
}

class FakeStream {
	public opened: string[] = [];
	public conn = new FakeConnection();
	public useChannel(name: string): FakeConnection {
		this.opened.push(name);
		return this.conn;
	}
}

function defaultView() {
	return {
		brand: 'all',
		includeBrands: null,
		includeTypes: null,
		includeHatadySubtypes: null,
		includeHataskApp: true,
		excludeBots: false,
	};
}

const feeds: Array<{ dispose(): void }> = [];

function setup(api = vi.fn()) {
	const stream = new FakeStream();
	const feed = useNotifyFeed({ stream: stream as unknown as Misskey.IStream, api: api as never });
	feeds.push(feed);
	return { stream, feed, api };
}

const user = { id: 'u1', username: 'a', name: 'A' };
const note = (visibility = 'public', extra: object = {}) => ({ id: 'n1', createdAt: 't', user, userId: 'u1', visibility, ...extra });
const notif = (o: Record<string, unknown>) => ({ id: 'x', createdAt: 't', ...o }) as unknown as Misskey.entities.Notification;

beforeEach(() => {
	mocks.me = { id: 'me1', unreadNotificationsCount: 3 };
	mocks.view.value = defaultView();
	mocks.refresh.mockReset();
});

afterEach(() => {
	for (const f of feeds.splice(0)) f.dispose();
	resetNotificationToastSuppressionForTest();
});

describe('useNotifyFeed: トースト抑止と接続', () => {
	test('作るとトーストを止める札を取り、dispose で返す（二重 dispose で二重に返さない）', () => {
		expect(shouldSuppressNotificationToasts()).toBe(false);
		const { feed } = setup();
		expect(shouldSuppressNotificationToasts()).toBe(true);
		const other = setup(); // 2 つ目の札
		feed.dispose();
		feed.dispose();
		expect(shouldSuppressNotificationToasts()).toBe(true); // 2 つ目の札は残る
		other.feed.dispose();
		expect(shouldSuppressNotificationToasts()).toBe(false);
	});

	test('main チャンネルの notification を incoming でそのまま出し、dispose でチャンネルを閉じる', () => {
		const { feed, stream } = setup();
		expect(stream.opened).toEqual(['main']);
		const got: unknown[] = [];
		feed.incoming.on('notification', ev => got.push(ev));
		const n = notif({ type: 'follow', user });
		stream.conn.emit('notification', n);
		expect(got).toEqual([{ notification: n }]);
		feed.dispose();
		feed.dispose();
		expect(stream.conn.disposed).toBe(1);
	});
});

describe('useNotifyFeed: unread と markAllRead', () => {
	test('unread は $i の未読数（なければ 0）', () => {
		const { feed } = setup();
		expect(feed.unread.value).toBe(3);
		mocks.me = null;
		const f2 = setup().feed;
		expect(f2.unread.value).toBe(0);
	});

	test('markAllRead は既読 API のあと未読の状態を取り直す', async () => {
		const api = vi.fn().mockResolvedValue(undefined);
		const { feed } = setup(api);
		await feed.markAllRead();
		expect(api).toHaveBeenCalledWith('notifications/mark-all-as-read', {});
		expect(mocks.refresh).toHaveBeenCalledWith('me1');
	});

	test('既読 API が失敗したら reject し、取り直さない', async () => {
		const api = vi.fn().mockRejectedValue(new Error('x'));
		const { feed } = setup(api);
		await expect(feed.markAllRead()).rejects.toThrow('x');
		expect(mocks.refresh).not.toHaveBeenCalled();
	});
});

describe('useNotifyFeed: list(tab)', () => {
	test.each(['all', 'standard', 'hatady', 'hatask', 'hataFeed'] as const)('%s は i/notifications を本物の画面と同じ引数で呼ぶ', async tab => {
		const api = vi.fn().mockResolvedValue([]);
		const { feed } = setup(api);
		await feed.list(tab);
		expect(api).toHaveBeenCalledTimes(1);
		expect(api).toHaveBeenCalledWith('i/notifications', {
			limit: 30,
			markAsRead: false,
			brand: tab,
			includeBrands: undefined,
			includeHataskApp: true,
			excludeTypes: undefined,
			excludeBots: undefined,
			includeHatadySubtypes: undefined,
			excludeHatadySubtypes: undefined,
		});
	});

	test('利用者の絞り込みを本物の画面と同じ形で渡し、hataNotificationView には何も書かない', async () => {
		mocks.view.value = {
			brand: 'hatask',
			includeBrands: ['standard', 'hatask'],
			includeTypes: ['reaction', 'app'],
			includeHatadySubtypes: ['follow'],
			includeHataskApp: false,
			excludeBots: true,
		};
		const before = JSON.stringify(mocks.view.value);
		const api = vi.fn().mockResolvedValue([]);
		const { feed } = setup(api);
		await feed.list('standard');
		const [, params] = api.mock.calls[0];
		expect(params.brand).toBe('standard');
		expect(params.includeBrands).toEqual(['standard', 'hatask']);
		expect(params.includeHataskApp).toBe(false);
		expect(params.excludeBots).toBe(true);
		expect(params.includeHatadySubtypes).toEqual(['follow']);
		expect(params.excludeTypes).toContain('follow');
		expect(params.excludeTypes).not.toContain('reaction');
		expect(params.excludeTypes).not.toContain('app');
		expect(params.excludeTypes).not.toContain('hatady');
		expect(JSON.stringify(mocks.view.value)).toBe(before);
	});

	test('返ってきた通知も matchesNotificationView で見直す', async () => {
		mocks.view.value = { ...defaultView(), includeBrands: ['standard'] };
		const keep = notif({ id: 'a', type: 'follow', user });
		const drop = notif({ id: 'b', type: 'hatady', subtype: 'follow', user });
		const api = vi.fn().mockResolvedValue([keep, drop]);
		const { feed } = setup(api);
		expect((await feed.list('all')).map(n => n.id)).toEqual(['a']);
	});

	test('未知のタブは all として扱う', async () => {
		const api = vi.fn().mockResolvedValue([]);
		const { feed } = setup(api);
		await feed.list('nope');
		expect(api.mock.calls[0][1].brand).toBe('all');
	});

	test('mention は notes/mentions を呼び、通知の形に包む（自分のノートへの返信は reply）', async () => {
		const api = vi.fn().mockResolvedValue([
			note('public', { id: 'm1' }),
			note('public', { id: 'm2', reply: { userId: 'me1' } }),
		]);
		const { feed } = setup(api);
		const out = await feed.list('mention');
		expect(api).toHaveBeenCalledWith('notes/mentions', { limit: 30 });
		expect(out.map(n => [n.id, n.type])).toEqual([['m1', 'mention'], ['m2', 'reply']]);
		expect(out[0]).toMatchObject({ createdAt: 't', user, userId: 'u1', note: { id: 'm1' } });
	});

	test('direct は visibility: specified を付ける', async () => {
		const api = vi.fn().mockResolvedValue([]);
		const { feed } = setup(api);
		await feed.list('direct');
		expect(api).toHaveBeenCalledWith('notes/mentions', { limit: 30, visibility: 'specified' });
	});
});

describe('useNotifyFeed: categoryOf', () => {
	const cat = (n: Misskey.entities.Notification) => setup().feed.categoryOf(n);

	test.each([
		[{ type: 'hatady', subtype: 'follow' }, 'hatady'],
		[{ type: 'app', header: 'HataFeed' }, 'hataFeed'],
		[{ type: 'hataskFlowerReady' }, 'hatask'],
		[{ type: 'app', header: 'Hatask' }, 'hatask'],
		[{ type: 'follow', user }, 'standard'],
		[{ type: 'reaction', note: note() }, 'standard'],
	])('%j は %s（notificationBrand と一致）', (o, expected) => {
		const n = notif(o);
		expect(cat(n)).toBe(expected);
		if (expected !== 'standard') expect(notificationBrand(n as never)).toBe(expected);
	});

	test.each(['reply', 'mention', 'quote'])('%s は公開なら mention・specified なら direct', type => {
		expect(cat(notif({ type, note: note('public') }))).toBe('mention');
		expect(cat(notif({ type, note: note('specified') }))).toBe('direct');
	});
});

describe('useNotifyFeed: target', () => {
	const t = (o: Record<string, unknown>) => setup().feed.target(notif(o));

	test.each(['reaction', 'reply', 'quote', 'mention', 'renote'])('%s は note', type => {
		expect(t({ type, note: note(), user })).toEqual({ kind: 'note', noteId: 'n1' });
	});

	test.each(['follow', 'receiveFollowRequest', 'followRequestAccepted'])('%s は user', type => {
		expect(t({ type, user })).toEqual({ kind: 'user', userId: 'u1' });
	});

	test.each([
		[{ type: 'app', link: '/hatask?notice=todo' }, 'todo'],
		[{ type: 'app', link: '/hatask?notice=calendar' }, 'cal'],
		[{ type: 'app', link: '/hatask?notice=mood' }, 'mood'],
		[{ type: 'app', header: 'Hatask' }, 'home'],
		[{ type: 'app', link: '/hatask' }, 'home'],
		[{ type: 'hataskFlowerReady' }, 'flowers'],
		[{ type: 'hataskFlowerBloomed' }, 'flowers'],
		[{ type: 'hataskZukanUpdated' }, 'flowers'],
		[{ type: 'hataskFestivalBloomed' }, 'flowers'],
		[{ type: 'hataskDecorationUnlocked' }, 'flowers'],
	])('Hatask %j は pageKind %s', (o, pageKind) => {
		expect(t(o)).toEqual({ kind: 'hatask', pageKind });
	});

	test('リンクのない Hatask の見出しだけの通知は home', () => {
		expect(t({ type: 'app', header: 'Hataskのお花' })).toEqual({ kind: 'hatask', pageKind: 'home' });
	});

	test.each([
		[{ type: 'achievementEarned' }, '/my/achievements'],
		[{ type: 'exportCompleted', fileId: 'f1' }, '/my/drive/file/f1'],
		[{ type: 'login' }, '/settings/security'],
		[{ type: 'createToken' }, '/settings/apps'],
		[{ type: 'autoRenoteStopped' }, '/my/auto-renote'],
		[{ type: 'pollEnded', note: note() }, '/notes/n1'],
		[{ type: 'app', header: 'x', link: '/somewhere' }, '/somewhere'],
		[{ type: 'app', header: 'x', link: '/a', customLink: '/b' }, '/b'],
		[{ type: 'hatady', subtype: 'follow', link: '/hatady/x' }, '/hatady/x'],
		[{ type: 'app', header: 'HataFeed', link: '/hatafeed' }, '/hatafeed'],
	])('route %j は %s', (o, path) => {
		expect(t(o)).toEqual({ kind: 'route', path });
	});

	test('行き先の分からない通知は /my/notifications', () => {
		expect(t({ type: 'roleAssigned' })).toEqual({ kind: 'route', path: '/my/notifications' });
		expect(t({ type: 'app', header: 'x' })).toEqual({ kind: 'route', path: '/my/notifications' });
	});
});
