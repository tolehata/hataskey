/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// つみつみハタキュの部屋の進行。保存はメモリ、塔は本物の計算で確かめる。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HATA_TOWER_SHAPES } from 'misskey-bubble-game';
import { HataTowerRoomService } from '@/core/HataTowerRoomService.js';
import { MemoryRoomStore } from '@/core/hata-tower/room-store.js';
import type { MiUser } from '@/models/User.js';

const T0 = Date.parse('2026-12-27T00:00:00Z');
const OUTSIDE = 160; // 台の外
const user = (id: string) => ({ id, username: id, host: null }) as MiUser;
const [a, b, c] = ['a', 'b', 'c'].map(user);

function fixture() {
	const store = new MemoryRoomStore();
	const deleted: string[] = [];
	const blocks: [string, string][] = []; // [ブロックした人, された人]
	const published: { code: string; type: string; body: any }[] = [];
	const pool = vi.fn(async (_viewerIds: string[]) => ({ shapes: HATA_TOWER_SHAPES.slice(0, 10).map((shape, i) => ({ ...shape, name: `m:${pool.mock.calls.length}-${i}` })), images: {} }));
	const service = new HataTowerRoomService(
		store,
		{
			userBlockingCache: { fetch: async (id: string) => new Set(blocks.filter(([x]) => x === id).map(([, y]) => y)) },
			userBlockedCache: { fetch: async (id: string) => new Set(blocks.filter(([, y]) => y === id).map(([x]) => x)) },
		} as never,
		{ packMany: async (ids: string[]) => ids.filter(id => !deleted.includes(id)).map(id => ({ id, username: id })).reverse() } as never,
		{ pool } as never,
		{ publishHataTowerRoomStream: (code: string, type: string, body: unknown) => { published.push({ code, type, body }); } } as never,
	);
	const of = (type: string) => published.filter(p => p.type === type).map(p => p.body);

	/** 部屋を作って始め、番の人を返せるようにする */
	async function playing(...others: MiUser[]) {
		const { code } = await service.create(a, true, 'hatakyu');
		for (const u of others) {
			await service.join(u, code);
			await service.ready(u, code, true);
		}
		await service.start(a, code);
		// 真ん中に落とせば必ず載る駒にそろえる
		const started = (await store.get(code))!;
		started.tower!.queue = started.tower!.queue.map(() => 'treasure-found');
		await store.save(started);
		const everyone = [a, ...others];
		const turn = async () => {
			const room = (await store.get(code))!;
			return everyone.find(u => u.id === room.players[room.turn].userId)!;
		};
		published.length = 0;
		return { code, turn, room: async () => (await store.get(code))! };
	}

	return { store, deleted, blocks, published, service, of, playing, pool };
}

/** 前の動きが終わり、次の人が落とせる時刻まで進める */
async function untilTurn(room: { deadline: number | null }) {
	vi.setSystemTime(room.deadline! - 20000);
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: T0 }); });
afterEach(() => { vi.useRealTimers(); });

