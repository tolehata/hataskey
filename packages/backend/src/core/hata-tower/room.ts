/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataTowerDrop, HataTowerMode, HataTowerState } from 'misskey-bubble-game';

// 旗鯖fork: つみつみハタキュの部屋の決まり。DB にも Redis にも触らず、渡した部屋も変えない

export const HATA_TOWER_PLAYERS_MAX = 4;
export const HATA_TOWER_TURN_MS = 20000;
const TIMEOUTS_TO_OUT = 2;

export type HataTowerPlayer = {
	userId: string;
	ready: boolean;
	out: boolean;
	/** 遊んでいる間か決着のあとに抜けた人。並びと名前を出すために、次に始めるまで残す */
	left: boolean;
	/** 続けて時間切れになった回数 */
	timeouts: number;
};

export type HataTowerRoom = {
	code: string;
	hostId: string;
	isPublic: boolean;
	mode: HataTowerMode;
	phase: 'waiting' | 'playing' | 'ended';
	/** 遊んでいる間は、番の順 */
	players: HataTowerPlayer[];
	turn: number;
	/** 番の人が落とせる終わりの時刻 */
	deadline: number | null;
	tower: HataTowerState | null;
	/** 今の回に使う素材（ストアに預けた物）の印。始めるたびに変わる。ハタキュだけで遊ぶ部屋では null */
	poolId: string | null;
	winnerId: string | null;
	/** 変わるたびに増える。画面が古い知らせを捨てるのに使う */
	revision: number;
};

export type HataTowerOut = { userId: string; reason: 'fell' | 'timeout' | 'left' };

export class RoomRuleError extends Error {
	constructor(public readonly reason: 'full' | 'playing' | 'notHost' | 'notReady' | 'notYourTurn' | 'notPlaying' | 'notMember') {
		super(`Hata tower room: ${reason}`);
	}
}

const newPlayer = (userId: string): HataTowerPlayer => ({ userId, ready: false, out: false, left: false, timeouts: 0 });

export function roomMembers(room: HataTowerRoom): HataTowerPlayer[] {
	return room.players.filter(p => !p.left);
}

export function findMember(room: HataTowerRoom, userId: string): HataTowerPlayer {
	const member = roomMembers(room).find(p => p.userId === userId);
	if (member == null) throw new RoomRuleError('notMember');
	return member;
}

function edit(room: HataTowerRoom, fn: (draft: HataTowerRoom) => void): HataTowerRoom {
	const draft = structuredClone(room);
	fn(draft);
	draft.revision++;
	return draft;
}

export function createRoom(code: string, hostId: string, isPublic: boolean, mode: HataTowerMode): HataTowerRoom {
	return { code, hostId, isPublic, mode, phase: 'waiting', players: [newPlayer(hostId)], turn: 0, deadline: null, tower: null, poolId: null, winnerId: null, revision: 1 };
}

export function joinRoom(room: HataTowerRoom, userId: string): HataTowerRoom {
	if (roomMembers(room).some(p => p.userId === userId)) return room;
	if (room.phase !== 'waiting') throw new RoomRuleError('playing');
	if (room.players.length >= HATA_TOWER_PLAYERS_MAX) throw new RoomRuleError('full');
	return edit(room, r => { r.players.push(newPlayer(userId)); });
}

/** 残りが 1 人なら決着にし、まだ続くなら次の残っている人の番にする */
function advance(room: HataTowerRoom, startAt: number) {
	const alive = room.players.filter(p => !p.out);
	if (alive.length <= 1) {
		room.phase = 'ended';
		room.winnerId = alive[0]?.userId ?? null;
		room.deadline = null;
		return;
	}
	do room.turn = (room.turn + 1) % room.players.length; while (room.players[room.turn].out);
	// 動きの長さには端数がある
	room.deadline = Math.ceil(startAt) + HATA_TOWER_TURN_MS;
}

/** だれもいなくなったら null */
export function leaveRoom(room: HataTowerRoom, userId: string, now: number): HataTowerRoom | null {
	findMember(room, userId);
	const next = edit(room, r => {
		const index = r.players.findIndex(p => p.userId === userId);
		if (r.phase === 'waiting') {
			r.players.splice(index, 1);
		} else {
			const player = r.players[index];
			const wasPlaying = r.phase === 'playing' && !player.out;
			player.left = true;
			if (wasPlaying) {
				player.out = true;
				if (r.turn === index || r.players.filter(p => !p.out).length <= 1) advance(r, now);
			}
		}
		if (r.hostId === userId) r.hostId = roomMembers(r)[0]?.userId ?? userId;
	});
	return roomMembers(next).length > 0 ? next : null;
}

export function setReady(room: HataTowerRoom, userId: string, ready: boolean): HataTowerRoom {
	const member = findMember(room, userId);
	if (room.phase !== 'waiting') throw new RoomRuleError('playing');
	if (member.ready === ready) return room;
	return edit(room, r => { findMember(r, userId).ready = ready; });
}

/** この人が今、始められるか。塔と素材を用意する前に確かめる */
export function assertCanStart(room: HataTowerRoom, userId: string) {
	findMember(room, userId);
	if (room.phase !== 'waiting') throw new RoomRuleError('playing');
	if (room.hostId !== userId) throw new RoomRuleError('notHost');
	// 始める操作をする主には、準備完了を求めない
	if (room.players.length < 2 || room.players.some(p => !p.ready && p.userId !== room.hostId)) throw new RoomRuleError('notReady');
}

export function startRoom(room: HataTowerRoom, userId: string, tower: HataTowerState, shuffle: (players: HataTowerPlayer[]) => HataTowerPlayer[], now: number, poolId: string | null = null): HataTowerRoom {
	assertCanStart(room, userId);
	return edit(room, r => {
		r.players = shuffle(r.players);
		r.phase = 'playing';
		r.turn = 0;
		r.tower = tower;
		r.poolId = poolId;
		r.deadline = now + HATA_TOWER_TURN_MS;
	});
}

/** この人が今、落とせるか。塔を計算する前に確かめる */
export function assertTurn(room: HataTowerRoom, userId: string) {
	findMember(room, userId);
	if (room.phase !== 'playing') throw new RoomRuleError('notPlaying');
	if (room.players[room.turn].userId !== userId) throw new RoomRuleError('notYourTurn');
}

/** 1 手の結果を部屋に入れる。何匹崩れても、脱落するのは落とした人だけ */
export function applyDrop(room: HataTowerRoom, userId: string, drop: HataTowerDrop, cause: 'player' | 'timeout', now: number): { room: HataTowerRoom; out: HataTowerOut | null } {
	assertTurn(room, userId);
	let out: HataTowerOut | null = null;
	const next = edit(room, r => {
		const player = r.players[r.turn];
		player.timeouts = cause === 'timeout' ? player.timeouts + 1 : 0;
		if (drop.lost > 0) out = { userId, reason: 'fell' };
		else if (player.timeouts >= TIMEOUTS_TO_OUT) out = { userId, reason: 'timeout' };
		if (out != null) player.out = true;
		r.tower = drop.state;
		advance(r, now + drop.durationMs);
	});
	return { room: next, out };
}

export function resetRoom(room: HataTowerRoom, userId: string): HataTowerRoom {
	findMember(room, userId);
	if (room.phase !== 'ended') throw new RoomRuleError('playing');
	return edit(room, r => {
		r.players = roomMembers(r).map(p => newPlayer(p.userId));
		r.phase = 'waiting';
		r.turn = 0;
		r.tower = null;
		r.winnerId = null;
		r.deadline = null;
	});
}
