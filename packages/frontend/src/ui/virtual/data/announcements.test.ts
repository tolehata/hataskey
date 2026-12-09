/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物のお知らせのつなぎ（useAnnouncements）を、偽のストリームと偽の API で確かめる。
import { EventEmitter } from 'eventemitter3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useAnnouncements } from './announcements.js';
import type * as Misskey from 'cherrypick-js';

const mocks = vi.hoisted(() => ({
	me: null as { id: string; unreadAnnouncements: Array<{ id: string }> } | null,
	update: vi.fn(),
}));

vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: mocks.update }));
vi.mock('@/stream.js', () => ({ useStream: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

class FakeConnection extends EventEmitter {
	public disposed = 0;
	public dispose(): void {
		this.disposed++;
		this.removeAllListeners();
	}
}

class FakeStream extends EventEmitter {
	public opened: string[] = [];
	public conn = new FakeConnection();
	public useChannel(name: string): FakeConnection {
		this.opened.push(name);
		return this.conn;
	}
}

const ann = (id: string, display = 'normal') => ({ id, title: id, text: id, display }) as unknown as Misskey.entities.Announcement;

const made: Array<{ dispose(): void }> = [];

function setup(api = vi.fn()) {
	const stream = new FakeStream();
	const feed = useAnnouncements({ stream: stream as unknown as Misskey.IStream, api: api as never });
	made.push(feed);
	return { stream, feed, api };
}

beforeEach(() => {
	mocks.me = { id: 'me1', unreadAnnouncements: [ann('a1', 'dialog'), ann('a2', 'banner')] as never };
	mocks.update.mockReset();
});

afterEach(() => {
	for (const f of made.splice(0)) f.dispose();
});

describe('useAnnouncements', () => {
	test('未読は、表示の種類を問わず全部 unread に入る', () => {
		const { feed } = setup();
		expect(feed.unread.value.map(a => a.id)).toEqual(['a1', 'a2']);
	});

	test('$i が無ければ空から始まる', () => {
		mocks.me = null;
		const { feed } = setup();
		expect(feed.unread.value).toEqual([]);
	});

	test('markRead は既読の API を呼び、unread から外して、アカウントも更新する', async () => {
		const api = vi.fn().mockResolvedValue(undefined);
		const { feed } = setup(api);
		await feed.markRead('a1');
		expect(api).toHaveBeenCalledWith('i/read-announcement', { announcementId: 'a1' });
		expect(feed.unread.value.map(a => a.id)).toEqual(['a2']);
		expect(mocks.update).toHaveBeenCalledWith({ unreadAnnouncements: [expect.objectContaining({ id: 'a2' })] });
	});

	test('markRead が失敗したら reject し、unread に残す', async () => {
		const api = vi.fn().mockRejectedValue(new Error('x'));
		const { feed } = setup(api);
		await expect(feed.markRead('a1')).rejects.toThrow('x');
		expect(feed.unread.value.map(a => a.id)).toEqual(['a1', 'a2']);
		expect(mocks.update).not.toHaveBeenCalled();
	});

	test('all は本物の一覧と同じ引数で取る', async () => {
		const list = [ann('z')];
		const api = vi.fn().mockResolvedValue(list);
		const { feed } = setup(api);
		await expect(feed.all()).resolves.toBe(list);
		expect(api).toHaveBeenCalledWith('announcements', { limit: 100, isActive: true });
	});

	test('配信ストリームと main チャンネルの announcementCreated を足し、同じ id は二重にしない', () => {
		const { stream, feed } = setup();
		stream.emit('announcementCreated', { announcement: ann('b1') });
		stream.conn.emit('announcementCreated', { announcement: ann('b2', 'dialog') });
		stream.emit('announcementCreated', { announcement: ann('b1') });
		stream.conn.emit('announcementCreated', { announcement: ann('a1') });
		expect(feed.unread.value.map(a => a.id)).toEqual(['a1', 'a2', 'b1', 'b2']);
		expect(stream.opened).toEqual(['main']);
	});

	test('readAllAnnouncements で空になる', () => {
		const { stream, feed } = setup();
		stream.conn.emit('readAllAnnouncements');
		expect(feed.unread.value).toEqual([]);
	});

	test('dispose は何度呼んでも安全で、あとは聞かない', () => {
		const { stream, feed } = setup();
		feed.dispose();
		feed.dispose();
		expect(stream.conn.disposed).toBe(1);
		stream.emit('announcementCreated', { announcement: ann('c1') });
		expect(feed.unread.value.map(a => a.id)).toEqual(['a1', 'a2']);
		expect(stream.listenerCount('announcementCreated')).toBe(0);
	});
});
