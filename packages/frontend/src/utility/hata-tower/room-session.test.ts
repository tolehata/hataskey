/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createRoomSession } from './room-session.js';
import type { HataTowerRoom } from './room-session.js';

const send = vi.fn();
const user = (id: string) => ({ id, username: id }) as HataTowerRoom['players'][number]['user'];
const base: HataTowerRoom = {
	code: '123456', isPublic: false, mode: 'hatakyu', phase: 'playing', hostId: 'a',
	players: ['a', 'b', 'c'].map(id => ({ user: user(id), ready: true, out: false })),
	turnUserId: 'a', remainingMs: 20000, winnerId: null, poolId: null, revision: 5,
	tower: { pieces: [{ id: 1, shape: 'bored', x: 0, y: -40, angle: 0 }], queue: ['waving', 'bored', 'sleeping', 'chatting'], nextId: 2, height: 30, best: 30, placed: 1, fallen: 0 },
};
const dropped = (revision = 6, pieceId = 2, height = 62) => ({
	userId: 'a', cause: 'player' as const, shape: 'waving', revision,
	drop: {
		pieceId, lost: 0, height, durationMs: 2000,
		frames: [{ t: 0, moved: [[pieceId, 5, -300, 0]], removed: [] }, { t: 2000, moved: [[pieceId, 5, -120, 0]], removed: [] }] as { t: number; moved: [number, number, number, number][]; removed: number[] }[],
	},
});
let s: ReturnType<typeof createRoomSession>;

beforeEach(() => {
	send.mockClear();
	s = createRoomSession({ meId: 'a', send });
	s.receive('room', base, 0);
});

describe('操作できる人', () => {
	test('自分の番だけ操作でき、落としたら結果が届くまで操作できない', () => {
		expect(s.state.canPlay).toBe(true);
		s.drop(12, 0.5, 100);
		expect(send).toHaveBeenCalledExactlyOnceWith('drop', { x: 12, angle: 0.5 });
		expect(s.state.canPlay).toBe(false);
		s.drop(12, 0.5, 200);
		expect(send).toHaveBeenCalledOnce();
	});

	test('結果が届かないまま 3 秒たてば、もう一度落とせる', () => {
		s.drop(0, 0, 100);
		s.tick(3000);
		expect(s.state.canPlay).toBe(false);
		s.tick(3200);
		expect(s.state.canPlay).toBe(true);
	});

	test('ほかの人の番と、始まる前は操作できない', () => {
		s.receive('room', { ...base, turnUserId: 'b', revision: 6 }, 0);
		expect(s.state.canPlay).toBe(false);
		s.receive('room', { ...base, phase: 'waiting', tower: null, revision: 7 }, 0);
		expect(s.state.canPlay).toBe(false);
	});
});

describe('再生が終わるまで待つ', () => {
	test('落ちている間に届いた脱落・次の番・部屋は、再生のあとに出る', () => {
		s.receive('dropped', dropped(), 1000);
		s.receive('out', { userId: 'a', reason: 'fell' }, 1001);
		s.receive('turn', { userId: 'b', remainingMs: 22000, revision: 6 }, 1002);
		s.tick(2500);
		expect(s.state).toMatchObject({ falling: true, notice: null, canPlay: false });
		expect(s.state.room?.turnUserId).toBe('a');
		expect(s.state.queue[0]).toBe('bored');
		expect(s.frame(2000).pieces.find(p => p.id === 2)?.y).toBe(-210);

		s.tick(3000);
		expect(s.state.falling).toBe(false);
		expect(s.state.height).toBe(62);
		expect(s.state.room?.turnUserId).toBe('b');
		expect(s.state.room?.players[0].out).toBe(true);
		expect(s.state.notice).toEqual({ userId: 'a', reason: 'fell' });
		expect(s.state.remainingSec).toBe(21); // 届いた時刻（1002）から数える
	});

	test('勝敗も再生のあとに出る', () => {
		s.receive('dropped', dropped(), 0);
		s.receive('ended', { winnerId: 'b', height: 62 }, 1);
		s.tick(1000);
		expect(s.state.room?.phase).toBe('playing');
		s.tick(2000);
		expect(s.state.room).toMatchObject({ phase: 'ended', winnerId: 'b' });
	});

	test('画面を隠している間に溜まった手は、まとめて最後の形になる', () => {
		s.receive('dropped', dropped(6), 0);
		s.receive('turn', { userId: 'b', remainingMs: 22000, revision: 6 }, 1);
		s.receive('dropped', { ...dropped(7, 3, 90), userId: 'b' }, 5000);
		s.receive('turn', { userId: 'c', remainingMs: 22000, revision: 7 }, 5001);
		s.tick(60000);
		expect(s.state).toMatchObject({ falling: false, height: 90 });
		expect(s.frame(60000).pieces.map(p => p.id)).toEqual([1, 2, 3]);
		expect(s.state.room?.turnUserId).toBe('c');
	});
});

