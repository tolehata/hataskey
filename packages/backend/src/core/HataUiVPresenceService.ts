/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI V で「同じ火を囲む人」の居場所を持つサービス（設計 6.7.2〜6.7.4）。
// - 集まりは階ごと。定員は rooms.ts（1F 7 人・2F 9 人）。ブロックの関係がある人どうしは同じ集まりに入れない。
// - 同じ人の画面が複数あるとき、ほかの人に見える居場所は 1 つ。最後に join した画面が勝ち、それより前の画面は見るだけになる。
//   勝っている画面を閉じたら、残った画面のうち一番新しい画面の居場所に移る。全部を閉じたら退室。
// - 姿を見せない画面は、座るときと同じ決まりで集まりを選んで見るが、席は取らない。
// - ping が 60 秒届かない画面は、15 秒ごとの掃除で外す。凍結・削除された人は、内部の知らせですぐ外す。
// 集まりへの知らせは Redis の配信 hataUiVRoom:<roomId>、その人の画面すべてへの知らせは hataUiVUser:<userId> で送る。

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { RoleService } from '@/core/RoleService.js';
import { CacheService } from '@/core/CacheService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { IdService } from '@/core/IdService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { addMember, chooseRoom, removeMember } from '@/core/hata-ui-v/rooms.js';
import { HATA_UI_V_PRESENCE_STORE, sessionKey } from '@/core/hata-ui-v/presence-store.js';
import type { PresenceChange, PresenceStore, StoredUiVRoom, UiVSession } from '@/core/hata-ui-v/presence-store.js';
import type { UiVFloor } from '@/core/hata-ui-v/rooms.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import type { MiUser } from '@/models/User.js';
import type { Packed } from '@/misc/json-schema.js';
import type Logger from '@/logger.js';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';

export type { UiVSession } from '@/core/hata-ui-v/presence-store.js';

export type UiVRoomEvent =
	| { type: 'joined'; roomId: string; user: Packed<'UserLite'> }
	| { type: 'left'; roomId: string; userId: string }
	| { type: 'waved'; roomId: string; userId: string }
	| { type: 'floorRevoked'; userId: string }
	| { type: 'reseated'; userId: string; connId: string };

/** 凍結・削除された人は入れない。 */
export class UiVJoinDeniedError extends Error {
	constructor(userId: string) {
		super(`Hataskey UI V presence: user ${userId} cannot join`);
		this.name = 'UiVJoinDeniedError';
	}
}

const PING_TIMEOUT_MS = 60_000;
const SWEEP_INTERVAL_MS = 15_000;
const WAVE_INTERVAL_MS = 4_000;

type BlockedPair = (a: string, b: string) => boolean;

// ロックの中で組む知らせ。joined の人の形は、書いたあとで作る
type PendingEvent = Exclude<UiVRoomEvent, { type: 'joined' }> | { type: 'joined'; roomId: string; userId: string };

// その集まりに座れるか（もう座っている、または空きがあってブロックの関係がない）。決まりは chooseRoom と同じ
function canSit(room: StoredUiVRoom, userId: string, isBlockedPair: BlockedPair): boolean {
	return room.members.includes(userId) || chooseRoom([room], room.floor, userId, isBlockedPair).roomId != null;
}

/**
 * ロックの中で、1 人の画面すべてと全部の集まりを読み、直したものだけを書き戻すための下書き。
 * 集まりの中身は rooms.ts の純粋な関数で変える。
 */
class PresenceDraft {
	public readonly events: PendingEvent[] = [];
	private readonly touched = new Set<string>();
	private readonly setSessions = new Map<string, UiVSession>();
	private readonly deleteSessions = new Map<string, { userId: string; connId: string }>();

	constructor(
		public readonly userId: string,
		public readonly rooms: Map<string, StoredUiVRoom>,
		public sessions: UiVSession[],
	) {}

	/** 一番新しい画面（その人の居場所を決める画面）。 */
	public get active(): UiVSession | null {
		return this.sessions.reduce<UiVSession | null>((a, s) => (a == null || s.order > a.order ? s : a), null);
	}

