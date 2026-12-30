/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type * as Redis from 'ioredis';
import type { HataTowerPool } from '../HataTowerMaterialService.js';
import { roomMembers } from './room.js';
import type { HataTowerRoom } from './room.js';

// 旗鯖fork: つみつみハタキュの部屋の保存。本番は Redis（どの処理が受けても続けられるように）、試しはメモリ。

/** 同時に開ける部屋の数（サーバー全体。一覧に出さない部屋も数える） */
export const HATA_TOWER_ROOM_MAX = 50;
/** だれも操作しないまま、部屋が消えるまで */
const ROOM_TTL_SEC = 60 * 30;
/** 在席の知らせが途切れてから、いないとみなすまで。短い切断や読み込み直しでは外さない */
const PRESENT_TTL_SEC = 60;
// 1 手の計算は、混んでいても数秒で終わる。落ちた処理の鍵が残り続けないだけの長さにする
const LOCK_TTL_MS = 30000;
const LOCK_WAIT_MS = 15000;

export type HataTowerAim = { x: number; angle: number };

export interface HataTowerRoomStore {
	/** 同じ部屋を変える処理を、ほかの処理のサーバーも含めて 1 つずつ通す。同じ code を入れ子にしない */
	withLock<T>(code: string, fn: () => Promise<T>): Promise<T>;
	get(code: string): Promise<HataTowerRoom | null>;
	create(room: HataTowerRoom): Promise<'ok' | 'codeTaken' | 'tooMany'>;
	/** 書いて、消えるまでの時間を延ばす */
	save(room: HataTowerRoom): Promise<void>;
	remove(code: string): Promise<void>;
	listPublic(): Promise<HataTowerRoom[]>;
	getUserRoom(userId: string): Promise<string | null>;
	setUserRoom(userId: string, code: string | null): Promise<void>;
	/** 番の人が狙っている位置。時間切れのとき、ここに落とす */
	setAim(code: string, aim: HataTowerAim | null): Promise<void>;
	getAim(code: string): Promise<HataTowerAim | null>;
	/** 今の回に使う素材。部屋といっしょに消える */
	setPool(code: string, pool: HataTowerPool): Promise<void>;
	getPool(code: string): Promise<HataTowerPool | null>;
	/** 部屋の画面を開いている知らせ */
	markPresent(code: string, userId: string): Promise<void>;
	/** 渡した人のうち、しばらく知らせの無い人 */
	absentOf(code: string, userIds: string[]): Promise<string[]>;
}

export const HATA_TOWER_ROOM_STORE = Symbol('HataTowerRoomStore');

export class MemoryRoomStore implements HataTowerRoomStore {
	private tails = new Map<string, Promise<unknown>>();
	private rooms = new Map<string, HataTowerRoom>();
	private users = new Map<string, string>();
	private aims = new Map<string, HataTowerAim>();
	private pools = new Map<string, HataTowerPool>();
	private presentUntil = new Map<string, number>();

	public withLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
		const run = (this.tails.get(code) ?? Promise.resolve()).then(fn);
		this.tails.set(code, run.catch(() => undefined));
		return run;
	}

	public async get(code: string) {
		return structuredClone(this.rooms.get(code) ?? null);
	}

	public async create(room: HataTowerRoom) {
		if (this.rooms.has(room.code)) return 'codeTaken' as const;
		if (this.rooms.size >= HATA_TOWER_ROOM_MAX) return 'tooMany' as const;
		await this.save(room);
		return 'ok' as const;
	}

	public async save(room: HataTowerRoom) {
		this.rooms.set(room.code, structuredClone(room));
	}

	public async remove(code: string) {
		this.rooms.delete(code);
		this.aims.delete(code);
		this.pools.delete(code);
	}

	public async listPublic() {
		return structuredClone([...this.rooms.values()].filter(room => room.isPublic));
	}

	public async getUserRoom(userId: string) {
		return this.users.get(userId) ?? null;
	}

	public async setUserRoom(userId: string, code: string | null) {
		if (code == null) this.users.delete(userId);
		else this.users.set(userId, code);
	}

	public async setAim(code: string, aim: HataTowerAim | null) {
		if (aim == null) this.aims.delete(code);
		else this.aims.set(code, aim);
	}

	public async getAim(code: string) {
		return this.aims.get(code) ?? null;
	}

	public async setPool(code: string, pool: HataTowerPool) {
		this.pools.set(code, structuredClone(pool));
	}

	public async getPool(code: string) {
		return structuredClone(this.pools.get(code) ?? null);
	}

	public async markPresent(code: string, userId: string) {
		this.presentUntil.set(`${code}:${userId}`, Date.now() + PRESENT_TTL_SEC * 1000);
	}

	public async absentOf(code: string, userIds: string[]) {
		return userIds.filter(id => (this.presentUntil.get(`${code}:${id}`) ?? 0) <= Date.now());
	}
}

