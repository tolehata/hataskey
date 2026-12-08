/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import promiseLimit from 'promise-limit';
import { bindThis } from '@/decorators.js';
import { HataUiVPresenceService, UiVJoinDeniedError } from '@/core/HataUiVPresenceService.js';
import { RoleService } from '@/core/RoleService.js';
import { IdService } from '@/core/IdService.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import type { JsonObject, JsonValue } from '@/misc/json-value.js';
import { isJsonObject } from '@/misc/json-value.js';
import Channel, { type MiChannelService } from '../channel.js';

/**
 * 1 つのつながりの join を始める間隔の下限（ミリ秒）。
 * UI V の画面が正しく使う join は、姿を見せる・隠すの切り替え・階の移り・開いたとき 1 度で、1 秒に何度もは起きない。
 * これより速い求めは、間が空いたときに最後の 1 本だけ行う（途中の求めは捨てる）。サービスの join は全体の鍵を取るので、
 * 交互に送り続けられると、ほかの人の join・leave・掃除が鍵待ちで投げ、同じ火の人の画面で椅子が点いたり消えたりし続ける。
 */
export const UI_V_JOIN_MIN_INTERVAL_MS = 1000;

type RoomEvent = GlobalEvents['hataUiVRoom']['payload'];
type UserEvent = GlobalEvents['hataUiVUser']['payload'];
type InternalEvent = GlobalEvents['internal']['payload'];

// 旗鯖fork: Hataskey UI V で同じ火を囲む人の居場所のチャンネル（設計 6.7）。
// 画面ごとに 1 本。接続の識別子（connId）はサーバーで作り、クライアントからは受け取らない。
type JoinReq = { floor: 1 | 2; hidden: boolean };

class HataUiVPresenceChannel extends Channel {
	public readonly chName = 'hataUiVPresence';
	public static shouldShare = false;
	public static requireCredential = true as const;
	public static kind = 'read:account';

	// join・wave・ping・dispose の leave は、この順で 1 つずつ行う（leave が join を追い越さない）
	private queue = promiseLimit<void>(1);
	private connId: string;
	private disposed = false;
	private roomId: string | null = null;
	// この画面の最後の join が 2F だったか（方針の読み直しと floorRevoked の要るか）
	private onUpper = false;
	// join の返事（room）を送るまでに届いた集まりの知らせ。room のあとに順に送る
	private pending: RoomEvent[] | null = null;
	// この画面の最後の join の求め（別の集まりへ移されたときの join し直しに使う）
	private lastReq: JoinReq | null = null;
	// 席に着いた最後の求め（同じ求めを受けても何もしないための覚え。2F を断られたとき・floorRevoked のあとは空にする）
	private settledReq: JoinReq | null = null;
	// 走っている join（求めと、終わりの知らせ）。あれば次の求めは待つ
	private joinInFlight: { req: JoinReq; done: Promise<void> } | null = null;
	// 次の 1 本の join。待っている間に届いた求めで上書きする
	private joinPending: { req: JoinReq; done: Promise<void>; resolve: () => void } | null = null;
	// 最後に join を始めた時刻（間隔の下限の数え始め）
	private lastJoinStartAt = Number.NEGATIVE_INFINITY;
	private joinTimer: ReturnType<typeof setTimeout> | null = null;
	// 列で順番待ちをしている wave・ping（名前ごとに 1 本まで。まだ始まっていないものがあれば、新しい求めはそれに束ねる）
	private waiting = new Map<string, Promise<void>>();

	constructor(
		private presenceService: HataUiVPresenceService,
		private roleService: RoleService,
		connId: string,

		id: string,
		connection: Channel['connection'],
	) {
		super(id, connection);
		this.connId = connId;
	}

	@bindThis
	public init(_params: JsonObject): boolean {
		if (!this.user) return false;
		this.subscriber.on(`hataUiVUser:${this.user.id}`, this.onUserEvent);
		this.subscriber.on('internal', this.onInternalEvent);
		return true;
	}

	@bindThis
	public onMessage(type: string, body: JsonValue): Promise<void> | undefined {
		switch (type) {
			case 'join': {
				if (!isJsonObject(body)) return;
				const floor = body.floor === 1 ? 1 : body.floor === 2 ? 2 : null;
				if (floor == null || typeof body.hidden !== 'boolean') return;
				const req = { floor, hidden: body.hidden } as const;
				return this.requestJoin(req);
			}
			case 'wave':
				return this.runOnce('wave', async () => {
					if (this.disposed || !this.user) return;
					await this.presenceService.wave(this.user.id, this.connId);
				});
			case 'ping':
				return this.runOnce('ping', async () => {
					if (this.disposed || !this.user) return;
					await this.presenceService.ping(this.user.id, this.connId);
					// 役割の期限切れや条件つきの役割の変化は知らせが出ないので、2F にいる間は ping のたびに読み直す
					await this.revokeIfLost();
				});
			default:
				return;
		}
	}