	/** その人が座っている集まり。 */
	public get seat(): StoredUiVRoom | null {
		for (const room of this.rooms.values()) {
			if (room.members.includes(this.userId)) return room;
		}
		return null;
	}

	public session(connId: string): UiVSession | null {
		return this.sessions.find(s => s.connId === connId) ?? null;
	}

	public createRoom(id: string, floor: UiVFloor, order: number): StoredUiVRoom {
		const room: StoredUiVRoom = { id, floor, members: [], viewers: [], order };
		this.rooms.set(id, room);
		this.touched.add(id);
		return room;
	}

	public putSession(session: UiVSession): void {
		const key = sessionKey(session.userId, session.connId);
		const prev = this.session(session.connId);
		if (prev && prev.roomId !== session.roomId) this.updateViewers(prev.roomId, v => v.filter(x => x !== key));
		this.updateViewers(session.roomId, v => (v.includes(key) ? v : [...v, key]));
		this.sessions = [...this.sessions.filter(s => s.connId !== session.connId), session];
		this.setSessions.set(key, session);
		this.deleteSessions.delete(key);
	}

	public dropSession(session: UiVSession): void {
		const key = sessionKey(session.userId, session.connId);
		this.updateViewers(session.roomId, v => v.filter(x => x !== key));
		this.sessions = this.sessions.filter(s => s.connId !== session.connId);
		this.setSessions.delete(key);
		this.deleteSessions.set(key, { userId: session.userId, connId: session.connId });
	}

	public sit(roomId: string): void {
		const room = this.rooms.get(roomId);
		if (room == null || room.members.includes(this.userId)) return;
		this.rooms.set(roomId, { ...room, members: addMember(room, this.userId).members });
		this.touched.add(roomId);
		this.events.push({ type: 'joined', roomId, userId: this.userId });
	}

	public stand(roomId: string): void {
		const room = this.rooms.get(roomId);
		if (room == null || !room.members.includes(this.userId)) return;
		this.rooms.set(roomId, { ...room, members: removeMember(room, this.userId).members });
		this.touched.add(roomId);
		this.events.push({ type: 'left', roomId, userId: this.userId });
	}

	private updateViewers(roomId: string, fn: (viewers: string[]) => string[]): void {
		const room = this.rooms.get(roomId);
		if (room == null) return;
		this.rooms.set(roomId, { ...room, viewers: fn(room.viewers) });
		this.touched.add(roomId);
	}

	/** 見ている画面がなくなった集まりは消す。 */
	public toChange(): PresenceChange {
		const change: PresenceChange = { setRooms: [], deleteRooms: [], setSessions: [...this.setSessions.values()], deleteSessions: [...this.deleteSessions.values()] };
		for (const id of this.touched) {
			const room = this.rooms.get(id);
			if (room == null) continue;
			if (room.viewers.length === 0) change.deleteRooms.push(id);
			else change.setRooms.push(room);
		}
		return change;
	}

	public get isEmpty(): boolean {
		return this.touched.size === 0 && this.setSessions.size === 0 && this.deleteSessions.size === 0 && this.events.length === 0;
	}
}

@Injectable()
export class HataUiVPresenceService implements OnApplicationBootstrap, OnApplicationShutdown {
	private logger: Logger;
	private sweepTimer: NodeJS.Timeout | null = null;

	constructor(
		@Inject(HATA_UI_V_PRESENCE_STORE)
		private store: PresenceStore,

		@Inject(DI.redisForSub)
		private redisForSub: Redis.Redis,

		private roleService: RoleService,
		private cacheService: CacheService,
		private userEntityService: UserEntityService,
		private idService: IdService,
		private globalEventService: GlobalEventService,
		private loggerService: LoggerService,
	) {
		this.logger = this.loggerService.getLogger('hata-ui-v-presence');
		this.redisForSub.on('message', this.onMessage);
	}

