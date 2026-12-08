/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 居場所のチャンネルの join の間引き。偽のサービスで回数を数え、時計は偽物（実時間では待たない）。
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Connection from '@/server/api/stream/Connection.js';
import { HataUiVPresenceChannelService, UI_V_JOIN_MIN_INTERVAL_MS } from '@/server/api/stream/channels/hata-ui-v-presence.js';

const open: Connection[] = [];

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	for (const c of open.splice(0)) c.dispose();
	vi.useRealTimers();
});

type Req = { floor: 1 | 2; hidden: boolean };

function setup(joinDelayMs = 0) {
	const calls: Req[] = [];
	const service = {
		join: vi.fn(async (_user: unknown, _connId: string, req: Req) => {
			calls.push(req);
			if (joinDelayMs > 0) await new Promise(r => setTimeout(r, joinDelayMs));
			return { roomId: 'room1', floor: req.floor, members: [], revoked: false };
		}),
		// ブロックで移されたときの入り直し（居場所を決める画面を奪わない join）
		resume: vi.fn(async (_user: unknown, _connId: string, req: Req) => ({ roomId: 'room2', floor: req.floor, members: [], revoked: false })),
		leave: vi.fn(async () => {}),
		wave: vi.fn(async () => {}),
		ping: vi.fn(async () => true),
		revokeUpper: vi.fn(async () => {}),
	};
	const roleService = { getUserPolicies: vi.fn(async () => ({ canUseHatabonfireUpperFloor: true })) };
	const channelService = new HataUiVPresenceChannelService(service as never, roleService as never, { gen: () => 'conn1' } as never);

	async function connect() {
		const connection = new Connection({ getChannelService: () => channelService } as never, {} as never, {} as never, {} as never,
			{ id: 'a', isSuspended: false, isDeleted: false } as never, null, {} as never);
		open.push(connection);
		const subscriber = new EventEmitter();
		const socket = Object.assign(new EventEmitter(), { readyState: 1, send: vi.fn(), bufferedAmount: 0 });
		await connection.listen(subscriber, socket as never);
		await connection.connectChannel('c', undefined, 'hataUiVPresence');
		const channel = (connection as unknown as { channels: Array<{ onMessage: (type: string, body: unknown) => Promise<void> | undefined }> }).channels[0];
		return { connection, channel, subscriber };
	}

	return { service, calls, connect };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

test('交互に 100 回送っても、join は数回（最後の求めは必ず行われる）', async () => {
	const { service, calls, connect } = setup();
	const a = await connect();
	for (let i = 0; i < 100; i++) void a.channel.onMessage('join', { floor: 1, hidden: i % 2 === 0 });
	await tick(0);
	expect(service.join.mock.calls.length).toBeLessThanOrEqual(2);
	await tick(UI_V_JOIN_MIN_INTERVAL_MS * 3);
	expect(service.join.mock.calls.length).toBeLessThanOrEqual(3);
	// 最後に送ったのは i = 99（hidden: false）
	expect(calls.at(-1)).toEqual({ floor: 1, hidden: false });
});

test('間隔をあけて届いた求めは、そのたびに行う（遅れない）', async () => {
	const { calls, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	await tick(UI_V_JOIN_MIN_INTERVAL_MS);
	await a.channel.onMessage('join', { floor: 1, hidden: true });
	await tick(UI_V_JOIN_MIN_INTERVAL_MS);
	await a.channel.onMessage('join', { floor: 2, hidden: true });
	expect(calls).toEqual([{ floor: 1, hidden: false }, { floor: 1, hidden: true }, { floor: 2, hidden: true }]);
});

test('間隔の内に届いた求めは、間が空いたときに最後の 1 本だけ行う', async () => {
	const { calls, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	void a.channel.onMessage('join', { floor: 1, hidden: true });
	void a.channel.onMessage('join', { floor: 2, hidden: false });
	await tick(UI_V_JOIN_MIN_INTERVAL_MS - 1);
	expect(calls).toHaveLength(1); // まだ待っている
	await tick(1);
	expect(calls).toEqual([{ floor: 1, hidden: false }, { floor: 2, hidden: false }]);
});

test('走っている join と同じ求めは、もう 1 本積まない', async () => {
	const { service, connect } = setup(500);
	const a = await connect();
	void a.channel.onMessage('join', { floor: 1, hidden: false });
	await tick(0);
	void a.channel.onMessage('join', { floor: 1, hidden: false });
	void a.channel.onMessage('join', { floor: 1, hidden: false });
	await tick(UI_V_JOIN_MIN_INTERVAL_MS * 3);
	expect(service.join).toHaveBeenCalledTimes(1);
});

test('席を外されたあと（本人の left・掃除・別の画面の勝ち）の取り戻しの join は、同じ求めでも行う', async () => {
	const { service, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	// 別の画面が勝って、自分の席が外れた（本人の left が来る）
	a.subscriber.emit('hataUiVRoom:room1', { type: 'left', body: { roomId: 'room1', userId: 'a' } });
	await tick(UI_V_JOIN_MIN_INTERVAL_MS);
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	expect(service.join).toHaveBeenCalledTimes(2);
	// 隠れている画面は left が出ないので、何も来なくても同じ
	await tick(UI_V_JOIN_MIN_INTERVAL_MS);
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	expect(service.join).toHaveBeenCalledTimes(3);
});

test('取り戻しの join を何度送っても、始めるのは 1 秒に 1 回まで', async () => {
	const { service, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	for (let i = 0; i < 100; i++) void a.channel.onMessage('join', { floor: 1, hidden: false });
	await tick(UI_V_JOIN_MIN_INTERVAL_MS * 3);
	expect(service.join.mock.calls.length).toBeLessThanOrEqual(2);
});

test('走っている join が長引くときも、列に積むのは次の 1 本まで', async () => {
	const { service, calls, connect } = setup(5000);
	const a = await connect();
	void a.channel.onMessage('join', { floor: 1, hidden: false });
	await tick(0);
	for (let i = 0; i < 50; i++) void a.channel.onMessage('join', { floor: 1, hidden: i % 2 === 1 });
	await tick(4000);
	expect(service.join).toHaveBeenCalledTimes(1); // 走っている間は次を始めない
	await tick(1000 + UI_V_JOIN_MIN_INTERVAL_MS);
	await tick(5000);
	expect(service.join).toHaveBeenCalledTimes(2);
	expect(calls.at(-1)).toEqual({ floor: 1, hidden: true }); // 最後は i = 49
});

test('dispose のあとは行わない（待っていた join も、その返事も）', async () => {
	const { service, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	const waiting = a.channel.onMessage('join', { floor: 1, hidden: true });
	a.connection.dispose();
	await waiting; // 待っていた人には終わりを知らせる
	await tick(UI_V_JOIN_MIN_INTERVAL_MS * 3);
	expect(service.join).toHaveBeenCalledTimes(1);
	expect(service.leave).toHaveBeenCalledTimes(1);
});

test('別の集まりへ移された入り直し（reseated → resume）は、間引きで落ちない', async () => {
	const { service, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	// 直後（間隔の内）に移された。入り直しは resume（見るだけの画面が居場所を奪わない。A-I1）
	a.subscriber.emit('hataUiVUser:a', { type: 'reseated', body: { userId: 'a', connId: 'conn1' } });
	await tick(0);
	expect(service.join).toHaveBeenCalledTimes(1);
	expect(service.resume).toHaveBeenCalledTimes(1);
	expect(service.resume.mock.calls[0][2]).toEqual({ floor: 1, hidden: false });
});

test('wave と ping は、列で待っているものが 1 本あれば束ねる', async () => {
	const { service, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	for (let i = 0; i < 100; i++) {
		void a.channel.onMessage('wave', null);
		void a.channel.onMessage('ping', null);
	}
	await tick(0);
	expect(service.wave.mock.calls.length).toBeLessThanOrEqual(2);
	expect(service.ping.mock.calls.length).toBeLessThanOrEqual(2);
	expect(service.wave.mock.calls.length).toBeGreaterThanOrEqual(1);
	expect(service.ping.mock.calls.length).toBeGreaterThanOrEqual(1);
});

test('wave と ping は、1 本ずつ終わるのを待てば、毎回サービスに届く', async () => {
	const { service, connect } = setup();
	const a = await connect();
	await a.channel.onMessage('join', { floor: 1, hidden: false });
	for (let i = 0; i < 3; i++) {
		await a.channel.onMessage('ping', null);
		await a.channel.onMessage('wave', null);
	}
	expect(service.ping).toHaveBeenCalledTimes(3);
	expect(service.wave).toHaveBeenCalledTimes(3);
});
