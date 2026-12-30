/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { applyDrop, createRoom, joinRoom, leaveRoom, resetRoom, setReady, startRoom } from '@/core/hata-tower/room.js';
import type { HataTowerRoom } from '@/core/hata-tower/room.js';
import type { HataTowerDrop, HataTowerState } from 'misskey-bubble-game';

const NOW = 1_000_000;
const tower: HataTowerState = { pieces: [], bag: [], queue: ['a', 'b', 'c', 'd'], nextId: 1, height: 0, best: 0, placed: 0, fallen: 0 };
const drop = (lost = 0): HataTowerDrop => ({ state: { ...tower, placed: 1, fallen: lost }, pieceId: 1, lost, height: 10, durationMs: 3000, frames: [] });
const keep = <T>(list: T[]) => list;

function room(...others: string[]): HataTowerRoom {
	return others.reduce((r, id) => setReady(joinRoom(r, id), id, true), createRoom('123456', 'host', true, 'hatakyu'));
}

const playing = (...others: string[]) => startRoom(room(...others), 'host', tower, keep, NOW);
const turnOf = (r: HataTowerRoom) => r.players[r.turn].userId;
const outs = (r: HataTowerRoom) => r.players.filter(p => p.out).map(p => p.userId);

describe('つみつみハタキュの部屋の出入り', () => {
	test('4 人まで入れ、5 人目は断る。いる人がもう一度入っても変わらない', () => {
		const full = room('a', 'b', 'c');
		expect(() => joinRoom(full, 'd')).toThrow(expect.objectContaining({ reason: 'full' }));
		expect(joinRoom(full, 'a')).toEqual(full);
	});

	test('遊んでいる間は、新しい人も抜けた人も入れない', () => {
		const r = playing('a', 'b');
		expect(() => joinRoom(r, 'x')).toThrow(expect.objectContaining({ reason: 'playing' }));
		expect(() => joinRoom(leaveRoom(r, 'a', NOW)!, 'a')).toThrow(expect.objectContaining({ reason: 'playing' }));
		expect(joinRoom(r, 'a')).toEqual(r);
	});

	test('主が抜けると先に入った人が主になり、全員抜けると部屋が無くなる', () => {
		const r = leaveRoom(room('a', 'b'), 'host', NOW)!;
		expect(r.hostId).toBe('a');
		expect(r.players.map(p => p.userId)).toEqual(['a', 'b']);
		expect(leaveRoom(leaveRoom(r, 'a', NOW)!, 'b', NOW)).toBeNull();
	});
});

describe('つみつみハタキュの部屋の開始', () => {
	test('主だけが、2 人以上で、ほかの全員が準備完了のときに始められる', () => {
		expect(() => startRoom(room('a'), 'a', tower, keep, NOW)).toThrow(expect.objectContaining({ reason: 'notHost' }));
		expect(() => startRoom(room(), 'host', tower, keep, NOW)).toThrow(expect.objectContaining({ reason: 'notReady' }));
		expect(() => startRoom(setReady(room('a', 'b'), 'b', false), 'host', tower, keep, NOW)).toThrow(expect.objectContaining({ reason: 'notReady' }));
		expect(() => startRoom(playing('a'), 'host', tower, keep, NOW)).toThrow(expect.objectContaining({ reason: 'playing' }));
	});

	test('順番を混ぜ、最初の人の持ち時間は 20 秒', () => {
		const r = startRoom(room('a', 'b'), 'host', tower, list => list.toReversed(), NOW);
		expect(r.players.map(p => p.userId)).toEqual(['b', 'a', 'host']);
		expect([turnOf(r), r.phase, r.deadline]).toEqual(['b', 'playing', NOW + 20000]);
	});
});