describe('つみつみハタキュの部屋の出入り', () => {
	test('6 桁の番号の部屋ができ、入ると全員に知らせる', async () => {
		const f = fixture();
		const room = await f.service.create(a, true, 'hatakyu');
		expect(room.code).toMatch(/^[1-9][0-9]{5}$/);
		const joined = await f.service.join(b, room.code);
		expect(joined.players.map(p => p.user.id)).toEqual(['a', 'b']);
		expect(f.of('room')).toEqual([{ revision: joined.revision }]);
	});

	test('無い部屋と、参加していない部屋は見られない', async () => {
		const f = fixture();
		const { code } = await f.service.create(a, true, 'hatakyu');
		await expect(f.service.join(b, '000000')).rejects.toMatchObject({ reason: 'notFound' });
		await expect(f.service.show(b, code)).rejects.toMatchObject({ reason: 'notMember' });
	});

	test.each([['している', ['b', 'a']], ['されている', ['a', 'b']]] as [string, [string, string]][])('ブロック%s相手がいる部屋には入れず、一覧にも出ない', async (_, pair) => {
		const f = fixture();
		const { code } = await f.service.create(a, true, 'hatakyu');
		f.blocks.push(pair);
		await expect(f.service.join(b, code)).rejects.toMatchObject({ reason: 'forbidden' });
		expect(await f.service.list(b)).toEqual([]);
		expect((await f.service.list(c)).map(r => r.code)).toEqual([code]);
	});

	test('別の部屋に入ると、前の部屋からは抜ける。入れなければ、前の部屋に残る', async () => {
		const f = fixture();
		const first = await f.service.create(a, true, 'hatakyu');
		await f.service.join(b, first.code);
		await expect(f.service.join(b, '000000')).rejects.toMatchObject({ reason: 'notFound' });
		expect((await f.store.get(first.code))?.players).toHaveLength(2);
		const second = await f.service.create(b, true, 'hatakyu');
		expect((await f.store.get(first.code))?.players.map(p => p.userId)).toEqual(['a']);
		expect(await f.store.getUserRoom('b')).toBe(second.code);
	});

	test('同時に 2 つの部屋へ入っても、残るのは 1 つ', async () => {
		const f = fixture();
		const [x, y] = [await f.service.create(a, true, 'hatakyu'), await f.service.create(c, true, 'hatakyu')];
		await Promise.all([f.service.join(b, x.code), f.service.join(b, y.code)]);
		const rooms = await Promise.all([x, y].map(r => f.store.get(r.code)));
		expect(rooms.filter(r => r!.players.some(p => p.userId === 'b'))).toHaveLength(1);
	});

	test('待っている間に 60 秒いない人は外れ、主なら交代する。ゲーム中は外さない', async () => {
		const f = fixture();
		const { code } = await f.service.create(a, true, 'hatakyu');
		await f.service.present(a, code);
		await f.service.join(b, code);
		vi.setSystemTime(T0 + 59000);
		await f.service.present(b, code);
		await f.service.removeAbsent(code);
		expect((await f.store.get(code))?.hostId).toBe('a');
		vi.setSystemTime(T0 + 61000);
		await f.service.removeAbsent(code);
		expect(await f.store.get(code)).toMatchObject({ hostId: 'b', players: [{ userId: 'b' }] });
		expect(await f.store.getUserRoom('a')).toBeNull();

		const game = fixture();
		const { code: playing } = await game.playing(b);
		vi.setSystemTime(Date.now() + 100000);
		await game.service.present(b, playing);
		await game.service.removeAbsent(playing);
		expect((await game.store.get(playing))?.players.every(p => !p.left)).toBe(true);
	});

	test('無い部屋・参加していない部屋への在席は断る。無い部屋から抜けるのは断らない', async () => {
		const f = fixture();
		const { code } = await f.service.create(a, true, 'hatakyu');
		await expect(f.service.present(b, code)).rejects.toMatchObject({ reason: 'notMember' });
		await expect(f.service.present(a, '999999')).rejects.toMatchObject({ reason: 'notFound' });
		await expect(f.service.ready(a, '999999', true)).rejects.toMatchObject({ reason: 'notFound' });
		await f.service.leave(a, '999999');
	});

	test('準備の状態が変わらなければ、書きも知らせもしない', async () => {
		const f = fixture();
		const { code, revision } = await f.service.create(a, true, 'hatakyu');
		await f.service.ready(a, code, false);
		expect((await f.store.get(code))?.revision).toBe(revision);
		expect(f.of('room')).toEqual([]);
	});

	test('一覧には、抜けた人を数えず、だれも残っていない部屋を出さない', async () => {
		const f = fixture();
		const { code } = await f.playing(b, c);
		await f.service.leave(c, code);
		expect((await f.service.list(user('z')))[0].players.map(p => p.user.id).sort()).toEqual(['a', 'b']);
		f.deleted.push('a', 'b', 'c');
		expect(await f.service.list(user('z'))).toEqual([]);
	});

	test('全員が抜けると部屋が消え、閉じたことを知らせる', async () => {
		const f = fixture();
		const { code } = await f.service.create(a, true, 'hatakyu');
		await f.service.leave(a, code);
		await f.service.leave(a, code);
		expect(await f.store.get(code)).toBeNull();
		expect(f.of('closed')).toEqual([null]);
	});
});

