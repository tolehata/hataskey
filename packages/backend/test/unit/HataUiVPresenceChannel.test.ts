/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI V の「同じ火を囲む人」のストリームのチャンネル（設計 6.7）。
// サービスは本物（メモリの保存）を使い、知らせの配信だけを接続の購読に流す。

import { EventEmitter } from 'node:events';
import { afterEach, expect, test, vi } from 'vitest';
import Connection from '@/server/api/stream/Connection.js';
import { HataUiVPresenceChannelService } from '@/server/api/stream/channels/hata-ui-v-presence.js';
import { MemoryPresenceStore } from '@/core/hata-ui-v/presence-store.js';
import { presenceFixture, user } from '../misc/hata-ui-v-presence.js';

const open: Connection[] = [];
afterEach(() => {
	for (const c of open.splice(0)) c.dispose();
});

function setup() {
	const f = presenceFixture(new MemoryPresenceStore());
	const subscribers: EventEmitter[] = [];
	// サービスが送った知らせを、全部の接続の購読へ流す（本物では Redis がやる）
	const push = f.published.push.bind(f.published);
	f.published.push = (...items) => {
		for (const p of items) for (const s of subscribers) s.emit(p.channel, { type: p.type, body: p.body });
		return push(...items);
	};
	let n = 0;
	const roleService = { getUserPolicies: vi.fn(async (id: string) => ({ canUseHatabonfireUpperFloor: f.upper.has(id) })) };
	const channelService = new HataUiVPresenceChannelService(f.service, roleService as never, { gen: () => `conn${++n}` } as never);

	async function connect(userId: string, channelId = 'client-chosen-id') {
		const connection = new Connection({ getChannelService: () => channelService } as never, {} as never, {} as never, {} as never,
			user(userId) as never, null, {} as never);
		open.push(connection);
		const subscriber = new EventEmitter();
		subscribers.push(subscriber);
		const socket = Object.assign(new EventEmitter(), { readyState: 1, send: vi.fn(), bufferedAmount: 0 });
		await connection.listen(subscriber, socket as never);
		await connection.connectChannel(channelId, undefined, 'hataUiVPresence');
		const channel = (connection as unknown as { channels: Array<{
			onMessage: (type: string, body: unknown) => Promise<void>;
		}> }).channels[0];
		const received = () => socket.send.mock.calls
			.map(([m]) => JSON.parse(m as string) as { type: string; body: { type: string; body: any } })
			.filter(m => m.type === 'channel')
			.map(m => ({ type: m.body.type, body: m.body.body }));
		const types = () => received().map(m => m.type);
		return { connection, subscriber, channel, received, types };
	}
	return { f, roleService, connect, subscribers };
}

test('is a credentialed, unshared channel', () => {
	const { f } = setup();
	void f;
	const s = new HataUiVPresenceChannelService(f.service, {} as never, {} as never);
	expect(s.requireCredential).toBe(true);
	expect(s.shouldShare).toBe(false);
});

test('join answers with room (members include the joiner)', async () => {
	const { connect } = setup();
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	expect(a.received()).toHaveLength(1);
	expect(a.received()[0]).toMatchObject({ type: 'room', body: { floor: 1, members: [{ id: 'a' }] } });
	expect(typeof a.received()[0].body.roomId).toBe('string');
});

test('another connection in the same room receives joined', async () => {
	const { connect } = setup();
	const a = await connect('a');
	const b = await connect('b');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	await b.channel.onMessage('join', { floor: 1, hidden: false });
	expect(b.received()[0].body.members.map((m: any) => m.id)).toEqual(['a', 'b']);
	const joined = a.received().filter(m => m.type === 'joined');
	expect(joined).toEqual([{ type: 'joined', body: { user: expect.objectContaining({ id: 'b' }) } }]);
});

test('two waves in a row produce a single waved', async () => {
	const { connect } = setup();
	const a = await connect('a');
	const b = await connect('b');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	await b.channel.onMessage('join', { floor: 1, hidden: false });
	await a.channel.onMessage('wave', null);
	await a.channel.onMessage('wave', null);
	expect(b.received().filter(m => m.type === 'waved')).toEqual([{ type: 'waved', body: { userId: 'a' } }]);
});

