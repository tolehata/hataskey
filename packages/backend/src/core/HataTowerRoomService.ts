/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomInt, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import promiseLimit from 'promise-limit';
import { HataTower, simulateHataTowerDrop } from 'misskey-bubble-game';
import type { HataTowerDrop, HataTowerMode } from 'misskey-bubble-game';
import type { MiUser } from '@/models/User.js';
import type { Packed } from '@/misc/json-schema.js';
import { CacheService } from '@/core/CacheService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import { HataTowerMaterialService } from './HataTowerMaterialService.js';
import type { HataTowerPool } from './HataTowerMaterialService.js';
import { applyDrop, assertCanStart, assertTurn, createRoom, findMember, HATA_TOWER_TURN_MS, joinRoom, leaveRoom, resetRoom, roomMembers, RoomRuleError, setReady, startRoom } from './hata-tower/room.js';
import type { HataTowerRoom } from './hata-tower/room.js';
import { HATA_TOWER_ROOM_STORE } from './hata-tower/room-store.js';
import type { HataTowerRoomStore } from './hata-tower/room-store.js';

const CODE_TRIES = 5;
/** 期限のあと、通信の遅れを待つ時間。これを過ぎたら時間切れにする */
const TIMEOUT_GRACE_MS = 1000;
/** 前の動きが終わる前に落とす操作は断る。時計の揺れとして許す幅 */
const EARLY_GRACE_MS = 500;
/** 同時に計算する塔の数（この処理の中で） */
const SIMULATIONS_MAX = 2;

const random = () => randomInt(2 ** 32) / 2 ** 32;