describe('つみつみハタキュの部屋の進行', () => {
	test('始めると番と塔ができ、次の袋の中身は配らない', async () => {
		const f = fixture();
		const { code } = await f.playing(b);
		vi.setSystemTime(T0 + 5000);
		const room = await f.service.show(b, code);
		expect(room.phase).toBe('playing');
		expect(room.remainingMs).toBe(15000);
		expect(room.tower?.queue).toHaveLength(4);
		expect(room.tower).not.toHaveProperty('bag');
	});

	test('同じ人が同時に 2 回落としても、1 手だけ進む', async () => {
		const f = fixture();
		const { code, turn, room } = await f.playing(b);
		const me = await turn();
		const shape = (await room()).tower!.queue[0];
		await Promise.all([f.service.drop(me, code, 0, 0), f.service.drop(me, code, 0, 0)]);
		expect((await room()).tower?.placed).toBe(1);
		expect(f.of('dropped')).toHaveLength(1);
		expect(f.of('dropped')[0]).toMatchObject({ userId: me.id, cause: 'player', shape, drop: { lost: 0, pieceId: 1 } });
		expect(f.of('dropped')[0].drop).not.toHaveProperty('state');
		const next = await turn();
		expect(next.id).not.toBe(me.id);
		expect(f.of('turn')).toEqual([{ userId: next.id, remainingMs: Math.ceil(f.of('dropped')[0].drop.durationMs) + 20000, revision: (await room()).revision }]);
	});

	test('番でない人・抜けた人・部屋にいない人の操作は、何も起こさない', async () => {
		const f = fixture();
		const { code, turn, room } = await f.playing(b, c);
		const first = await turn();
		const [other, left] = [a, b, c].filter(u => u !== first);
		await f.service.leave(left, code);
		const before = await room();
		f.published.length = 0;
		for (const u of [other, left, user('x')]) {
			await f.service.aim(u, code, 10, 0);
			await f.service.drop(u, code, 0, 0);
		}
		await f.service.claimTimeIsUp(user('x'), code);
		await f.service.start(other, code);
		await f.service.again(other, code);
		expect(await room()).toEqual(before);
		expect(f.published).toEqual([]);
	});

	test('前の動きが終わる前には、次の人は落とせない', async () => {
		const f = fixture();
		const { code, turn, room } = await f.playing(b);
		await f.service.drop(await turn(), code, 0, 0);
		await f.service.drop(await turn(), code, 0, 0);
		expect((await room()).tower?.placed).toBe(1);
		await untilTurn(await room());
		await f.service.drop(await turn(), code, 0, 0);
		expect((await room()).tower?.placed).toBe(2);
	});

	test('時間切れは期限の 1 秒後から。最後に狙った位置に 1 回だけ落ちる', async () => {
		const f = fixture();
		const { code, turn, room } = await f.playing(b);
		const me = await turn();
		await f.service.aim(me, code, 40, 1);
		expect(f.of('aim')).toEqual([{ userId: me.id, x: 40, angle: 1 }]);
		vi.setSystemTime(T0 + 20999);
		await f.service.claimTimeIsUp(b, code);
		expect(f.of('dropped')).toEqual([]);
		vi.setSystemTime(T0 + 21000);
		const spy = vi.spyOn(f.store, 'getAim');
		await Promise.all([f.service.claimTimeIsUp(a, code), f.service.claimTimeIsUp(b, code)]);
		expect(await spy.mock.results[0].value).toEqual({ x: 40, angle: 1 });
		expect(f.of('dropped')).toHaveLength(1);
		expect(f.of('dropped')[0]).toMatchObject({ userId: me.id, cause: 'timeout' });
		const first = f.of('dropped')[0].drop.frames[0].moved[0];
		expect(first[3]).toBe(1);
		expect(await f.store.getAim(code)).toBeNull();
		expect((await room()).tower?.placed).toBe(1);
	});

	test('期限を過ぎてから自分で落としても、時間切れになる', async () => {
		const f = fixture();
		const { code, turn } = await f.playing(b);
		vi.setSystemTime(T0 + 21000);
		await f.service.drop(await turn(), code, OUTSIDE, 0);
		expect(f.of('dropped')[0]).toMatchObject({ cause: 'timeout', drop: { lost: 0 } });
	});

	test('落とした人が脱落し、最後の 1 人が勝つ。もう一度で準備に戻る', async () => {
		const f = fixture();
		const { code, turn, room } = await f.playing(b);
		const loser = await turn();
		const winner = loser === a ? b : a;
		await f.service.drop(loser, code, OUTSIDE, 0);
		expect(f.published.map(p => p.type)).toEqual(['dropped', 'out', 'ended', 'room']);
		expect(f.of('out')).toEqual([{ userId: loser.id, reason: 'fell' }]);
		expect(f.of('ended')).toEqual([{ winnerId: winner.id, height: (await room()).tower!.height }]);
		expect(await f.service.show(a, code)).toMatchObject({ phase: 'ended', winnerId: winner.id, turnUserId: null, remainingMs: null });
		await f.service.again(loser, code);
		expect(await f.service.show(a, code)).toMatchObject({ phase: 'waiting', tower: null, winnerId: null });
	});

	test('番の人が抜けると、脱落と次の番を知らせる。番でない人が抜けても、番は知らせ直さない', async () => {
		const f = fixture();
		const { code, turn } = await f.playing(b, c);
		const me = await turn();
		await f.service.leave(me, code);
		expect(f.published.map(p => p.type)).toEqual(['out', 'turn', 'room']);
		expect(f.of('out')).toEqual([{ userId: me.id, reason: 'left' }]);
		expect(f.of('turn')).toMatchObject([{ userId: (await turn()).id, remainingMs: 20000 }]);

		const g = fixture();
		const other = await g.playing(b, c);
		const now = await other.turn();
		await g.service.leave([a, b, c].find(u => u !== now)!, other.code);
		expect(g.published.map(p => p.type)).toEqual(['out', 'room']);
	});
});