	private run(name: string, fn: () => Promise<void>): Promise<void> {
		return this.queue(fn).catch(error => {
			console.error(`Hata UI V presence ${name} failed`, error);
		});
	}

	// まだ始まっていない同じ名前の仕事があれば、それに束ねる（列が伸びない。走っている 1 本＋待っている 1 本まで）
	private runOnce(name: string, fn: () => Promise<void>): Promise<void> {
		const waiting = this.waiting.get(name);
		if (waiting) return waiting;
		// 列が空いていると fn は run の中ですぐ始まるので、始まったかを覚えておき、始まったあとに登録しない
		const state = { started: false };
		const task = this.run(name, async () => {
			state.started = true;
			this.waiting.delete(name);
			await fn();
		});
		if (!state.started) this.waiting.set(name, task);
		return task;
	}

	/**
	 * join の求め。同じ席の求めは何もせず、走っている join があれば次の 1 本だけ待たせて（最後の求めで上書き）、
	 * 始める間隔は UI_V_JOIN_MIN_INTERVAL_MS 以上あける。返す約束は、その求め（に束ねられた最後の求め）の join が終わったとき
	 */
	private requestJoin(req: JoinReq): Promise<void> {
		if (this.disposed) return Promise.resolve();
		const latest = this.joinPending?.req ?? this.joinInFlight?.req ?? this.settledReq;
		if (latest && latest.floor === req.floor && latest.hidden === req.hidden) {
			return this.joinPending?.done ?? this.joinInFlight?.done ?? Promise.resolve();
		}
		if (this.joinPending) {
			this.joinPending.req = req;
			return this.joinPending.done;
		}
		let resolve!: () => void;
		const done = new Promise<void>(r => { resolve = r; });
		this.joinPending = { req, done, resolve };
		this.scheduleJoin();
		return done;
	}

	private scheduleJoin() {
		if (this.joinInFlight || !this.joinPending || this.joinTimer != null) return;
		const wait = this.lastJoinStartAt + UI_V_JOIN_MIN_INTERVAL_MS - Date.now();
		if (wait <= 0) {
			this.startJoin();
			return;
		}
		this.joinTimer = setTimeout(() => {
			this.joinTimer = null;
			this.startJoin();
		}, wait);
	}

	private startJoin() {
		const pending = this.joinPending;
		this.joinPending = null;
		if (!pending) return;
		const same = this.settledReq && this.settledReq.floor === pending.req.floor && this.settledReq.hidden === pending.req.hidden;
		if (this.disposed || same) {
			pending.resolve();
			return;
		}
		this.lastJoinStartAt = Date.now();
		const req = pending.req;
		this.joinInFlight = { req, done: pending.done };
		void this.run('join', () => this.join(req)).finally(() => {
			this.joinInFlight = null;
			pending.resolve();
			this.scheduleJoin();
		});
	}

	private async join(req: JoinReq) {
		if (this.disposed || !this.user) return;
		this.lastReq = req;
		let result;
		try {
			// 席を書いた直後（人の形を作る前）に集まりを購読し、room を送るまでの知らせはためておく
			result = await this.presenceService.join(this.user, this.connId, req, {
				onCommitted: roomId => {
					if (this.disposed) return;
					this.pending = [];
					this.watchRoom(roomId);
				},
			});
		} catch (error) {
			this.flushPending();
			// 凍結・削除された人には何も送らない
			if (error instanceof UiVJoinDeniedError) return;
			throw error;
		}
		// 待っている間に閉じられたら何も送らない（席は dispose の leave が外す）
		if (this.disposed) {
			this.pending = null;
			return;
		}

		this.onUpper = result.floor === 2;
		// 2F を断られた（1F に入れた）ときは、同じ求めをもう一度受けても読み直す
		this.settledReq = result.floor === req.floor ? req : null;
		this.send('room', { roomId: result.roomId, floor: result.floor, members: result.members as unknown as JsonValue });
		this.flushPending();

		// 2F を求めたが方針がなく 1F に入れた。floorRevoked はサービスが送らないのでここから送る
		if (result.revoked) {
			this.send('floorRevoked', null);
			return;
		}
		// join の最中に役割が変わった場合に備え、2F なら方針を 1 回読み直す
		if (this.onUpper) await this.revokeIfLost();
	}

