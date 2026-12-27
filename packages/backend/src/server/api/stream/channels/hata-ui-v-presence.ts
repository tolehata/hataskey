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
type JoinReq = { floor: 1 | 2 | 3; hidden: boolean };

// 1 つの接続で居場所を持てるチャンネルは 1 本だけ（最初に join した 1 本）。同じ接続の 2 本目の join・ping・wave は捨てる。
// 1 本目を閉じたら、ほかの 1 本が join で持てる
const owners = new WeakMap<object, HataUiVPresenceChannel>();

class HataUiVPresenceChannel extends Channel {
	public readonly chName = 'hataUiVPresence';
	public static shouldShare = false;
	public static requireCredential = true as const;
	// kind は付けない（本体のログインだけに限る）。ほかの人に見える「いる」と手を振る操作があり、使うのは UI V の画面だけなので、
	// アプリや Play のトークンは Connection が断る
	public static kind = null;

	// join・wave・ping・dispose の leave は、この順で 1 つずつ行う（leave が join を追い越さない）
	private queue = promiseLimit<void>(1);
	private connId: string;
	private disposed = false;
	private roomId: string | null = null;
	// この画面の最後の join が 2F だったか（方針の読み直しと floorRevoked の要るか）
	private onUpper = false;
	// join の返事（room）を送るまでに届いた集まりの知らせ。room のあとに順に送る
	private pending: RoomEvent[] | null = null;
	// この画面の最後の join の求め（別の集まりへ移されたとき・外れたと分かったときの入り直しに使う）
	private lastReq: JoinReq | null = null;
	// 途中で投げた join のやり直しの形（次の ping で、最後の求めでやり直す）。null なら投げていない。
	// 投げた形のままやり直す：入り直し（resume）を join にすると、裏の古い画面が居場所を奪い、新しい画面の姿を見せない設定が開く側に倒れる。
	// 画面からの join が投げていれば、あいだの入り直しが通っても join のまま（画面が求めた居場所の決め直しを落とさない）
	private retryJoin: { resume: boolean } | null = null;
	// 走っている join（求めと、終わりの知らせ）。あれば次の求めは待つ。resume は入り直し（居場所を決める画面を奪わない）
	private joinInFlight: { req: JoinReq; resume: boolean; done: Promise<void> } | null = null;
	// 次の 1 本の join。待っている間に届いた求めで上書きする
	private joinPending: { req: JoinReq; resume: boolean; done: Promise<void>; resolve: () => void } | null = null;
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
				const floor = body.floor === 1 || body.floor === 2 || body.floor === 3 ? body.floor : null;
				if (floor == null || typeof body.hidden !== 'boolean') return;
				const req = { floor, hidden: body.hidden } as const;
				if (!this.claim()) return;
				return this.requestJoin(req);
			}
			case 'wave':
				if (!this.owns()) return;
				return this.runOnce('wave', async () => {
					if (this.disposed || !this.user) return;
					await this.presenceService.wave(this.user.id, this.connId);
				});
			case 'ping':
				if (!this.owns()) return;
				return this.runOnce('ping', async () => {
					if (this.disposed || !this.user) return;
					const alive = await this.presenceService.ping(this.user.id, this.connId);
					// 画面が外れていた（掃除・上限）か、join が投げていたら、最後の求めで入り直す（間隔の決まりは join と同じ）。
					// 投げていたなら投げた形のまま、外れていただけなら resume（ほかの画面から居場所を奪わない）
					if (this.lastReq && (this.retryJoin || !alive)) void this.requestJoin(this.lastReq, { resume: this.retryJoin?.resume ?? true });
					// 役割の期限切れや条件つきの役割の変化は知らせが出ないので、2F にいる間は ping のたびに読み直す
					await this.revokeIfLost();
				});
			default:
				return;
		}
	}

	// この接続の居場所を持つ 1 本になる。ほかの開いている 1 本が持っていれば false
	private claim(): boolean {
		const owner = owners.get(this.connection);
		if (owner === this) return true;
		if (owner && !owner.disposed) return false;
		owners.set(this.connection, this);
		return true;
	}

	private owns(): boolean {
		return owners.get(this.connection) === this;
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
	 * join の求め。待っている・走っている join と同じ求めは束ね、走っている join があれば次の 1 本だけ待たせて（最後の求めで上書き）、
	 * 始める間隔は UI_V_JOIN_MIN_INTERVAL_MS 以上あける。返す約束は、その求め（に束ねられた最後の求め）の join が終わったとき。
	 * auto は ping からの入り直し。待っている・走っている join があれば、それに任せる（画面からの求めを上書きしない）
	 */
	private requestJoin(req: JoinReq, auto?: { resume: boolean }): Promise<void> {
		if (this.disposed) return Promise.resolve();
		if (auto) {
			const busy = this.joinPending?.done ?? this.joinInFlight?.done;
			if (busy) return busy;
		}
		const resume = auto?.resume ?? false;
		// 比べるのは待っている 1 本・走っている 1 本とだけ（席に着いたあとの求めは比べない：席は別の画面・掃除・2F の断り・floorRevoked で外れることがあり、
		// 取り戻しの join（同じ floor・hidden）を捨てると戻れなくなる。回数の上限は始める間隔が受け持つ）
		if (this.joinPending) {
			// 待っている 1 本を最後の求めで上書きする（入り直しの 1 本に、画面からの join が来たら join にする）
			this.joinPending.req = req;
			this.joinPending.resume = resume;
			return this.joinPending.done;
		}
		// 走っている 1 本と同じ求めなら束ねる。走っているのが入り直しなら、画面からの join は束ねない（居場所を取り直す）
		const flying = this.joinInFlight;
		if (flying && flying.req.floor === req.floor && flying.req.hidden === req.hidden && (resume || !flying.resume)) {
			return flying.done;
		}
		let resolve!: () => void;
		const done = new Promise<void>(r => { resolve = r; });
		this.joinPending = { req, resume, done, resolve };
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
		if (this.disposed) {
			pending.resolve();
			return;
		}
		this.lastJoinStartAt = Date.now();
		const { req, resume } = pending;
		this.joinInFlight = { req, resume, done: pending.done };
		void this.run('join', () => this.join(req, resume)).finally(() => {
			this.joinInFlight = null;
			pending.resolve();
			this.scheduleJoin();
		});
	}

	// resume は入り直し（居場所を決める画面を奪わない。外れた画面が上限で戻れなければ何も送らない）
	private async join(req: JoinReq, resume = false) {
		if (this.disposed || !this.user) return;
		this.lastReq = { floor: req.floor, hidden: req.hidden };
		let result;
		try {
			// 席を書いた直後（人の形を作る前）に集まりを購読し、room を送るまでの知らせはためておく
			const opts = {
				onCommitted: (roomId: string) => {
					if (this.disposed) return;
					this.pending = [];
					this.watchRoom(roomId);
				},
			};
			result = resume
				? await this.presenceService.resume(this.user, this.connId, req, opts)
				: await this.presenceService.join(this.user, this.connId, req, opts);
		} catch (error) {
			this.flushPending();
			// 凍結・削除された人には何も送らず、入り直しもしない
			if (error instanceof UiVJoinDeniedError) {
				this.lastReq = null;
				return;
			}
			this.retryJoin = { resume: resume && (this.retryJoin?.resume ?? true) };
			throw error;
		}
		// 通った join は、投げていた回をすべて済ませる。通った入り直しは、投げていた入り直しだけを済ませる
		if (!resume || this.retryJoin?.resume) this.retryJoin = null;
		// 上限で戻れなかった画面は、前の集まりを追わない（その集まりは、もうこの画面を見ている人に数えない）
		if (result == null) {
			this.unwatchRoom();
			this.flushPending();
			return;
		}
		// 待っている間に閉じられたら何も送らない（席は dispose の leave が外す）
		if (this.disposed) {
			this.pending = null;
			return;
		}

		this.onUpper = result.floor === 2;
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

	private unwatchRoom() {
		if (this.roomId == null) return;
		this.subscriber.off(`hataUiVRoom:${this.roomId}`, this.onRoomEvent);
		this.roomId = null;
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
		// ブロックで別の集まりへ移された。入り直すと新しい集まりのまま購読し直し、room を送る（見るだけの画面は見るだけのまま）
		if (data.type === 'reseated') {
			const req = this.lastReq;
			if (data.body.connId === this.connId && req) void this.run('rejoin', () => this.join(req, true));
			return;
		}
		if (data.type !== 'floorRevoked') return;
		// 2F にいない画面は何もしなくてよい
		if (!this.onUpper) return;
		this.onUpper = false;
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
		if (this.owns()) owners.delete(this.connection);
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
