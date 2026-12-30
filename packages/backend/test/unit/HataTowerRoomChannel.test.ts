/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// つみつみハタキュの部屋のチャンネル。接続は本物、部屋のサービスは作り物で確かめる。

import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HataTowerRoomError } from '@/core/HataTowerRoomService.js';
import Connection from '@/server/api/stream/Connection.js';
import { HataTowerRoomChannelService } from '@/server/api/stream/channels/hata-tower-room.js';

const CODE = '123456';
const STREAM = `hataTowerRoomStream:${CODE}`;
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function service() {
	const members = new Set(['a']);
	const state: { revision: number; poolId?: string } = { revision: 1 };
	return {
		members, state,
		show: vi.fn(async (me: { id: string }, code: string) => {
			if (!members.has(me.id)) throw new HataTowerRoomError('notMember');
			return { code, ...state };
		}),
		pool: vi.fn(async () => ({ shapes: [], images: {}, of: state.poolId })),
		ready: vi.fn(async () => {}), start: vi.fn(async () => {}), aim: vi.fn(async () => {}), drop: vi.fn(async () => {}),
		present: vi.fn(async (me: { id: string }) => { if (!members.has(me.id)) throw new HataTowerRoomError('notMember'); }), removeAbsent: vi.fn(async () => {}),
		claimTimeIsUp: vi.fn(async () => {}), again: vi.fn(async () => {}), leave: vi.fn(async () => {}),
	};
}

async function connect(s: ReturnType<typeof service>, userId = 'a', params: object = { code: CODE }) {
	const logger = { error: vi.fn() };
	const channels = new HataTowerRoomChannelService(s as never, { getLogger: () => logger } as never);
	const connection = new Connection({ getChannelService: () => channels } as never, {} as never, {} as never, {} as never, { id: userId, host: null } as never, null, {} as never);
	const subscriber = new EventEmitter();
	const socket = Object.assign(new EventEmitter(), { readyState: 1, send: vi.fn(), bufferedAmount: 0 });
	await connection.listen(subscriber, socket as never);
	await connection.connectChannel('ch', params as never, 'hataTowerRoom');
	const say = (type: string, body: unknown) => (connection as any).onChannelMessageRequested({ id: 'ch', type, body });
	const received = () => socket.send.mock.calls.map(([m]) => JSON.parse(m)).filter(m => m.type === 'channel').map(m => ({ type: m.body.type, body: m.body.body }));
	return { connection, subscriber, say, received, logger, connected: () => (connection as any).channels.length === 1 };
}

let opened: Connection[] = [];
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] }); });
afterEach(() => {
	for (const c of opened) c.dispose();
	opened = [];
	vi.useRealTimers();
});
const open = async (...args: Parameters<typeof connect>) => {
	const c = await connect(...args);
	opened.push(c.connection);
	return c;
};