	/**
	 * その画面で集まりに入る（階を移るとき・姿を見せない設定を変えるときも同じ）。この画面が、その人の居場所を決める画面になる。
	 * 2F は方針（canUseHatabonfireUpperFloor）を確かめ、許されないときは 1F に入れて revoked: true を返す（呼び手が floorRevoked を送る）。
	 * members は集まりの来た順の人（自分が座っていれば自分も入る）。
	 * 凍結・削除された人は UiVJoinDeniedError。
	 */
	@bindThis
	public async join(user: MiUser, connId: string, req: { floor: UiVFloor; hidden: boolean }, opts?: { onCommitted?: (roomId: string) => void }): Promise<{ roomId: string; floor: UiVFloor; members: Packed<'UserLite'>[]; revoked: boolean }> {
		if (user.isSuspended || user.isDeleted) throw new UiVJoinDeniedError(user.id);

		const revoked = req.floor === 2 && !(await this.roleService.getUserPolicies(user.id)).canUseHatabonfireUpperFloor;
		const floor: UiVFloor = req.floor === 2 && !revoked ? 2 : 1;
		const hidden = req.hidden;
		const isBlockedPair = await this.blockedPairOf(user.id);
		// 席に着いた知らせに載せる形は、ロックの外で先に作っておく
		const self = hidden ? null : await this.userEntityService.pack(user, null, { schema: 'UserLite' });

		const joined = await this.store.withLock(async () => {
			const d = await this.load(user.id);
			const order = await this.store.nextOrder();
			const now = Date.now();
			const roomId = this.pickRoom(d, connId, floor, isBlockedPair) ?? d.createRoom(this.idService.gen(now), floor, order).id;
			d.putSession({ userId: user.id, connId, floor, hidden, roomId, lastPing: now, order });
			this.settle(d, isBlockedPair);
			await this.save(d, self);
			// 書いたときの集まりの人（来た順）。形はロックの外で作る
			return { roomId, memberIds: d.rooms.get(roomId)?.members ?? [] };
		});

		// ロックを放した直後（間に await を入れない）に知らせる。呼び手はここで集まりの購読を始め、
		// 人の形を作っている間（DB を読む）に届く入退室を取りこぼさない
		opts?.onCommitted?.(joined.roomId);

		return { roomId: joined.roomId, floor, members: await this.packMembers(joined.memberIds), revoked };
	}

	/** その画面がまだ開いていることを知らせる。外されたあとの画面は生き返らない（つながり直したら join し直す）。 */
	@bindThis
	public async ping(userId: string, connId: string): Promise<void> {
		await this.store.touch(userId, connId, Date.now());
	}

	/**
	 * 手を振る。居場所を決めている画面で、1F の席に座っているときだけ振れる。
	 * 2F・姿を見せない画面・見るだけの画面・前に振ってから 4 秒の内は、捨てて false。
	 */
	@bindThis
	public async wave(userId: string, connId: string): Promise<boolean> {
		const sessions = await this.store.listSessions(userId);
		const session = sessions.find(s => s.connId === connId);
		if (session == null || session.hidden || session.floor !== 1) return false;
		if (sessions.some(s => s.order > session.order)) return false;
		const room = await this.store.getRoom(session.roomId);
		if (room == null || !room.members.includes(userId)) return false;
		if (!await this.store.tryWave(userId, Date.now(), WAVE_INTERVAL_MS)) return false;
		await this.publish({ type: 'waved', roomId: room.id, userId });
		return true;
	}

	/** その画面を閉じる。居場所を決めていた画面なら、残った一番新しい画面の居場所に移る。全部閉じたら退室。 */
	@bindThis
	public async leave(userId: string, connId: string): Promise<void> {
		const isBlockedPair = await this.blockedPairOf(userId);
		await this.store.withLock(async () => {
			const d = await this.load(userId);
			const session = d.session(connId);
			if (session == null) return;
			d.dropSession(session);
			this.settle(d, isBlockedPair);
			await this.save(d);
		});
	}

