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

type RoomEvent = GlobalEvents['hataUiVRoom']['payload'];
type UserEvent = GlobalEvents['hataUiVUser']['payload'];
type InternalEvent = GlobalEvents['internal']['payload'];

// 旗鯖fork: Hataskey UI V で同じ火を囲む人の居場所のチャンネル（設計 6.7）。
// 画面ごとに 1 本。接続の識別子（connId）はサーバーで作り、クライアントからは受け取らない。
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
	private lastReq: { floor: 1 | 2; hidden: boolean } | null = null;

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
				return this.run('join', () => this.join(req));
			}
			case 'wave':
				return this.run('wave', async () => {
					if (this.disposed || !this.user) return;
					await this.presenceService.wave(this.user.id, this.connId);
				});
			case 'ping':
				return this.run('ping', async () => {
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

	private async join(req: { floor: 1 | 2; hidden: boolean }) {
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