function shuffle<T>(list: T[]): T[] {
	const result = [...list];
	for (let i = result.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

export class HataTowerRoomError extends Error {
	constructor(public readonly reason: 'full' | 'playing' | 'notFound' | 'notMember' | 'forbidden' | 'tooMany') {
		super(`Hata tower room error: ${reason}`);
	}
}

/**
 * 旗鯖fork: つみつみハタキュの部屋。塔はサーバーが 1 手ずつ計算し、動きの記録を参加者に配る。
 * 部屋を変える処理は、部屋の鍵の中で読み直してから行い、書いたあとに知らせる。
 */
@Injectable()
export class HataTowerRoomService {
	private simulate = promiseLimit<HataTowerDrop>(SIMULATIONS_MAX);

	constructor(
		@Inject(HATA_TOWER_ROOM_STORE)
		private store: HataTowerRoomStore,

		private cacheService: CacheService,
		private userEntityService: UserEntityService,
		private materialService: HataTowerMaterialService,
		private globalEventService: GlobalEventService,
	) {
	}

	@bindThis
	public async create(me: MiUser, isPublic: boolean, mode: HataTowerMode): Promise<Packed<'HataTowerRoom'>> {
		return await this.enter(me, async () => {
			for (let i = 0; i < CODE_TRIES; i++) {
				const room = createRoom(String(randomInt(100000, 1000000)), me.id, isPublic, mode);
				const result = await this.store.create(room);
				if (result === 'ok') return room;
				if (result === 'tooMany') break;
			}
			throw new HataTowerRoomError('tooMany');
		});
	}

	@bindThis
	public async join(me: MiUser, code: string): Promise<Packed<'HataTowerRoom'>> {
		return await this.enter(me, () => this.store.withLock(code, async () => {
			const room = await this.store.get(code);
			if (room == null) throw new HataTowerRoomError('notFound');
			const isMember = roomMembers(room).some(p => p.userId === me.id);
			if (!isMember && (await this.blockedBy(me.id))(room)) throw new HataTowerRoomError('forbidden');
			try {
				const next = joinRoom(room, me.id);
				await this.store.save(next);
				if (next !== room) this.publishRoom(next);
				return next;
			} catch (err) {
				if (err instanceof RoomRuleError && (err.reason === 'full' || err.reason === 'playing')) throw new HataTowerRoomError(err.reason);
				throw err;
			}
		}));
	}

	/** 1 人が入れる部屋は 1 つ。新しい部屋に入れたら、前の部屋から抜ける */
	private async enter(me: MiUser, into: () => Promise<HataTowerRoom>): Promise<Packed<'HataTowerRoom'>> {
		// 鍵は必ず「人 → 部屋」の順に取る（逆の順で取る所は無い）
		return await this.store.withLock(`user:${me.id}`, async () => {
			const previous = await this.store.getUserRoom(me.id);
			const room = await into();
			await this.store.markPresent(room.code, me.id);
			await this.store.setUserRoom(me.id, room.code);
			if (previous != null && previous !== room.code) await this.leave(me, previous);
			return await this.pack(room);
		});
	}

	@bindThis
	public async leave(me: MiUser, code: string): Promise<void> {
		try {
			await this.remove(me.id, code);
		} catch (err) {
			// 先に部屋が消えていれば、抜けたのと同じ
			if (!(err instanceof HataTowerRoomError)) throw err;
		}
	}

	/** 部屋の画面を開いている間、定期的に呼ぶ */
	@bindThis
	public async present(me: MiUser, code: string): Promise<void> {
		await this.getAsMember(me, code);
		await this.store.markPresent(code, me.id);
	}

	/** 画面を閉じたまま戻らない人を外す。残すと、準備が完了せずゲームを始められない。ゲーム中は時間切れで進むので外さない */
	@bindThis
	public async removeAbsent(code: string): Promise<void> {
		const room = await this.store.get(code);
		if (room == null || room.phase === 'playing') return;
		for (const userId of await this.store.absentOf(code, roomMembers(room).map(p => p.userId))) {
			await this.remove(userId, code, true);
		}
	}

	private async remove(userId: MiUser['id'], code: string, onlyIfAbsent = false): Promise<void> {
		await this.change(code, async room => {
			// 鍵を待つ間に、戻ってきたり、ゲームが始まったりしていないか
			if (onlyIfAbsent && (room.phase === 'playing' || (await this.store.absentOf(code, [userId])).length === 0)) return;
			const now = Date.now();
			const next = leaveRoom(room, userId, now);
			if (await this.store.getUserRoom(userId) === code) await this.store.setUserRoom(userId, null);
			if (next == null) {
				await this.store.remove(code);
				this.globalEventService.publishHataTowerRoomStream(code, 'closed', null);
				return;
			}
			const turnChanged = room.phase === 'playing' && (next.turn !== room.turn || next.phase === 'ended');
			if (turnChanged) await this.store.setAim(code, null);
			await this.store.save(next);
			const wasAlive = room.phase === 'playing' && !findMember(room, userId).out;
			if (wasAlive) this.globalEventService.publishHataTowerRoomStream(code, 'out', { userId, reason: 'left' });
			if (turnChanged) this.publishTurn(next, now);
			this.publishRoom(next);
		});
	}

	/** 一覧に出す部屋。塔の中身は重いので入れない */
	@bindThis
	public async list(me: MiUser): Promise<Packed<'HataTowerRoom'>[]> {
		const [rooms, isBlocked] = await Promise.all([this.store.listPublic(), this.blockedBy(me.id)]);
		const packed = await Promise.all(rooms.filter(room => !isBlocked(room)).map(async room => {
			const members = new Set(roomMembers(room).map(p => p.userId));
			const shown = await this.pack({ ...room, tower: null });
			return { ...shown, players: shown.players.filter(p => members.has(p.user.id)) };
		}));
		// 利用者が削除されて、だれも残っていない部屋は出さない
		return packed.filter(room => room.players.length > 0);
	}

	@bindThis
	public async show(me: MiUser, code: string): Promise<Packed<'HataTowerRoom'>> {
		return await this.pack(await this.getAsMember(me, code));
	}

	/** 今の回に使う素材。重いので、部屋の知らせには入れない */
	@bindThis
	public async pool(me: MiUser, code: string): Promise<HataTowerPool | null> {
		await this.getAsMember(me, code);
		return await this.store.getPool(code);
	}

	private async getAsMember(me: MiUser, code: string): Promise<HataTowerRoom> {
		const room = await this.store.get(code);
		if (room == null) throw new HataTowerRoomError('notFound');
		if (!roomMembers(room).some(p => p.userId === me.id)) throw new HataTowerRoomError('notMember');
		return room;
	}

	@bindThis
	public async ready(me: MiUser, code: string, ready: boolean): Promise<void> {
		await this.change(code, async room => {
			const next = setReady(room, me.id, ready);
			if (next === room) return;
			await this.store.save(next);
			this.publishRoom(next);
		});
	}

	@bindThis
	public async start(me: MiUser, code: string): Promise<void> {
		await this.change(code, async room => {
			assertCanStart(room, me.id);
			// 素材は回ごとに選び直して預ける。遊んでいる間に消された素材も、この回では使い続ける
			const pool = room.mode === 'materials' ? await this.materialService.pool(roomMembers(room).map(p => p.userId)) : null;
			if (pool != null) await this.store.setPool(code, pool);
			const now = Date.now();
			const next = startRoom(room, me.id, new HataTower({ random, shapes: pool?.shapes }).serialize(), shuffle, now, pool == null ? null : randomUUID());
			await this.store.setAim(code, null);
			await this.store.save(next);
			this.publishTurn(next, now);
			this.publishRoom(next);
		});
	}

	@bindThis
	public async again(me: MiUser, code: string): Promise<void> {
		await this.change(code, async room => {
			const next = resetRoom(room, me.id);
			await this.store.save(next);
			this.publishRoom(next);
		});
	}

	/** 番の人が狙っている位置。何度も来るので、部屋の鍵は取らない */
	@bindThis
	public async aim(me: MiUser, code: string, x: number, angle: number): Promise<void> {
		const room = await this.store.get(code);
		if (room?.phase !== 'playing' || room.players[room.turn].userId !== me.id) return;
		await this.store.setAim(code, { x, angle });
		this.globalEventService.publishHataTowerRoomStream(code, 'aim', { userId: me.id, x, angle });
	}

	@bindThis
	public async drop(me: MiUser, code: string, x: number, angle: number): Promise<void> {
		await this.change(code, async room => {
			assertTurn(room, me.id);
			const now = Date.now();
			if (now < room.deadline! - HATA_TOWER_TURN_MS - EARLY_GRACE_MS) return;
			if (this.isTimeUp(room, now)) await this.dropByTimeout(room);
			else await this.dropPiece(room, x, angle, 'player');
		});
	}

	/** 参加者のだれかの画面が、時間切れを知らせた。本当に過ぎているかはここで決める */
	@bindThis
	public async claimTimeIsUp(me: MiUser, code: string): Promise<void> {
		await this.change(code, async room => {
			findMember(room, me.id);
			if (this.isTimeUp(room, Date.now())) await this.dropByTimeout(room);
		});
	}

	private isTimeUp(room: HataTowerRoom, now: number): boolean {
		return room.phase === 'playing' && now >= room.deadline! + TIMEOUT_GRACE_MS;
	}

	private async dropByTimeout(room: HataTowerRoom): Promise<void> {
		const aim = await this.store.getAim(room.code) ?? { x: 0, angle: 0 };
		await this.dropPiece(room, aim.x, aim.angle, 'timeout');
	}

	private async dropPiece(room: HataTowerRoom, x: number, angle: number, cause: 'player' | 'timeout'): Promise<void> {
		const { code } = room;
		const userId = room.players[room.turn].userId;
		const tower = room.tower!;
		const pool = room.mode === 'materials' ? await this.store.getPool(code) : null;
		const result = await this.simulate(() => simulateHataTowerDrop(tower, x, angle, { random, shapes: pool?.shapes }));
		const now = Date.now();
		const { room: next, out } = applyDrop(room, userId, result, cause, now);
		await this.store.setAim(code, null);
		await this.store.save(next);

		const { state: _, ...drop } = result;
		this.globalEventService.publishHataTowerRoomStream(code, 'dropped', { userId, cause, shape: tower.queue[0], drop, revision: next.revision });
		if (out != null) this.globalEventService.publishHataTowerRoomStream(code, 'out', out);
		this.publishTurn(next, now);
		this.publishRoom(next);
	}

	/** 部屋の鍵の中で、読み直した部屋を渡す。決まりに合わない操作（番でない・もう抜けた、など）は捨てる */
	private async change(code: string, fn: (room: HataTowerRoom) => Promise<void>): Promise<void> {
		await this.store.withLock(code, async () => {
			const room = await this.store.get(code);
			if (room == null) throw new HataTowerRoomError('notFound');
			try {
				await fn(room);
			} catch (err) {
				if (!(err instanceof RoomRuleError)) throw err;
			}
		});
	}

	private publishRoom(room: HataTowerRoom): void {
		this.globalEventService.publishHataTowerRoomStream(room.code, 'room', { revision: room.revision });
	}

	/** 次の番か、決着を知らせる */
	private publishTurn(room: HataTowerRoom, now: number): void {
		if (room.phase === 'ended') {
			this.globalEventService.publishHataTowerRoomStream(room.code, 'ended', { winnerId: room.winnerId!, height: room.tower!.height });
		} else {
			this.globalEventService.publishHataTowerRoomStream(room.code, 'turn', { userId: room.players[room.turn].userId, remainingMs: room.deadline! - now, revision: room.revision });
		}
	}

	/** ブロックしている・されている相手がいる部屋か */
	private async blockedBy(userId: MiUser['id']): Promise<(room: HataTowerRoom) => boolean> {
		const [blocking, blocked] = await Promise.all([
			this.cacheService.userBlockingCache.fetch(userId),
			this.cacheService.userBlockedCache.fetch(userId),
		]);
		return room => roomMembers(room).some(p => blocking.has(p.userId) || blocked.has(p.userId));
	}

	private async pack(room: HataTowerRoom): Promise<Packed<'HataTowerRoom'>> {
		const users = new Map((await this.userEntityService.packMany(room.players.map(p => p.userId), null, { schema: 'UserLite' })).map(u => [u.id, u]));
		let tower: Packed<'HataTowerRoom'>['tower'] = null;
		if (room.tower != null) {
			// 次の 3 匹より先は見せない
			const { bag: _, ...visible } = room.tower;
			tower = visible;
		}
		return {
			code: room.code,
			isPublic: room.isPublic,
			mode: room.mode,
			phase: room.phase,
			hostId: room.hostId,
			// 消えた人は形を作れないので飛ばす
			players: room.players.flatMap(({ userId, ready, out }) => users.has(userId) ? [{ user: users.get(userId)!, ready, out }] : []),
			turnUserId: room.phase === 'playing' ? room.players[room.turn].userId : null,
			remainingMs: room.deadline == null ? null : Math.max(0, room.deadline - Date.now()),
			tower,
			poolId: room.poolId ?? null,
			winnerId: room.winnerId,
			revision: room.revision,
		};
	}
}