test('dispose leaves the room and the others receive left', async () => {
	const { connect } = setup();
	const a = await connect('a');
	const b = await connect('b');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	await b.channel.onMessage('join', { floor: 1, hidden: false });
	a.connection.dispose();
	await vi.waitFor(() => expect(b.received()).toContainEqual({ type: 'left', body: { userId: 'a' } }));
});

test('dispose while join is pending leaves no seat behind', async () => {
	const { f, connect } = setup();
	const a = await connect('a');
	const b = await connect('b');
	await b.channel.onMessage('join', { floor: 1, hidden: false });
	const gate = Promise.withResolvers<void>();
	const realJoin = f.service.join.bind(f.service);
	vi.spyOn(f.service, 'join').mockImplementation(async (...args) => {
		await gate.promise;
		return realJoin(...args);
	});
	const joining = a.channel.onMessage('join', { floor: 1, hidden: false });
	a.connection.dispose();
	gate.resolve();
	await joining;
	await vi.waitFor(() => expect(b.received().filter(m => m.type === 'left')).toEqual([{ type: 'left', body: { userId: 'a' } }]));
	expect([...(await f.service.listUiVPlaces()).keys()]).toEqual(['b']);
	expect(await f.service.getPlace('a')).toBeNull();
	expect(a.received()).toEqual([]); // 閉じたあとの画面には何も送らない
	expect(a.subscriber.listenerCount(`hataUiVRoom:${(await f.service.getPlace('b'))!.roomId}`)).toBe(0);
});

test('uses a server generated connId and routes ping to the service with it', async () => {
	const { f, connect } = setup();
	const join = vi.spyOn(f.service, 'join');
	const ping = vi.spyOn(f.service, 'ping');
	const a = await connect('a', 'client-chosen-id');
	await a.channel.onMessage('join', { floor: 1, hidden: false, connId: 'evil' });
	await a.channel.onMessage('ping', null);
	expect(join).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'conn1', { floor: 1, hidden: false }, expect.objectContaining({ onCommitted: expect.any(Function) }));
	expect(ping).toHaveBeenCalledWith('a', 'conn1');
});

test('ignores malformed join and unknown messages', async () => {
	const { f, connect } = setup();
	const join = vi.spyOn(f.service, 'join');
	const a = await connect('a');
	for (const body of [null, 1, 'x', {}, { floor: 3, hidden: false }, { floor: 1 }, { floor: 1, hidden: 'no' }]) {
		await a.channel.onMessage('join', body as never);
	}
	await a.channel.onMessage('nope', null);
	expect(join).not.toHaveBeenCalled();
	expect(a.received()).toEqual([]);
});

test('join to 2F without the policy answers room on 1F, then floorRevoked', async () => {
	const { connect } = setup();
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	expect(a.received().map(m => m.type)).toEqual(['room', 'floorRevoked']);
	expect(a.received()[0].body.floor).toBe(1);
});

test('join to 2F with the policy stays on 2F', async () => {
	const { f, connect } = setup();
	f.upper.add('a');
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	expect(a.received().map(m => m.type)).toEqual(['room']);
	expect(a.received()[0].body.floor).toBe(2);
});

test.each([
	['policiesUpdated', () => ({})],
	['roleUpdated', () => ({ id: 'r' })],
	['userRoleUnassigned', () => ({ id: 'x', userId: 'a' })],
	['userRoleAssigned', () => ({ id: 'x', userId: 'a' })],
])('%s with the policy gone sends floorRevoked to someone on 2F', async (type, body) => {
	const { f, connect } = setup();
	f.upper.add('a');
	const a = await connect('a');
	const b = await connect('b');
	f.upper.add('b');
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	await b.channel.onMessage('join', { floor: 2, hidden: false });
	f.upper.delete('a');
	a.subscriber.emit('internal', { type, body: body() });
	b.subscriber.emit('internal', { type, body: body() });
	await vi.waitFor(() => expect(a.types()).toContain('floorRevoked'));
	await vi.waitFor(() => expect(b.received().some(m => m.type === 'left')).toBe(true));
	expect(b.types()).not.toContain('floorRevoked');
});

