/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI V の「同じ火を囲む人」の居場所の保存（設計 6.7.3）。
// 本番は Redis（複数の処理で同じ集まりが見えるように）、テストはメモリ。
// 入退室の決まりは HataUiVPresenceService が持つ。ここは読み書きと、入退室を 1 つずつ通す排他だけ。

import { randomUUID } from 'node:crypto';
import type * as Redis from 'ioredis';
import type { UiVFloor, UiVRoom } from './rooms.js';

/** 開いている UI V の画面 1 つ。order が一番大きい画面（最後に join した画面）が、その人の居場所を決める。 */
export type UiVSession = { userId: string; connId: string; floor: UiVFloor; hidden: boolean; roomId: string; lastPing: number; order: number };

/**
 * 保存する集まり。members（来た順・姿を見せる人だけ）に加えて、
 * viewers にその集まりを見ている画面（姿を見せない画面・見るだけの画面も含む）の鍵を持つ。
 * order は作った順。見ている画面がなくなったら消す。
 */
export type StoredUiVRoom = UiVRoom & { viewers: string[]; order: number };

/** 1 回の入退室で変わるもの。commit でまとめて書く（Redis では MULTI）。 */
export type PresenceChange = {
	setRooms: StoredUiVRoom[];
	deleteRooms: string[];
	setSessions: UiVSession[];
	deleteSessions: { userId: string; connId: string }[];
};

export interface PresenceStore {
	/** 入退室・掃除を、ほかの処理（ほかの処理のサーバーも含む）と重ならないように 1 つずつ通す。入れ子にしない。 */
	withLock<T>(fn: () => Promise<T>): Promise<T>;
	/** 画面と集まりの順番の番号。増えるだけ。 */
	nextOrder(): Promise<number>;
	/** すべての集まり。作った順。 */
	listRooms(): Promise<StoredUiVRoom[]>;
	getRoom(roomId: string): Promise<StoredUiVRoom | null>;
	/** その人の開いている画面。 */
	listSessions(userId: string): Promise<UiVSession[]>;
	/** すべての人の開いている画面（オンラインの一覧が、姿を見せない人を外すために一度に読む）。 */
	listAllSessions(): Promise<UiVSession[]>;
	/** lastPing が before 以下の画面。 */
	staleSessions(before: number): Promise<{ userId: string; connId: string }[]>;
	commit(change: PresenceChange): Promise<void>;
	/**
	 * ping。まだある画面の lastPing だけを進める（外された画面は生き返らせない）。
	 * その画面がまだあれば true、外された・知らない画面なら false（呼び手が入り直すかを決める）。
	 */
	touch(userId: string, connId: string, now: number): Promise<boolean>;
	/** 手を振る間隔。前に振ってから intervalMs 経っていれば記録して true。 */
	tryWave(userId: string, now: number, intervalMs: number): Promise<boolean>;
}

export const HATA_UI_V_PRESENCE_STORE = Symbol('HataUiVPresenceStore');

/** 画面の鍵。userId に「:」は入らないので、最初の「:」で分けられる（connId には何が入ってもよい）。 */
export function sessionKey(userId: string, connId: string): string {
	return `${userId}:${connId}`;
}

