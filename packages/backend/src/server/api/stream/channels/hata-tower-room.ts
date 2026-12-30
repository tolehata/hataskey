/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { bindThis } from '@/decorators.js';
import type Logger from '@/logger.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import { HataTowerRoomError, HataTowerRoomService } from '@/core/HataTowerRoomService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { isJsonObject } from '@/misc/json-value.js';
import type { JsonObject, JsonValue } from '@/misc/json-value.js';
import Channel, { type MiChannelService } from '../channel.js';

type RoomEvent = GlobalEvents['hataTowerRoom']['payload'];

// 落とせる位置の端（画面の操作の範囲と同じ）
const AIM_X_MAX = 160;
const PER_SEC = 10;
const PRESENT_INTERVAL = 20000;

function readAim(body: JsonValue): { x: number; angle: number } | null {
	if (!isJsonObject(body)) return null;
	const { x, angle } = body;
	if (typeof x !== 'number' || typeof angle !== 'number' || !(Math.abs(x) <= AIM_X_MAX) || !Number.isFinite(angle)) return null;
	return { x, angle: angle % (Math.PI * 2) };
}

/** 旗鯖fork: つみつみハタキュの部屋。参加者だけがつながる。閉じただけでは部屋から抜けない（つなぎ直して続けられる） */
class HataTowerRoomChannel extends Channel {
	public readonly chName = 'hataTowerRoom';
	public static shouldShare = false;
	public static requireCredential = true as const;
	// kind は付けない（本体のログインだけに限る）
	public static kind = null;
	private code: string | null = null;
	private closed = false;
	// 部屋を読んでいる間に届いた変化は、読み終わったあとに 1 回だけ読み直す
	private refreshing = false;
	private refreshAgain = false;
	private sentPoolId: string | null = null;
	private aimTimes: number[] = [];
	private operationTimes: number[] = [];
	private operating = false;
	private joined = false;
	private timer: NodeJS.Timeout | null = null;

	constructor(
		private roomService: HataTowerRoomService,
		private logger: Logger,

		id: string,
		connection: Channel['connection'],
	) {
		super(id, connection);
	}

	@bindThis
	public async init(params: JsonObject): Promise<boolean> {
		if (this.user == null || typeof params.code !== 'string' || !/^[0-9]{6}$/.test(params.code)) return false;
		this.code = params.code;
		// 読んでいる間の変化を取りこぼさないよう、先に受け始める
		this.subscriber.on(`hataTowerRoomStream:${this.code}`, this.onEvent);
		await this.refresh();
		if (this.closed) return false;
		this.joined = true;
		await this.roomService.present(this.user, this.code).catch(this.onError);
		if (!this.closed) this.timer = setInterval(() => { this.keepPresent().catch(this.onError); }, PRESENT_INTERVAL);
		return !this.closed;
	}

	private async keepPresent(): Promise<void> {
		await this.roomService.present(this.user!, this.code!);
		await this.roomService.removeAbsent(this.code!);
	}

	@bindThis
	private onEvent(event: RoomEvent): void {
		if (event.type === 'room') {
			this.refresh().catch(this.onError);
		} else if (event.type === 'closed') {
			this.leaveChannel();
		} else {
			this.send(event.type, event.body as JsonValue);
		}
	}

	private async refresh(): Promise<void> {
		if (this.refreshing) {
			this.refreshAgain = true;
			return;
		}
		this.refreshing = true;
		try {
			do {
				this.refreshAgain = false;
				const room = await this.roomService.show(this.user!, this.code!);
				if (this.closed) return;
				// 素材は重いので、選び直されたときだけ、使う前に送る
				if (room.poolId != null && room.poolId !== this.sentPoolId) {
					const pool = await this.roomService.pool(this.user!, this.code!);
					if (this.closed) return;
					this.send('pool', pool as unknown as JsonValue);
					this.sentPoolId = room.poolId;
				}
				this.send('room', room as unknown as JsonValue);
			} while (this.refreshAgain);
		} catch (err) {
			this.onError(err);
		} finally {
			this.refreshing = false;
		}
	}

	@bindThis
	public onMessage(type: string, body: JsonValue): void {
		if (this.closed || this.user == null || this.code == null) return;
		if (type === 'aim') {
			const aim = readAim(body);
			if (aim != null && this.takeSlot(this.aimTimes)) this.roomService.aim(this.user, this.code, aim.x, aim.angle).catch(this.onError);
			return;
		}
		// 部屋の鍵を待つ操作を、1 つの接続からいくつも並べさせない
		if (this.operating || !this.takeSlot(this.operationTimes)) return;
		const operation = this.handle(type, body);
		if (operation == null) return;
		this.operating = true;
		operation.catch(this.onError).finally(() => { this.operating = false; });
	}

	private handle(type: string, body: JsonValue): Promise<void> | undefined {
		const [me, code] = [this.user!, this.code!];
		switch (type) {
			case 'ready':
				if (typeof body !== 'boolean') return;
				return this.roomService.ready(me, code, body);
			case 'start': return this.roomService.start(me, code);
			case 'again': return this.roomService.again(me, code);
			case 'claimTimeIsUp': return this.roomService.claimTimeIsUp(me, code);
			case 'drop': {
				const aim = readAim(body);
				if (aim == null) return;
				return this.roomService.drop(me, code, aim.x, aim.angle);
			}
			default: return;
		}
	}

	/** 1 秒あたりの回数の枠を取る。times は古い順 */
	private takeSlot(times: number[]): boolean {
		const now = Date.now();
		while (times.length > 0 && now - times[0] >= 1000) times.shift();
		if (times.length >= PER_SEC) return false;
		times.push(now);
		return true;
	}

	/** 部屋が無い・参加者でなくなった。つながったあとなら、画面にも知らせる */
	private leaveChannel(): void {
		if (this.closed) return;
		if (this.joined) this.send('closed', null);
		this.dispose();
	}

	@bindThis
	private onError(err: unknown): void {
		if (err instanceof HataTowerRoomError) return this.leaveChannel();
		this.logger.error(`hata tower room ${this.code}: ${String(err)}`);
	}

	@bindThis
	public dispose(): void {
		this.closed = true;
		if (this.timer != null) clearInterval(this.timer);
		this.timer = null;
		if (this.code != null) this.subscriber.off(`hataTowerRoomStream:${this.code}`, this.onEvent);
	}
}

@Injectable()
export class HataTowerRoomChannelService implements MiChannelService<true> {
	public readonly shouldShare = HataTowerRoomChannel.shouldShare;
	public readonly requireCredential = HataTowerRoomChannel.requireCredential;
	public readonly kind = HataTowerRoomChannel.kind;
	private logger: Logger;

	constructor(
		private roomService: HataTowerRoomService,
		loggerService: LoggerService,
	) {
		this.logger = loggerService.getLogger('hata-tower-room');
	}

	@bindThis
	public create(id: string, connection: Channel['connection']): HataTowerRoomChannel {
		return new HataTowerRoomChannel(this.roomService, this.logger, id, connection);
	}
}