test('a role event for another user does not revoke', async () => {
	const { f, connect, roleService } = setup();
	f.upper.add('a');
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	f.upper.delete('a');
	roleService.getUserPolicies.mockClear();
	a.subscriber.emit('internal', { type: 'userRoleAssigned', body: { id: 'x', userId: 'someone-else' } });
	a.subscriber.emit('internal', { type: 'userChangeSuspendedState', body: { id: 'a', isSuspended: true } });
	await new Promise(r => setImmediate(r));
	expect(roleService.getUserPolicies).not.toHaveBeenCalled();
	expect(a.types()).toEqual(['room']);
});

test('re-reads the policy after a 2F join and revokes when it was lost meanwhile', async () => {
	const { f, connect, roleService } = setup();
	f.upper.add('a'); // サービスが join で読んだ時点では持っている
	roleService.getUserPolicies.mockResolvedValue({ canUseHatabonfireUpperFloor: false } as never); // 読み直しでは失っている
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	await vi.waitFor(() => expect(a.types()).toContain('floorRevoked'));
	expect(await f.service.getPlace('a')).toBeNull();
});

test('a hidden session is invisible to others but still receives its room', async () => {
	const { connect } = setup();
	const a = await connect('a');
	const h = await connect('h');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	await h.channel.onMessage('join', { floor: 1, hidden: true });
	expect(h.received()[0].body.members.map((m: any) => m.id)).toEqual(['a']);
	expect(a.types()).toEqual(['room']); // h は見えない
	const c = await connect('c');
	await c.channel.onMessage('join', { floor: 1, hidden: false });
	expect(h.received().filter(m => m.type === 'joined')).toEqual([{ type: 'joined', body: { user: expect.objectContaining({ id: 'c' }) } }]);
	await h.channel.onMessage('wave', null);
	expect(a.types()).toEqual(['room', 'joined']);
	h.connection.dispose();
	await new Promise(r => setImmediate(r));
	expect(a.types()).toEqual(['room', 'joined']); // 隠れた人の退室も知らせない
});

test('a later join that moves rooms switches the room subscription', async () => {
	const { f, connect } = setup();
	f.upper.add('a');
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	const first = a.received()[0].body.roomId;
	expect(a.subscriber.listenerCount(`hataUiVRoom:${first}`)).toBe(1);
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	const second = a.received().filter(m => m.type === 'room')[1].body.roomId;
	expect(second).not.toBe(first);
	expect(a.subscriber.listenerCount(`hataUiVRoom:${first}`)).toBe(0);
	expect(a.subscriber.listenerCount(`hataUiVRoom:${second}`)).toBe(1);
});

test('ignores events carrying another roomId', async () => {
	const { connect } = setup();
	const a = await connect('a');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	const roomId = a.received()[0].body.roomId;
	a.subscriber.emit(`hataUiVRoom:${roomId}`, { type: 'left', body: { roomId: 'old-room', userId: 'z' } });
	expect(a.types()).toEqual(['room']);
});

test('dispose detaches every listener', async () => {
	const { f, connect } = setup();
	f.upper.add('a');
	const a = await connect('a');
	const before = a.subscriber.eventNames().length;
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	const roomId = a.received()[0].body.roomId;
	expect(a.subscriber.listenerCount('internal')).toBe(1);
	expect(a.subscriber.listenerCount('hataUiVUser:a')).toBe(1);
	a.connection.dispose();
	expect(a.subscriber.listenerCount('internal')).toBe(0);
	expect(a.subscriber.listenerCount('hataUiVUser:a')).toBe(0);
	expect(a.subscriber.listenerCount(`hataUiVRoom:${roomId}`)).toBe(0);
	void before;
});