describe('つみつみハタキュの部屋のチャンネル', () => {
	test('参加者だけがつながり、最初に部屋の全体を受け取る', async () => {
		const s = service();
		const c = await open(s);
		expect(c.connected()).toBe(true);
		expect(c.received()).toEqual([{ type: 'room', body: { code: CODE, revision: 1 } }]);

		const other = await open(s, 'b');
		expect(other.connected()).toBe(false);
		expect(other.subscriber.listenerCount(STREAM)).toBe(0);
	});

	test.each([[{}], [{ code: 123456 }], [{ code: '12345' }], [{ code: '123456:x' }]])('番号の形でなければつながらない：%j', async params => {
		const s = service();
		expect((await open(s, 'a', params)).connected()).toBe(false);
		expect(s.show).not.toHaveBeenCalled();
	});

	test('部屋の変化は、読み直した全体にして送る。ほかの知らせはそのまま送る', async () => {
		const s = service();
		const c = await open(s);
		s.state.revision = 2;
		c.subscriber.emit(STREAM, { type: 'turn', body: { userId: 'a', remainingMs: 1, revision: 2 } });
		c.subscriber.emit(STREAM, { type: 'room', body: { revision: 2 } });
		await flush();
		expect(c.received().slice(1)).toEqual([
			{ type: 'turn', body: { userId: 'a', remainingMs: 1, revision: 2 } },
			{ type: 'room', body: { code: CODE, revision: 2 } },
		]);
	});

	test('素材は、変わったときだけ部屋の前に送る。つなぎ直すともう一度送る', async () => {
		const s = service();
		const c = await open(s);
		const change = async (poolId?: string) => {
			s.state.revision++;
			if (poolId != null) s.state.poolId = poolId;
			c.subscriber.emit(STREAM, { type: 'room', body: { revision: s.state.revision } });
			await flush();
		};
		await change('p1');
		await change();
		await change('p2');
		expect(c.received().map(m => m.type)).toEqual(['room', 'pool', 'room', 'room', 'pool', 'room']);
		expect(c.received()[4].body).toMatchObject({ of: 'p2' });
		expect((await open(s)).received().map(m => m.type)).toEqual(['pool', 'room']);
	});

	test('読んでいる間に届いた変化は、まとめて 1 回読み直す', async () => {
		const s = service();
		const c = await open(s);
		s.show.mockClear();
		for (let i = 2; i <= 5; i++) {
			s.state.revision = i;
			c.subscriber.emit(STREAM, { type: 'room', body: { revision: i } });
		}
		await flush();
		expect(s.show).toHaveBeenCalledTimes(2);
		expect(c.received().at(-1)?.body.revision).toBe(5);
	});

	test('抜けたあとは、閉じたことだけを知らせて、ほかは送らない', async () => {
		const s = service();
		const c = await open(s);
		s.members.delete('a');
		c.subscriber.emit(STREAM, { type: 'room', body: { revision: 2 } });
		await flush();
		c.subscriber.emit(STREAM, { type: 'aim', body: { userId: 'b', x: 0, angle: 0 } });
		expect(c.received().slice(1)).toEqual([{ type: 'closed', body: null }]);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('操作をサービスに渡す', async () => {
		const s = service();
		const c = await open(s);
		const me = expect.objectContaining({ id: 'a' });
		for (const [type, body] of [['ready', true], ['start', null], ['claimTimeIsUp', null], ['again', null], ['drop', { x: -160, angle: 1 }], ['drop', { x: 0, angle: Math.PI * 2 + 1 }]] as const) {
			c.say(type, body);
			await flush();
		}
		expect(s.ready).toHaveBeenCalledWith(me, CODE, true);
		for (const fn of [s.start, s.claimTimeIsUp, s.again]) expect(fn).toHaveBeenCalledWith(me, CODE);
		expect(s.drop).toHaveBeenNthCalledWith(1, me, CODE, -160, 1);
		expect(s.drop).toHaveBeenNthCalledWith(2, me, CODE, 0, expect.closeTo(1));
	});

	test.each([
		[{ x: 161, angle: 0 }], [{ x: NaN, angle: 0 }], [{ x: '0', angle: 0 }], [{ x: 0, angle: Infinity }], [{ x: 0 }], [null], [[0, 0]],
	])('形や範囲の違う位置は捨てる：%j', async body => {
		const s = service();
		const c = await open(s);
		c.say('drop', body);
		c.say('aim', body);
		c.say('ready', 'yes');
		expect([s.drop, s.aim, s.ready].flatMap(fn => fn.mock.calls)).toEqual([]);
	});

	test('狙いの知らせは 1 秒に 10 回まで', async () => {
		const s = service();
		const c = await open(s);
		for (let i = 0; i < 15; i++) c.say('aim', { x: i, angle: 0 });
		expect(s.aim).toHaveBeenCalledTimes(10);
		vi.setSystemTime(Date.now() + 1000);
		c.say('aim', { x: 0, angle: 0 });
		expect(s.aim).toHaveBeenCalledTimes(11);
	});

	test('操作は 1 つずつ、1 秒に 10 回まで。処理している間に来た操作は捨てる', async () => {
		const s = service();
		const c = await open(s);
		let finish = () => {};
		s.ready.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
		for (let i = 0; i < 5; i++) c.say('ready', true);
		c.say('aim', { x: 0, angle: 0 });
		expect(s.ready).toHaveBeenCalledTimes(1);
		expect(s.aim).toHaveBeenCalledTimes(1);
		finish();
		await flush();
		vi.setSystemTime(Date.now() + 1000);
		for (let i = 0; i < 20; i++) {
			c.say('ready', true);
			await flush();
		}
		expect(s.ready).toHaveBeenCalledTimes(11);
	});

	test('つながっている間は 20 秒ごとに在席を知らせ、いなくなった人を外す', async () => {
		const s = service();
		const c = await open(s);
		expect(s.present).toHaveBeenCalledTimes(1);
		expect(s.removeAbsent).not.toHaveBeenCalled();
		vi.advanceTimersByTime(20000);
		await flush();
		expect(s.present).toHaveBeenCalledTimes(2);
		expect(s.removeAbsent).toHaveBeenCalledExactlyOnceWith(CODE);
		c.connection.disconnectChannel('ch');
		vi.advanceTimersByTime(60000);
		expect(s.present).toHaveBeenCalledTimes(2);
	});

	test('操作や在席の知らせで部屋が無いと分かったら、閉じたことを知らせる', async () => {
		for (const act of [(c: any) => c.say('start', null), () => vi.advanceTimersByTime(20000)]) {
			const s = service();
			const c = await open(s);
			s.start.mockRejectedValue(new HataTowerRoomError('notFound'));
			s.present.mockRejectedValue(new HataTowerRoomError('notFound'));
			act(c);
			await flush();
			expect(c.received().at(-1)).toEqual({ type: 'closed', body: null });
			expect(c.logger.error).not.toHaveBeenCalled();
		}
	});

	test('閉じると知らせを受けない。閉じただけでは部屋から抜けない', async () => {
		const s = service();
		const c = await open(s);
		c.connection.disconnectChannel('ch');
		expect(c.subscriber.listenerCount(STREAM)).toBe(0);
		expect(s.leave).not.toHaveBeenCalled();
	});

	test('サービスが投げても、記録して接続を続ける', async () => {
		const s = service();
		const c = await open(s);
		s.drop.mockRejectedValueOnce(new Error('busy'));
		c.say('drop', { x: 0, angle: 0 });
		await flush();
		expect(c.logger.error).toHaveBeenCalledTimes(1);
		expect(c.connected()).toBe(true);
	});
});
