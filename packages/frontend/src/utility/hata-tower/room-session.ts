/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { reactive } from 'vue';
import type * as Misskey from 'misskey-js';
import type { HataTowerPiece } from 'misskey-bubble-game';
import { setTowerMaterials } from './materials.js';
import { preloadMaterials } from './sprites.js';
import { DropPlayback } from './playback.js';

type Channel = Misskey.Channels['hataTowerRoom'];
export type HataTowerRoom = Misskey.entities.HataTowerRoom;
type Bodies = { [K in Exclude<keyof Channel['events'], 'closed'>]: Parameters<Channel['events'][K]>[0] } & { closed: null };
type RoomEvent = { [K in keyof Bodies]: { type: K; body: Bodies[K]; at: number } }[keyof Bodies];
type Send = <K extends keyof Channel['receives']>(type: K, body: Channel['receives'][K]) => void;

/** サーバーは 1 秒 10 回を超えた狙いを捨てる */
const AIM_INTERVAL = 120;
/** 落としたあと、結果が届くのを待つ時間 */
const DROP_WAIT = 3000;
/** 時間切れを知らせるまでの余裕。早すぎると、サーバーがまだ時間内と判断する */
const CLAIM_DELAY = 1000;
/** 知らせが届かなかったときに送り直すまで。サーバーは何度受けても 1 手しか進めない */
const CLAIM_RETRY = 3000;

/**
 * 部屋の進み方。1 手の動きを再生している間に届いた知らせは、再生が終わってから反映する。
 * 時刻はすべて呼ぶ側が渡す（端末の中の時計。サーバーの時計とは比べない）
 */