describe('つなぎ直し', () => {
	test('古い部屋の状態は捨て、新しい状態で塔・番・残り時間を置き換える', () => {
		s.receive('room', { ...base, revision: 4, turnUserId: 'c' }, 10);
		expect(s.state.room?.turnUserId).toBe('a');
		s.receive('room', { ...base, revision: 9, turnUserId: 'b', remainingMs: 8000, tower: { ...base.tower!, pieces: [], height: 0 } }, 1000);
		s.tick(1000);
		expect(s.state).toMatchObject({ height: 0, remainingSec: 8 });
		expect(s.frame(1000).pieces).toEqual([]);
	});

	test('別のゲームが始まれば、前の結果を残さない', () => {
		s.receive('out', { userId: 'b', reason: 'left' }, 0);
		s.receive('room', { ...base, phase: 'waiting', tower: null, turnUserId: null, remainingMs: null, revision: 10 }, 0);
		expect(s.state).toMatchObject({ notice: null, queue: [], height: 0, remainingSec: null });
	});
});

describe('時間切れ', () => {
	const claims = () => send.mock.calls.filter(([type]) => type === 'claimTimeIsUp');

	test('0 になって 1 秒後に、番が進むまで 3 秒ごとに知らせる', () => {
		s.tick(20900);
		expect(claims()).toHaveLength(0);
		s.tick(21000);
		s.tick(23999);
		expect(claims()).toHaveLength(1);
		s.tick(24000);
		s.tick(25000);
		expect(claims()).toHaveLength(2);
		s.receive('turn', { userId: 'b', remainingMs: 20000, revision: 6 }, 26000);
		s.tick(47000);
		expect(claims()).toHaveLength(3);
	});

	test('脱落した人も知らせるが、終わったあとは知らせない', () => {
		s.receive('out', { userId: 'a', reason: 'fell' }, 0);
		s.tick(21000);
		expect(claims()).toHaveLength(1);
		send.mockClear();
		s.receive('room', { ...base, phase: 'ended', turnUserId: null, remainingMs: null, winnerId: 'b', revision: 8 }, 22000);
		s.tick(90000);
		expect(claims()).toHaveLength(0);
	});
});

describe('狙い', () => {
	test('間隔をあけて送り、最後の狙いは必ず届ける', () => {
		s.aim(1, 0, 0);
		s.aim(2, 0, 20);
		s.aim(3, 0, 40);
		expect(send.mock.calls).toEqual([['aim', { x: 1, angle: 0 }]]);
		s.tick(130);
		s.tick(260);
		expect(send.mock.calls).toEqual([['aim', { x: 1, angle: 0 }], ['aim', { x: 3, angle: 0 }]]);
	});

	test('落としたあとに、古い狙いを送らない', () => {
		s.aim(1, 0, 0);
		s.aim(2, 0, 20);
		s.drop(2, 0, 30);
		s.tick(500);
		expect(send.mock.calls.map(([type]) => type)).toEqual(['aim', 'drop']);
	});

	test('ほかの人の狙いは、その人の番の間だけ出す', () => {
		s.receive('aim', { userId: 'b', x: 9, angle: 0 }, 0);
		expect(s.state.remoteAim).toBeNull();
		s.receive('turn', { userId: 'b', remainingMs: 20000, revision: 6 }, 0);
		expect(s.state.remoteAim).toEqual({ x: 0, angle: 0 });
		s.receive('aim', { userId: 'b', x: 9, angle: 1 }, 0);
		expect(s.state.remoteAim).toEqual({ x: 9, angle: 1 });
		s.receive('turn', { userId: 'a', remainingMs: 20000, revision: 7 }, 0);
		expect(s.state.remoteAim).toBeNull();
	});
});

test('部屋が閉じられたら、そのことが分かる', () => {
	s.receive('closed', null, 0);
	expect(s.state.closed).toBe(true);
});