export function parseSessionKey(key: string): { userId: string; connId: string } {
	const i = key.indexOf(':');
	return { userId: key.slice(0, i), connId: key.slice(i + 1) };
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

export class MemoryPresenceStore implements PresenceStore {
	private tail: Promise<unknown> = Promise.resolve();
	private order = 0;
	private rooms = new Map<string, StoredUiVRoom>();
	private sessions = new Map<string, Omit<UiVSession, 'lastPing'>>();
	private pings = new Map<string, number>();
	private waves = new Map<string, number>();

	public withLock<T>(fn: () => Promise<T>): Promise<T> {
		const run = this.tail.then(fn);
		this.tail = run.catch(() => undefined);
		return run;
	}

	public async nextOrder(): Promise<number> {
		return ++this.order;
	}

	public async listRooms(): Promise<StoredUiVRoom[]> {
		return [...this.rooms.values()].map(r => structuredClone(r)).sort(byOrder);
	}

	public async getRoom(roomId: string): Promise<StoredUiVRoom | null> {
		const room = this.rooms.get(roomId);
		return room ? structuredClone(room) : null;
	}

	public async listSessions(userId: string): Promise<UiVSession[]> {
		const out: UiVSession[] = [];
		for (const [key, s] of this.sessions) {
			if (s.userId === userId) out.push({ ...s, lastPing: this.pings.get(key) ?? 0 });
		}
		return out.sort(byOrder);
	}

	public async listAllSessions(): Promise<UiVSession[]> {
		return [...this.sessions].map(([key, s]) => ({ ...s, lastPing: this.pings.get(key) ?? 0 })).sort(byOrder);
	}

	public async staleSessions(before: number): Promise<{ userId: string; connId: string }[]> {
		// Redis の ZRANGEBYSCORE と同じ並び（時刻、同じなら鍵の順）
		return [...this.pings]
			.filter(([, at]) => at <= before)
			.sort(([ka, a], [kb, b]) => a - b || (ka < kb ? -1 : ka > kb ? 1 : 0))
			.map(([key]) => parseSessionKey(key));
	}

	public async commit(change: PresenceChange): Promise<void> {
		for (const room of change.setRooms) this.rooms.set(room.id, structuredClone(room));
		for (const id of change.deleteRooms) this.rooms.delete(id);
		for (const { lastPing, ...s } of change.setSessions) {
			const key = sessionKey(s.userId, s.connId);
			this.sessions.set(key, { ...s });
			this.pings.set(key, Math.max(this.pings.get(key) ?? lastPing, lastPing));
		}
		for (const s of change.deleteSessions) {
			const key = sessionKey(s.userId, s.connId);
			this.sessions.delete(key);
			this.pings.delete(key);
		}
	}

	public async touch(userId: string, connId: string, now: number): Promise<boolean> {
		const key = sessionKey(userId, connId);
		const at = this.pings.get(key);
		if (at == null) return false;
		if (now > at) this.pings.set(key, now);
		return true;
	}

	public async tryWave(userId: string, now: number, intervalMs: number): Promise<boolean> {
		const last = this.waves.get(userId);
		if (last != null && now - last < intervalMs) return false;
		this.waves.set(userId, now);
		return true;
	}
}

// 自分が取った鍵のときだけ外す
const releaseLockScript = 'if redis.call(\'GET\', KEYS[1]) == ARGV[1] then return redis.call(\'DEL\', KEYS[1]) else return 0 end';

// 前に振ってから ARGV[2] ミリ秒経っていれば、今の時刻を記録して 1
const tryWaveScript = `
local last = redis.call('GET', KEYS[1])
if last and tonumber(ARGV[1]) - tonumber(last) < tonumber(ARGV[2]) then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
return 1
`;

const LOCK_TTL_MS = 10_000;
// 取れない間は、間を 10 ms から倍にしながら 200 ms まで延ばして叩く（混んだときに Redis を叩き続けない）
const LOCK_RETRY_MIN_MS = 10;
const LOCK_RETRY_MAX_MS = 200;
// 待った合計がこれを超えたらあきらめる（今までの 10 ms × 1000 回と同じ長さ）
const LOCK_WAIT_LIMIT_MS = 10_000;

/**
 * Redis の鍵（prefix は既定で hataUiV）:
 * - `<prefix>:lock`            入退室の排他（SET NX PX、自分の値のときだけ外す）
 * - `<prefix>:order`           順番の番号（INCR）
 * - `<prefix>:rooms`           hash。集まりの id → StoredUiVRoom の JSON
 * - `<prefix>:session:<userId>` hash。connId → 画面の JSON（lastPing は持たない）
 * - `<prefix>:pings`           sorted set。`<userId>:<connId>` → 最後の ping の時刻（ミリ秒）
 * - `<prefix>:wave:<userId>`   最後に手を振った時刻（PX で間隔のあと消える）
 * 期限は付けない。止まった処理が残した画面も、どこかの処理の掃除（ping の期限切れ）で消える。
 */
export class RedisPresenceStore implements PresenceStore {
	constructor(
		private redis: Redis.Redis,
		private prefix = 'hataUiV',
	) {}

	private key(name: string): string {
		return `${this.prefix}:${name}`;
	}

	public async withLock<T>(fn: () => Promise<T>): Promise<T> {
		const lock = this.key('lock');
		const token = randomUUID();
		let waited = 0;
		for (let delay = LOCK_RETRY_MIN_MS; ; delay = Math.min(delay * 2, LOCK_RETRY_MAX_MS)) {
			if (await this.redis.set(lock, token, 'PX', LOCK_TTL_MS, 'NX') === 'OK') break;
			if (waited >= LOCK_WAIT_LIMIT_MS) throw new Error('Hataskey UI V presence lock unavailable');
			const wait = Math.min(delay, LOCK_WAIT_LIMIT_MS - waited);
			await new Promise(resolve => setTimeout(resolve, wait));
			waited += wait;
		}
		try {
			return await fn();
		} finally {
			await this.redis.eval(releaseLockScript, 1, lock, token);
		}
	}

	public async nextOrder(): Promise<number> {
		return this.redis.incr(this.key('order'));
	}

	public async listRooms(): Promise<StoredUiVRoom[]> {
		const all = await this.redis.hgetall(this.key('rooms'));
		return Object.values(all).map(v => JSON.parse(v) as StoredUiVRoom).sort(byOrder);
	}

	public async getRoom(roomId: string): Promise<StoredUiVRoom | null> {
		const raw = await this.redis.hget(this.key('rooms'), roomId);
		return raw == null ? null : JSON.parse(raw) as StoredUiVRoom;
	}

	public async listSessions(userId: string): Promise<UiVSession[]> {
		const all = await this.redis.hgetall(this.key(`session:${userId}`));
		const connIds = Object.keys(all);
		if (connIds.length === 0) return [];
		const scores = await this.redis.zmscore(this.key('pings'), ...connIds.map(c => sessionKey(userId, c)));
		return connIds
			.map((c, i) => ({ ...JSON.parse(all[c]) as Omit<UiVSession, 'lastPing'>, lastPing: Number(scores[i] ?? 0) }))
			.sort(byOrder);
	}

	public async listAllSessions(): Promise<UiVSession[]> {
		// 画面ごとに ping の記録があるので、その鍵を一覧に使う
		const pings = await this.redis.zrange(this.key('pings'), 0, -1, 'WITHSCORES');
		const keys: { userId: string; connId: string; lastPing: number }[] = [];
		for (let i = 0; i < pings.length; i += 2) keys.push({ ...parseSessionKey(pings[i]), lastPing: Number(pings[i + 1]) });
		if (keys.length === 0) return [];
		const pipeline = this.redis.pipeline();
		for (const k of keys) pipeline.hget(this.key(`session:${k.userId}`), k.connId);
		const raws = await pipeline.exec() ?? [];
		const out: UiVSession[] = [];
		keys.forEach((k, i) => {
			const raw = raws[i]?.[1];
			if (typeof raw === 'string') out.push({ ...JSON.parse(raw) as Omit<UiVSession, 'lastPing'>, lastPing: k.lastPing });
		});
		return out.sort(byOrder);
	}

	public async staleSessions(before: number): Promise<{ userId: string; connId: string }[]> {
		const keys = await this.redis.zrangebyscore(this.key('pings'), '-inf', before);
		return keys.map(parseSessionKey);
	}

	public async commit(change: PresenceChange): Promise<void> {
		const multi = this.redis.multi();
		for (const room of change.setRooms) multi.hset(this.key('rooms'), room.id, JSON.stringify(room));
		if (change.deleteRooms.length > 0) multi.hdel(this.key('rooms'), ...change.deleteRooms);
		for (const { lastPing, ...s } of change.setSessions) {
			multi.hset(this.key(`session:${s.userId}`), s.connId, JSON.stringify(s));
			// GT: 先に届いた新しい ping を古い時刻で戻さない（新しい画面は足す）
			multi.zadd(this.key('pings'), 'GT', lastPing, sessionKey(s.userId, s.connId));
		}
		for (const s of change.deleteSessions) {
			multi.hdel(this.key(`session:${s.userId}`), s.connId);
			multi.zrem(this.key('pings'), sessionKey(s.userId, s.connId));
		}
		await multi.exec();
	}

	public async touch(userId: string, connId: string, now: number): Promise<boolean> {
		const member = sessionKey(userId, connId);
		// XX: ある画面だけを進める。GT: 時刻を戻さない。CH: 進めた数を返させる
		const changed = await this.redis.zadd(this.key('pings'), 'XX', 'GT', 'CH', now, member);
		if (Number(changed) > 0) return true;
		// 進まなかった（ない画面か、同じか新しい時刻がもうある）。どちらかを見分ける
		return (await this.redis.zscore(this.key('pings'), member)) != null;
	}

	public async tryWave(userId: string, now: number, intervalMs: number): Promise<boolean> {
		return Number(await this.redis.eval(tryWaveScript, 1, this.key(`wave:${userId}`), now, intervalMs)) === 1;
	}
}