	/** 60 秒 ping のない画面を外す。 */
	@bindThis
	public async sweep(now = Date.now()): Promise<void> {
		const before = now - PING_TIMEOUT_MS;
		const byUser = new Map<string, Set<string>>();
		for (const { userId, connId } of await this.store.staleSessions(before)) {
			const conns = byUser.get(userId) ?? new Set<string>();
			conns.add(connId);
			byUser.set(userId, conns);
		}
		for (const [userId, connIds] of byUser) {
			try {
				const isBlockedPair = await this.blockedPairOf(userId);
				await this.store.withLock(async () => {
					const d = await this.load(userId);
					// ロックを待つ間に ping が届いた画面は外さない
					const gone = d.sessions.filter(s => connIds.has(s.connId) && s.lastPing <= before);
					if (gone.length === 0) return;
					for (const s of gone) d.dropSession(s);
					this.settle(d, isBlockedPair);
					await this.save(d);
				});
			} catch (err) {
				this.logger.warn(`failed to sweep presence of ${userId}: ${String(err)}`);
			}
		}
	}

	/** 2F に入れなくなった人を 2F から外し、その人の画面すべてに floorRevoked を送る。2F にいなければ何もしない。 */
	@bindThis
	public async revokeUpper(userId: string): Promise<void> {
		const isBlockedPair = await this.blockedPairOf(userId);
		await this.store.withLock(async () => {
			const d = await this.load(userId);
			const upper = d.sessions.filter(s => s.floor === 2);
			if (upper.length === 0 && d.seat?.floor !== 2) return;
			// 2F の画面は外す。画面は floorRevoked を受けて 1F に join し直す。1F の画面があれば、その居場所に移る
			for (const s of upper) d.dropSession(s);
			this.settle(d, isBlockedPair);
			d.events.push({ type: 'floorRevoked', userId });
			await this.save(d);
		});
	}

	/**
	 * 座ったあとに blocker が blockee をブロックしたとき、二人が同じ集まりに座っていれば blocker を別の集まりへ移す。
	 * blockee には何も起きない（ブロックに気づかせない）。見るだけ・姿を見せない・別の集まり・別の階なら何もしない。
	 */
	@bindThis
	public async separateBlockedPair(blockerId: string, blockeeId: string): Promise<void> {
		// キャッシュがまだ新しいブロックを知らなくても、この二人は分ける
		const base = await this.blockedPairOf(blockerId);
		const isBlockedPair: BlockedPair = (a, b) => (a === blockerId && b === blockeeId) || (a === blockeeId && b === blockerId) || base(a, b);
		await this.store.withLock(async () => {
			const d = await this.load(blockerId);
			const seat = d.seat;
			const active = d.active;
			if (seat == null || active == null || active.hidden || !seat.members.includes(blockeeId)) return;
			const roomId = chooseRoom([...d.rooms.values()], seat.floor, blockerId, isBlockedPair).roomId
				?? d.createRoom(this.idService.gen(Date.now()), seat.floor, await this.store.nextOrder()).id;
			// 勝っている画面の roomId も移す（getPlace・あとの ping や leave・settle が元の集まりに戻さないように）
			// 古い画面（見るだけ）も新しい集まりへ。残すと、勝つ画面を閉じたとき settle が元の集まりへ戻しうる
			for (const s of d.sessions) if (s.roomId === seat.id) d.putSession({ ...s, roomId });
			d.stand(seat.id);
			d.sit(roomId);
			// 勝っている画面には、新しい集まりを見直させる（チャンネルが join し直す）
			d.events.push({ type: 'reseated', userId: blockerId, connId: active.connId });
			await this.save(d);
		});
	}

	/** 凍結・削除された人を、期限を待たずにすべての画面ごと外す。 */
	@bindThis
	public async removeUser(userId: string): Promise<void> {
		await this.store.withLock(async () => {
			const d = await this.load(userId);
			for (const s of [...d.sessions]) d.dropSession(s);
			this.settle(d, () => true);
			await this.save(d);
		});
	}