// 数える・番号の重なりを見る・書くを 1 回で行う。KEYS: 部屋・全部屋の並び
const CREATE = `
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
if redis.call('EXISTS', KEYS[1]) == 1 then return 'codeTaken' end
if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[3]) then return 'tooMany' end
redis.call('SET', KEYS[1], ARGV[5], 'EX', ARGV[2])
redis.call('ZADD', KEYS[2], ARGV[1] + ARGV[2] * 1000, ARGV[4])
return 'ok'`;
// 自分が取った鍵だけを外す
const UNLOCK = 'if redis.call(\'GET\', KEYS[1]) == ARGV[1] then return redis.call(\'DEL\', KEYS[1]) end return 0';

export class RedisRoomStore implements HataTowerRoomStore {
	constructor(
		private redis: Redis.Redis,
		private prefix = 'hata:tower',
	) {
	}

	private key(kind: 'room' | 'user' | 'aim' | 'pool' | 'lock' | 'present', id: string) {
		return `${this.prefix}:${kind}:${id}`;
	}

	private get listKey() {
		return `${this.prefix}:rooms`;
	}

	public async withLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
		const key = this.key('lock', code);
		const token = randomUUID();
		const giveUpAt = Date.now() + LOCK_WAIT_MS;
		while (await this.redis.set(key, token, 'PX', LOCK_TTL_MS, 'NX') !== 'OK') {
			if (Date.now() > giveUpAt) throw new Error('Hata tower room is busy');
			await sleep(20 + Math.random() * 30);
		}
		try {
			return await fn();
		} finally {
			await this.redis.eval(UNLOCK, 1, key, token);
		}
	}

	public async get(code: string): Promise<HataTowerRoom | null> {
		const json = await this.redis.get(this.key('room', code));
		return json == null ? null : JSON.parse(json);
	}

	public async create(room: HataTowerRoom) {
		return await this.redis.eval(CREATE, 2, this.key('room', room.code), this.listKey,
			Date.now(), ROOM_TTL_SEC, HATA_TOWER_ROOM_MAX, room.code, JSON.stringify(room)) as 'ok' | 'codeTaken' | 'tooMany';
	}

	public async save(room: HataTowerRoom) {
		const tx = this.redis.multi()
			.set(this.key('room', room.code), JSON.stringify(room), 'EX', ROOM_TTL_SEC)
			.zadd(this.listKey, Date.now() + ROOM_TTL_SEC * 1000, room.code)
			.expire(this.key('pool', room.code), ROOM_TTL_SEC);
		for (const { userId } of roomMembers(room)) tx.expire(this.key('user', userId), ROOM_TTL_SEC);
		await tx.exec();
	}

	public async remove(code: string) {
		await this.redis.multi().del(this.key('room', code), this.key('aim', code), this.key('pool', code)).zrem(this.listKey, code).exec();
	}

	public async listPublic(): Promise<HataTowerRoom[]> {
		const codes = await this.redis.zrangebyscore(this.listKey, Date.now(), '+inf');
		if (codes.length === 0) return [];
		const rooms = await this.redis.mget(codes.map(code => this.key('room', code)));
		return rooms.flatMap(json => json == null ? [] : [JSON.parse(json) as HataTowerRoom]).filter(room => room.isPublic);
	}

	public async getUserRoom(userId: string) {
		return await this.redis.get(this.key('user', userId));
	}

	public async setUserRoom(userId: string, code: string | null) {
		if (code == null) await this.redis.del(this.key('user', userId));
		else await this.redis.set(this.key('user', userId), code, 'EX', ROOM_TTL_SEC);
	}

	public async setAim(code: string, aim: HataTowerAim | null) {
		if (aim == null) await this.redis.del(this.key('aim', code));
		else await this.redis.set(this.key('aim', code), JSON.stringify(aim), 'EX', ROOM_TTL_SEC);
	}

	public async getAim(code: string): Promise<HataTowerAim | null> {
		const json = await this.redis.get(this.key('aim', code));
		return json == null ? null : JSON.parse(json);
	}

	public async setPool(code: string, pool: HataTowerPool) {
		await this.redis.set(this.key('pool', code), JSON.stringify(pool), 'EX', ROOM_TTL_SEC);
	}

	public async getPool(code: string): Promise<HataTowerPool | null> {
		const json = await this.redis.get(this.key('pool', code));
		return json == null ? null : JSON.parse(json);
	}

	public async markPresent(code: string, userId: string) {
		await this.redis.set(this.key('present', `${code}:${userId}`), '1', 'EX', PRESENT_TTL_SEC);
	}

	public async absentOf(code: string, userIds: string[]) {
		if (userIds.length === 0) return [];
		const marks = await this.redis.mget(userIds.map(id => this.key('present', `${code}:${id}`)));
		return userIds.filter((_, i) => marks[i] == null);
	}
}
