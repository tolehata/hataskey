/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { HATA_TOWER } from 'misskey-bubble-game';
import type { HataTowerMode } from 'misskey-bubble-game';
import type { MiUser } from '@/models/User.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';

const TICKET_TTL_SEC = 60 * 60 * 3;
// 返事が届かなかったときの送り直しに、同じ結果を返す間
const RESEND_TTL_SEC = 60 * 10;
const RANKING_LIMIT = 50;
// 駒 1 匹の対角線（54cm）と、落ちて落ち着くまでの最短の時間。これを超える記録は遊んで出せない
const MAX_CM_PER_PIECE = 55;
const MIN_MS_PER_PIECE = 600;

const ticketKey = (ticket: string) => `hata:tower:ticket:${ticket}`;
// 順位の並び。同じ高さなら、先に出した人が上
const ranked = `SELECT b."userId", b.height, b.placed, ROW_NUMBER() OVER (ORDER BY b.height DESC, b."achievedAt" ASC, b."userId" ASC)::int AS rank
	FROM hata_tower_best b JOIN "user" u ON u.id = b."userId"
	WHERE b.mode = $1 AND NOT u."isSuspended" AND NOT u."isDeleted"`;

type Result = { height: number; placed: number; fallen: number };
type Registered = { best: number; isNewBest: boolean; rank: number | null };
type Ticket = { userId: string; mode: HataTowerMode; startedAt: number; done?: Result & { response: Registered } };
type Entry = { rank: number; userId: MiUser['id']; height: number; placed: number };

export class HataTowerRecordError extends Error {
	constructor(public readonly reason: 'invalidTicket' | 'implausible') {
		super(`Hata tower record rejected: ${reason}`);
	}
}

/**
 * 旗鯖fork: つみつみハタキュの、一人用の記録と順位。
 * 塔は端末が計算するので改造を完全には防げない。使い回しと、遊んで出せない値だけを断る。
 */
@Injectable()
export class HataTowerRecordService {
	constructor(
		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.db)
		private db: DataSource,
	) {
	}

	/** 1 回遊ぶための札。記録を送るときに使い切る */
	@bindThis
	public async issueTicket(userId: MiUser['id'], mode: HataTowerMode): Promise<string> {
		const ticket = secureRndstr(32);
		await this.redisClient.set(ticketKey(ticket), JSON.stringify({ userId, mode, startedAt: Date.now() }), 'EX', TICKET_TTL_SEC);
		return ticket;
	}

	@bindThis
	public async register(userId: MiUser['id'], result: Result & { ticket: string }): Promise<Registered> {
		const key = ticketKey(result.ticket);
		const stored = await this.redisClient.get(key);
		const ticket = stored == null ? null : JSON.parse(stored) as Ticket;
		if (ticket == null || ticket.userId !== userId) throw new HataTowerRecordError('invalidTicket');

		const { height, placed, fallen } = result;
		if (ticket.done != null) {
			if (ticket.done.height === height && ticket.done.placed === placed && ticket.done.fallen === fallen) return ticket.done.response;
			throw new HataTowerRecordError('invalidTicket');
		}
		if (fallen < HATA_TOWER.SOLO_LIVES || fallen > placed || height > placed * MAX_CM_PER_PIECE || Date.now() - ticket.startedAt < placed * MIN_MS_PER_PIECE) {
			await this.redisClient.del(key);
			throw new HataTowerRecordError('implausible');
		}

		const updated = await this.db.query(`INSERT INTO hata_tower_best AS b ("userId", mode, height, placed, "achievedAt") VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT ("userId", mode) DO UPDATE SET height = excluded.height, placed = excluded.placed, "achievedAt" = excluded."achievedAt"
			WHERE excluded.height > b.height RETURNING height`, [userId, ticket.mode, height, placed, new Date()]);
		const mine = await this.mine(ticket.mode, userId);
		const response = { best: mine?.height ?? height, isNewBest: updated.length > 0, rank: mine?.rank ?? null };
		// 保存に失敗したときに送り直せるよう、札は書き終えてから使い切る
		const done: Ticket = { ...ticket, done: { height, placed, fallen, response } };
		await this.redisClient.set(key, JSON.stringify(done), 'EX', RESEND_TTL_SEC);
		return response;
	}

	@bindThis
	public async ranking(mode: HataTowerMode, meId: MiUser['id'] | null): Promise<{ entries: Entry[]; mine: Omit<Entry, 'userId'> | null }> {
		const [entries, mine] = await Promise.all([
			this.db.query(`${ranked} ORDER BY rank LIMIT ${RANKING_LIMIT}`, [mode]) as Promise<Entry[]>,
			meId == null ? null : this.mine(mode, meId),
		]);
		return { entries: entries.map(({ rank, userId, height, placed }) => ({ rank, userId, height, placed })), mine };
	}

	private async mine(mode: HataTowerMode, userId: MiUser['id']): Promise<Omit<Entry, 'userId'> | null> {
		const [row] = await this.db.query(`SELECT rank, height, placed FROM (${ranked}) r WHERE r."userId" = $2`, [mode, userId]) as Omit<Entry, 'userId'>[];
		return row ?? null;
	}
}