	/** オンラインの一覧用。席に座っている人の階と集まり（姿を見せない人・見るだけの人は出ない）。 */
	@bindThis
	public async listUiVPlaces(): Promise<Map<string, { floor: UiVFloor; roomId: string }>> {
		const places = new Map<string, { floor: UiVFloor; roomId: string }>();
		for (const room of await this.store.listRooms()) {
			for (const userId of room.members) places.set(userId, { floor: room.floor, roomId: room.id });
		}
		return places;
	}

	/**
	 * 姿を見せない設定の人（居場所を決めている一番新しい画面が hidden の人）の id。
	 * 古い画面が hidden でも、一番新しい画面が見える設定ならこの人は入らない（最後に join した画面が勝つ）。
	 * 席が満員で見るだけになっている人（姿を見せる設定のまま）は入らない。listUiVPlaces の中身は変えない。
	 */
	@bindThis
	public async listUiVHiddenUserIds(): Promise<Set<string>> {
		const latest = new Map<string, UiVSession>();
		for (const s of await this.store.listAllSessions()) {
			const cur = latest.get(s.userId);
			if (cur == null || s.order > cur.order) latest.set(s.userId, s);
		}
		return new Set([...latest.values()].filter(s => s.hidden).map(s => s.userId));
	}

	/**
	 * その人の居場所（居場所を決めている画面の階と、見ている集まり）。UI V を開いていなければ null。
	 * hidden は、ほかの人から見えていない（姿を見せない・席がなく見るだけ）とき true。
	 * listUiVPlaces に出ない人も、自分の階と集まりはここで分かる。
	 */
	@bindThis
	public async getPlace(userId: string): Promise<{ floor: UiVFloor; roomId: string; hidden: boolean } | null> {
		const sessions = await this.store.listSessions(userId);
		const active = sessions.reduce<UiVSession | null>((a, s) => (a == null || s.order > a.order ? s : a), null);
		if (active == null) return null;
		const room = await this.store.getRoom(active.roomId);
		return { floor: active.floor, roomId: active.roomId, hidden: !(room?.members.includes(userId) ?? false) };
	}

	// join する画面が見る集まりを選ぶ。null なら新しい集まりを作る
	private pickRoom(d: PresenceDraft, connId: string, floor: UiVFloor, isBlockedPair: BlockedPair): string | null {
		// 同じ階に座っているなら、その集まりのまま（2 つ目の画面・つながり直し・姿を見せない設定の切り替え）
		const seat = d.seat;
		if (seat && seat.floor === floor) return seat.id;
		// この画面が同じ階で見ていた集まり（見るだけになっていた画面が、また勝つとき）
		const prev = d.session(connId);
		const watched = prev && prev.floor === floor ? d.rooms.get(prev.roomId) : undefined;
		if (watched && canSit(watched, d.userId, isBlockedPair)) return watched.id;
		// 空きがあり、ブロックの関係がない最初の集まり。姿を見せない人も、座るときと同じ集まりを見る
		return chooseRoom([...d.rooms.values()], floor, d.userId, isBlockedPair).roomId;
	}

	// 居場所を決める画面（一番新しい画面）に合わせて、その人の席を直す。
	// 座れないとき（その間に満員になった・ブロックの関係の人が来た）は、また join するまで見るだけ
	private settle(d: PresenceDraft, isBlockedPair: BlockedPair): void {
		const active = d.active;
		const want = active && !active.hidden ? d.rooms.get(active.roomId) ?? null : null;
		const seat = d.seat;
		if (seat && seat.id !== want?.id) d.stand(seat.id);
		if (want && seat?.id !== want.id && canSit(want, d.userId, isBlockedPair)) d.sit(want.id);
	}

	private async load(userId: string): Promise<PresenceDraft> {
		const [rooms, sessions] = await Promise.all([this.store.listRooms(), this.store.listSessions(userId)]);
		return new PresenceDraft(userId, new Map(rooms.map(r => [r.id, r])), sessions);
	}