export function createRoomSession(opts: { meId: string; send: Send }) {
	const state = reactive({
		room: null as HataTowerRoom | null,
		queue: [] as string[],
		height: 0,
		best: 0,
		placed: 0,
		falling: false,
		canPlay: false,
		remoteAim: null as { x: number; angle: number } | null,
		remainingSec: null as number | null,
		notice: null as Bodies['out'] | null,
		closed: false,
	});

	let pieces: HataTowerPiece[] = [];
	let highest: HataTowerPiece[] = [];
	let playback: { player: DropPlayback; event: Bodies['dropped'] } | null = null;
	/** この回に塔へ載った駒の名前。落ちた駒も含む */
	let used = new Set<string>();
	const pending: RoomEvent[] = [];
	let revision = -1;
	let deadline: number | null = null;
	let claimedAt = -Infinity;
	let droppedAt: number | null = null;
	let lastAimAt = -Infinity;
	let nextAim: { x: number; angle: number } | null = null;

	const isPlaying = () => state.room?.phase === 'playing';

	function refresh(now: number) {
		if (droppedAt != null && now - droppedAt >= DROP_WAIT) droppedAt = null;
		state.falling = playback != null;
		state.canPlay = isPlaying() && state.room?.turnUserId === opts.meId && playback == null && droppedAt == null;
		state.remainingSec = isPlaying() && deadline != null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
	}

	function beginTurn(userId: string | null, remainingMs: number | null, at: number) {
		deadline = remainingMs == null ? null : at + remainingMs;
		claimedAt = -Infinity;
		droppedAt = null;
		nextAim = null;
		state.remoteAim = userId == null || userId === opts.meId ? null : { x: 0, angle: 0 };
	}

	function setHeight(height: number) {
		state.height = height;
		if (height >= state.best) {
			state.best = height;
			highest = pieces;
		}
	}

	function apply({ type, body, at }: RoomEvent, now: number) {
		const room = state.room;
		switch (type) {
			case 'pool':
				setTowerMaterials(body);
				void preloadMaterials();
				break;
			case 'room': {
				const isNewTurn = room?.turnUserId !== body.turnUserId || room?.phase !== body.phase || body.tower?.placed !== state.placed;
				state.room = { ...body, players: body.players.map(player => ({ ...player })) }; // 知らせに合わせて書き換えるので、写しを持つ
				if (isNewTurn) beginTurn(body.turnUserId, body.remainingMs, at);
				else if (body.remainingMs != null) deadline = at + body.remainingMs;
				state.closed = false;
				if (body.phase === 'waiting') {
					state.notice = null;
					highest = [];
					used = new Set();
				}
				state.best = body.tower?.best ?? 0;
				state.queue = body.tower?.queue ?? [];
				state.placed = body.tower?.placed ?? 0;
				pieces = body.tower?.pieces ?? [];
				for (const piece of pieces) used.add(piece.shape);
				if (highest.length === 0) highest = pieces;
				setHeight(body.tower?.height ?? 0);
				break;
			}
			case 'aim':
				if (state.remoteAim != null && room?.turnUserId === body.userId) state.remoteAim = { x: body.x, angle: body.angle };
				break;
			case 'dropped':
				// 画面を隠していた間の手は、届いた時刻から数えて、再生を飛ばす
				playback = { player: new DropPlayback(pieces, body, now - at > 1500 ? at : now), event: body };
				used.add(body.shape);
				droppedAt = null;
				nextAim = null;
				deadline = null;
				state.notice = null;
				state.remoteAim = null;
				state.queue = state.queue.slice(1);
				break;
			case 'turn':
				if (room != null) room.turnUserId = body.userId;
				beginTurn(body.userId, body.remainingMs, at);
				break;
			case 'out': {
				const player = room?.players.find(p => p.user.id === body.userId);
				if (player != null) player.out = true;
				state.notice = body;
				break;
			}
			case 'ended':
				if (room != null) Object.assign(room, { phase: 'ended', winnerId: body.winnerId, turnUserId: null });
				deadline = null;
				state.remoteAim = null;
				break;
			case 'closed':
				state.closed = true;
				break;
		}
	}

	function advance(now: number) {
		for (;;) {
			if (playback != null) {
				const { pieces: moved, done } = playback.player.at(now);
				if (!done) return;
				pieces = moved;
				state.placed++;
				setHeight(playback.event.drop.height);
				playback = null;
			}
			const event = pending.shift();
			if (event == null) return;
			apply(event, now);
		}
	}

	function flushAim(now: number) {
		if (nextAim == null || now - lastAimAt < AIM_INTERVAL) return;
		opts.send('aim', nextAim);
		nextAim = null;
		lastAimAt = now;
	}

	function tick(now: number) {
		advance(now);
		refresh(now);
		if (state.canPlay) flushAim(now);
		if (isPlaying() && playback == null && deadline != null && now >= deadline + CLAIM_DELAY && now - claimedAt >= CLAIM_RETRY) {
			claimedAt = now;
			opts.send('claimTimeIsUp', null);
		}
	}

	return {
		state,
		tick,
		receive<K extends keyof Bodies>(type: K, body: Bodies[K], now: number) {
			if (type === 'room' || type === 'turn' || type === 'dropped') {
				const received = (body as { revision: number }).revision;
				if (received < revision) return;
				revision = received;
			}
			pending.push({ type, body, at: now } as RoomEvent);
			advance(now);
			refresh(now);
		},
		frame(now: number): { pieces: readonly HataTowerPiece[]; fallingId: number | null } {
			tick(now);
			return playback == null ? { pieces, fallingId: null } : { pieces: playback.player.at(now).pieces, fallingId: playback.event.drop.pieceId };
		},
		aim(x: number, angle: number, now: number) {
			if (!state.canPlay) return;
			nextAim = { x, angle };
			flushAim(now);
		},
		drop(x: number, angle: number, now: number) {
			if (!state.canPlay) return;
			nextAim = null;
			droppedAt = now;
			opts.send('drop', { x, angle });
			refresh(now);
		},
		/** いちばん高かったときの塔（結果の絵に使う） */
		highest: () => highest,
		used: (): ReadonlySet<string> => used,
	};
}