describe('みんなの素材の部屋', () => {
	async function materialsRoom() {
		const f = fixture();
		const { code } = await f.service.create(a, true, 'materials');
		await f.service.join(b, code);
		await f.service.start(a, code);
		expect(f.pool).not.toHaveBeenCalled();
		await f.service.ready(b, code, true);
		await f.service.start(a, code);
		return { ...f, code, room: async () => (await f.store.get(code))! };
	}

	test('ハタキュの部屋では素材を選ばない', async () => {
		const f = fixture();
		const { code } = await f.playing(b);
		expect(f.pool).not.toHaveBeenCalled();
		expect(await f.service.show(a, code)).toMatchObject({ mode: 'hatakyu', poolId: null });
		expect(await f.service.pool(a, code)).toBeNull();
	});

	test('始めるときに参加者全員の分で 1 回だけ選び、参加者は同じ素材を受け取る', async () => {
		const f = await materialsRoom();
		expect(f.pool.mock.calls.map(([ids]) => ids.toSorted())).toEqual([['a', 'b']]);
		const shown = await f.service.show(a, f.code);
		expect(shown.mode).toBe('materials');
		expect(shown.poolId).toEqual(expect.any(String));
		expect(shown.tower!.queue.every(name => name.startsWith('m:1-'))).toBe(true);
		const pool = await f.service.pool(a, f.code);
		expect(pool!.shapes).toHaveLength(10);
		expect(await f.service.pool(b, f.code)).toEqual(pool);
		await expect(f.service.pool(c, f.code)).rejects.toMatchObject({ reason: 'notMember' });
	});

	test('遊んでいる間は同じ形で計算し、もう一度遊ぶと選び直す', async () => {
		const f = await materialsRoom();
		const before = (await f.service.show(a, f.code)).poolId;
		const turn = (await f.room()).players[0].userId === 'a' ? a : b;
		await f.service.drop(turn, f.code, OUTSIDE * 3, 0);
		expect(f.of('dropped')[0].shape).toMatch(/^m:1-/);
		expect(f.pool).toHaveBeenCalledTimes(1);
		expect((await f.room()).phase).toBe('ended');
		await f.service.again(a, f.code);
		await f.service.ready(b, f.code, true);
		await f.service.start(a, f.code);
		expect(f.pool).toHaveBeenCalledTimes(2);
		const after = await f.service.show(a, f.code);
		expect(after.poolId).not.toBe(before);
		expect(after.tower!.queue[0]).toMatch(/^m:2-/);
	});
});