	// 書いてから、ロックの中のまま知らせる（ほかの処理の知らせと順番が入れ替わらないように）
	private async save(d: PresenceDraft, self: Packed<'UserLite'> | null = null): Promise<void> {
		if (d.isEmpty) return;
		await this.store.commit(d.toChange());
		for (const e of d.events) {
			if (e.type !== 'joined') {
				await this.publish(e);
				continue;
			}
			// 席に着いた人の形。join では先に作ってある。勝っていた画面を閉じて席が移るときだけ、ここで作る
			const user = self?.id === e.userId ? self : await this.userEntityService.pack(e.userId, null, { schema: 'UserLite' }).catch(err => {
				this.logger.warn(`failed to pack ${e.userId} for joined: ${String(err)}`);
				return null;
			});
			if (user != null) await this.publish({ type: 'joined', roomId: e.roomId, user });
		}
	}

	private async publish(event: UiVRoomEvent): Promise<void> {
		switch (event.type) {
			case 'joined':
				await this.globalEventService.publishHataUiVRoomStream(event.roomId, 'joined', { roomId: event.roomId, user: event.user });
				break;
			case 'left':
				await this.globalEventService.publishHataUiVRoomStream(event.roomId, 'left', { roomId: event.roomId, userId: event.userId });
				break;
			case 'waved':
				await this.globalEventService.publishHataUiVRoomStream(event.roomId, 'waved', { roomId: event.roomId, userId: event.userId });
				break;
			case 'floorRevoked':
				await this.globalEventService.publishHataUiVUserStream(event.userId, 'floorRevoked', { userId: event.userId });
				break;
			case 'reseated':
				await this.globalEventService.publishHataUiVUserStream(event.userId, 'reseated', { userId: event.userId, connId: event.connId });
				break;
		}
	}

	private async packMembers(memberIds: string[]): Promise<Packed<'UserLite'>[]> {
		if (memberIds.length === 0) return [];
		const packed = await this.userEntityService.packMany(memberIds, null, { schema: 'UserLite' });
		const byId = new Map(packed.map(u => [u.id, u]));
		return memberIds.map(id => byId.get(id)).filter((u): u is Packed<'UserLite'> => u != null);
	}

	// ブロックの関係（どちら向きでも）を見る判定。chooseRoom には対称な判定を渡す
	private async blockedPairOf(userId: string): Promise<BlockedPair> {
		const [blocking, blocked] = await Promise.all([
			this.cacheService.userBlockingCache.fetch(userId), // userId がブロックしている人
			this.cacheService.userBlockedCache.fetch(userId), // userId をブロックしている人
		]);
		const blocks = (x: string, y: string) => (x === userId && blocking.has(y)) || (y === userId && blocked.has(x));
		return (a, b) => blocks(a, b) || blocks(b, a);
	}

	@bindThis
	private onMessage(_: string, data: string): void {
		const obj = JSON.parse(data);
		if (obj.channel !== 'internal') return;
		const { type, body } = obj.message as GlobalEvents['internal']['payload'];
		if ((type === 'userChangeSuspendedState' && body.isSuspended) || (type === 'userChangeDeletedState' && body.isDeleted)) {
			this.removeUser(body.id).catch(err => {
				this.logger.warn(`failed to remove ${body.id} from Hataskey UI V: ${String(err)}`);
			});
		} else if (type === 'blockingCreated') {
			this.separateBlockedPair(body.blockerId, body.blockeeId).catch(err => {
				this.logger.warn(`failed to separate ${body.blockerId} from ${body.blockeeId} in Hataskey UI V: ${String(err)}`);
			});
		}
	}

	@bindThis
	public onApplicationBootstrap(): void {
		if (this.sweepTimer != null) return;
		this.sweepTimer = setInterval(() => {
			this.sweep().catch(err => {
				this.logger.warn(`failed to sweep Hataskey UI V presence: ${String(err)}`);
			});
		}, SWEEP_INTERVAL_MS);
		this.sweepTimer.unref();
	}

	@bindThis
	public dispose(): void {
		if (this.sweepTimer != null) clearInterval(this.sweepTimer);
		this.sweepTimer = null;
		this.redisForSub.off('message', this.onMessage);
	}

	@bindThis
	public onApplicationShutdown(signal?: string | undefined): void {
		this.dispose();
	}
}