test('does not lose a room event published while the member list is being packed', async () => {
	const { f, connect } = setup();
	const a = await connect('a');
	const b = await connect('b');
	const gate = Promise.withResolvers<void>();
	const entity = (f.service as unknown as { userEntityService: { packMany: (...args: unknown[]) => Promise<unknown> } }).userEntityService;
	const realPackMany = entity.packMany.bind(entity);
	let calls = 0;
	entity.packMany = async (...args: unknown[]) => {
		if (++calls === 1) await gate.promise; // A の最初の組み立てだけ止める
		return realPackMany(...args);
	};
	const joiningA = a.channel.onMessage('join', { floor: 1, hidden: false });
	await vi.waitFor(() => expect(calls).toBe(1));
	await b.channel.onMessage('join', { floor: 1, hidden: false }); // 止めている間に B が入りきる
	gate.resolve();
	await joiningA;
	expect(a.types()).toEqual(['room', 'joined']);
	expect(a.received()[0].body.members.map((m: any) => m.id)).toEqual(['a']);
	expect(a.received()[1].body.user.id).toBe('b');
});

test('roleDeleted and roleCreated revoke 2F when the policy is gone', async () => {
	for (const type of ['roleDeleted', 'roleCreated']) {
		const { f, connect } = setup();
		f.upper.add('a');
		const a = await connect('a');
		await a.channel.onMessage('join', { floor: 2, hidden: false });
		f.upper.delete('a');
		a.subscriber.emit('internal', { type, body: { id: 'r' } });
		await vi.waitFor(() => expect(a.types()).toContain('floorRevoked'));
		expect(await f.service.getPlace('a')).toBeNull();
	}
});

test('a ping re-reads the policy on 2F and revokes without any event', async () => {
	const { f, connect } = setup();
	f.upper.add('a');
	const a = await connect('a');
	const c = await connect('c');
	await a.channel.onMessage('join', { floor: 2, hidden: false });
	await c.channel.onMessage('join', { floor: 1, hidden: false });
	await c.channel.onMessage('ping', null);
	await a.channel.onMessage('ping', null);
	expect(a.types()).toEqual(['room']); // 方針があるあいだは何も起きない
	f.upper.delete('a');
	await c.channel.onMessage('ping', null);
	expect(c.types()).toEqual(['room']); // 1F の画面は読み直さない
	await a.channel.onMessage('ping', null);
	await vi.waitFor(() => expect(a.types()).toContain('floorRevoked'));
});

test('a reseated notice for this screen re-joins: sends the new room, drops the old room and follows the new one', async () => {
	const { f, connect } = setup();
	const a = await connect('a');
	const b = await connect('b');
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	await b.channel.onMessage('join', { floor: 1, hidden: false });
	const old = a.received()[0].body.roomId;
	f.blocks.push(['a', 'b']);
	f.internal('blockingCreated', { blockerId: 'a', blockeeId: 'b' });
	await vi.waitFor(() => expect(a.received().filter(m => m.type === 'room')).toHaveLength(2));
	const fresh = a.received().filter(m => m.type === 'room')[1].body;
	expect(fresh.roomId).not.toBe(old);
	expect(fresh.members.map((m: any) => m.id)).toEqual(['a']); // される人はいない
	expect(a.subscriber.listenerCount(`hataUiVRoom:${old}`)).toBe(0);
	expect(a.subscriber.listenerCount(`hataUiVRoom:${fresh.roomId}`)).toBe(1);

	const n = a.received().length;
	a.subscriber.emit(`hataUiVRoom:${old}`, { type: 'left', body: { roomId: old, userId: 'b' } });
	expect(a.received()).toHaveLength(n); // 古い集まりの知らせは捨てる
	a.subscriber.emit(`hataUiVRoom:${fresh.roomId}`, { type: 'joined', body: { roomId: fresh.roomId, user: { id: 'z' } } });
	expect(a.received().at(-1)).toMatchObject({ type: 'joined' });
	// 別の画面の reseated には動かない
	const m = a.received().length;
	a.subscriber.emit('hataUiVUser:a', { type: 'reseated', body: { userId: 'a', connId: 'other' } });
	await new Promise(r => setImmediate(r));
	expect(a.received()).toHaveLength(m);
});