	private watchRoom(roomId: string) {
		if (this.roomId === roomId) return;
		if (this.roomId != null) this.subscriber.off(`hataUiVRoom:${this.roomId}`, this.onRoomEvent);
		this.roomId = roomId;
		this.subscriber.on(`hataUiVRoom:${roomId}`, this.onRoomEvent);
	}

	private flushPending() {
		const events = this.pending ?? [];
		this.pending = null;
		for (const e of events) this.onRoomEvent(e);
	}

	@bindThis
	private onRoomEvent(data: RoomEvent) {
		if (this.disposed || data.body.roomId !== this.roomId) return;
		if (this.pending) {
			this.pending.push(data);
			return;
		}
		switch (data.type) {
			case 'joined': this.send('joined', { user: data.body.user as unknown as JsonValue }); break;
			case 'left': this.send('left', { userId: data.body.userId }); break;
			case 'waved': this.send('waved', { userId: data.body.userId }); break;
		}
	}

	@bindThis
	private onUserEvent(data: UserEvent) {
		if (this.disposed) return;
		// ブロックで別の集まりへ移された。同じ階の席に座っているので、join し直すと新しい集まりのまま購読し直し、room を送る
		if (data.type === 'reseated') {
			const req = this.lastReq;
			if (data.body.connId === this.connId && req) void this.run('rejoin', () => this.join(req));
			return;
		}
		if (data.type !== 'floorRevoked') return;
		// 2F にいない画面は何もしなくてよい
		if (!this.onUpper) return;
		this.onUpper = false;
		this.settledReq = null;
		this.send('floorRevoked', null);
	}

	@bindThis
	private onInternalEvent(data: InternalEvent) {
		if (this.disposed || !this.user || !this.onUpper) return;
		switch (data.type) {
			case 'userRoleAssigned':
			case 'userRoleUnassigned':
				if (data.body.userId !== this.user.id) return;
				break;
			case 'policiesUpdated':
			case 'roleUpdated':
			case 'roleDeleted':
			case 'roleCreated':
				break;
			default:
				return;
		}
		void this.run('policy check', () => this.revokeIfLost());
	}

	// 2F の方針を読み直し、なければサービスに 2F の画面を外させる（floorRevoked はサービスが送る）
	private async revokeIfLost() {
		if (this.disposed || !this.user || !this.onUpper) return;
		const policies = await this.roleService.getUserPolicies(this.user.id);
		if (policies.canUseHatabonfireUpperFloor) return;
		await this.presenceService.revokeUpper(this.user.id);
	}

	@bindThis
	public dispose() {
		if (this.disposed) return;
		this.disposed = true;
		// 待っている join は行わない（待っている人には終わりを知らせる）
		if (this.joinTimer != null) clearTimeout(this.joinTimer);
		this.joinTimer = null;
		const pending = this.joinPending;
		this.joinPending = null;
		pending?.resolve();
		if (this.user) this.subscriber.off(`hataUiVUser:${this.user.id}`, this.onUserEvent);
		this.subscriber.off('internal', this.onInternalEvent);
		if (this.roomId != null) this.subscriber.off(`hataUiVRoom:${this.roomId}`, this.onRoomEvent);
		this.roomId = null;
		// 順番待ちの join のあとで席を外す
		const userId = this.user?.id;
		if (userId) void this.queue(() => this.presenceService.leave(userId, this.connId)).catch(error => {
			console.error('Hata UI V presence leave failed', error);
		});
	}
}

@Injectable()
export class HataUiVPresenceChannelService implements MiChannelService<true> {
	public readonly shouldShare = HataUiVPresenceChannel.shouldShare;
	public readonly requireCredential = HataUiVPresenceChannel.requireCredential;
	public readonly kind = HataUiVPresenceChannel.kind;

	constructor(
		private presenceService: HataUiVPresenceService,
		private roleService: RoleService,
		private idService: IdService,
	) {
	}

	@bindThis
	public create(id: string, connection: Channel['connection']): HataUiVPresenceChannel {
		return new HataUiVPresenceChannel(
			this.presenceService,
			this.roleService,
			this.idService.gen(),
			id,
			connection,
		);
	}
}