describe('つみつみハタキュの部屋の進行', () => {
	test('番の人だけが落とせ、落とさなければ動きが終わってから次の人の 20 秒が始まる', () => {
		const r = playing('a', 'b');
		expect(() => applyDrop(r, 'a', drop(), 'player', NOW)).toThrow(expect.objectContaining({ reason: 'notYourTurn' }));
		const { room: next, out } = applyDrop(r, 'host', drop(), 'player', NOW);
		expect([turnOf(next), next.deadline, out]).toEqual(['a', NOW + 3000 + 20000, null]);
		expect(next.revision).toBeGreaterThan(r.revision);
		expect(r).toEqual(playing('a', 'b'));
	});

	test('動きの長さに端数があっても、期限は整数になる', () => {
		const { room: next } = applyDrop(playing('a', 'b'), 'host', { ...drop(), durationMs: 941.7 }, 'player', NOW);
		expect(next.deadline).toBe(NOW + 942 + 20000);
	});

	test('一度に 3 匹崩れても、脱落は落とした 1 人だけ', () => {
		const { room: r, out } = applyDrop(playing('a', 'b'), 'host', drop(3), 'player', NOW);
		expect(outs(r)).toEqual(['host']);
		expect(out).toEqual({ userId: 'host', reason: 'fell' });
		expect(turnOf(r)).toBe('a');
	});

	test('脱落した人の番は飛ばし、最後の 1 人が勝つ', () => {
		let r = applyDrop(playing('a', 'b'), 'host', drop(), 'player', NOW).room;
		r = applyDrop(r, 'a', drop(1), 'player', NOW).room;
		r = applyDrop(r, 'b', drop(), 'player', NOW).room;
		expect(turnOf(r)).toBe('host');
		r = applyDrop(r, 'host', drop(), 'player', NOW).room;
		expect(turnOf(r)).toBe('b');
		r = applyDrop(r, 'b', drop(1), 'player', NOW).room;
		expect([r.phase, r.winnerId, r.deadline]).toEqual(['ended', 'host', null]);
		expect(() => applyDrop(r, 'host', drop(), 'player', NOW)).toThrow(expect.objectContaining({ reason: 'notPlaying' }));
	});

	test('2 回続けて時間切れになると脱落し、間に自分で落とすと数え直す', () => {
		const round = (r: HataTowerRoom, cause: 'player' | 'timeout') => {
			const mine = applyDrop(r, 'host', drop(), cause, NOW);
			return { ...mine, back: () => applyDrop(applyDrop(mine.room, 'a', drop(), 'player', NOW).room, 'b', drop(), 'player', NOW).room };
		};
		let r = round(playing('a', 'b'), 'timeout').back();
		r = round(r, 'player').back();
		r = round(r, 'timeout').back();
		expect(outs(r)).toEqual([]);
		const last = round(r, 'timeout');
		expect(last.out).toEqual({ userId: 'host', reason: 'timeout' });
		expect(outs(last.room)).toEqual(['host']);
	});

	test('番の人が抜けると脱落して次の人の番。番でない人が抜けても番は変わらない', () => {
		const r = leaveRoom(playing('a', 'b', 'c'), 'host', NOW + 5000)!;
		expect([outs(r), turnOf(r), r.deadline, r.hostId]).toEqual([['host'], 'a', NOW + 25000, 'a']);
		const other = leaveRoom(playing('a', 'b'), 'b', NOW + 5000)!;
		expect([turnOf(other), other.deadline]).toEqual(['host', NOW + 20000]);
	});

	test('2 人のときに抜けると、残った人の勝ち', () => {
		const r = leaveRoom(playing('a'), 'host', NOW)!;
		expect([r.phase, r.winnerId]).toEqual(['ended', 'a']);
	});

	test('決着のあとだけ「もう一度」ができ、抜けた人を除いて準備からやり直す', () => {
		expect(() => resetRoom(playing('a'), 'a')).toThrow(expect.objectContaining({ reason: 'playing' }));
		const ended = leaveRoom(applyDrop(playing('a', 'b'), 'host', drop(1), 'player', NOW).room, 'a', NOW)!;
		const r = resetRoom(ended, 'b');
		expect([r.phase, r.tower, r.winnerId, r.deadline]).toEqual(['waiting', null, null, null]);
		expect(r.players).toEqual(['host', 'b'].map(userId => ({ userId, ready: false, out: false, left: false, timeouts: 0 })));
		expect(() => resetRoom(ended, 'a')).toThrow(expect.objectContaining({ reason: 'notMember' }));
	});
});
