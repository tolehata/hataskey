/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { In, MoreThan } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { USER_ONLINE_THRESHOLD } from '@/const.js';
import { CacheService } from '@/core/CacheService.js';
import { HataUiVPresenceService } from '@/core/HataUiVPresenceService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import type { UsersRepository } from '@/models/_.js';

// 場所の名前はモックの logic/online-roster.js と ui/people.js の PLACES に合わせる。
// upper（2F 書斎）と other-study（ほかの閲覧室）はモックにない。計画の判断で足した。
const PLACES = ['lounge', 'other-fire', 'upper', 'other-study', 'hataskey'] as const;
type Place = typeof PLACES[number];

/** 返す人数の上限。 */
const LIMIT = 50;

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'read:account',

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			users: {
				type: 'array',
				optional: false, nullable: false,
				items: {
					type: 'object',
					optional: false, nullable: false,
					properties: {
						user: { type: 'object', optional: false, nullable: false, ref: 'UserLite' },
						place: { type: 'string', optional: false, nullable: false, enum: PLACES },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

// Hataskey UI V の「オンライン」の一覧。最近使った人（Hataskey）と、UI V にいる人（いる所）を最近使った順に 50 人まで返す。
// 出さない人: 自分、ブロックの関係がある人（どちら向きでも）、hideOnlineStatus の人（UI V にいても。設計 6.7.5）、凍結・削除された人、
// 呼んだ人と同じ集まりにいる人（「この火を囲んでいる人」の節に出るため）。姿を見せない UI V の人（listUiVHiddenUserIds）は、Hataskey の人としても出さない。
// 場所は呼んだ人から見て決める（R15）。呼んだ人が姿を見せなくても、その人の階と集まりを使う。
// getPlace が null（呼んだ人が UI V にいない）のときは、1F で集まりなしとして扱う（1F の人は other-fire、2F の人は upper）。
// モックの online-roster.js は並べ方を名前順と決めているが、本物は最近使った順で上限があるため、全員を lastActiveDate の新しい順に並べる。
@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private hataUiVPresenceService: HataUiVPresenceService,
		private cacheService: CacheService,
		private userEntityService: UserEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const [places, hiddenIds, myPlace, blocking, blocked] = await Promise.all([
				this.hataUiVPresenceService.listUiVPlaces(),
				this.hataUiVPresenceService.listUiVHiddenUserIds(),
				this.hataUiVPresenceService.getPlace(me.id),
				this.cacheService.userBlockingCache.fetch(me.id),
				this.cacheService.userBlockedCache.fetch(me.id),
			]);
			const myFloor = myPlace?.floor ?? 1;
			const myRoomId = myPlace?.roomId ?? null;

			// 候補は、最近使った人か UI V にいる人。UI V にいる人は、最近使っていなくてもここにいる（presence の ping が証拠）
			const alive = { isSuspended: false, isDeleted: false, hideOnlineStatus: false } as const;
			const candidates = await this.usersRepository.find({
				where: [
					{ ...alive, lastActiveDate: MoreThan(new Date(Date.now() - USER_ONLINE_THRESHOLD)) },
					{ ...alive, id: In([...places.keys()]) },
				],
			});

			const rows: { user: typeof candidates[number]; place: Place }[] = [];
			for (const user of candidates) {
				// SQL の条件に頼らず、ここでも確かめる
				if (user.id === me.id || user.isSuspended || user.isDeleted || user.hideOnlineStatus) continue;
				if (blocking.has(user.id) || blocked.has(user.id)) continue;
				// 姿を見せない設定の UI V の画面を開いている人は、最近使っていても出さない（設計 6.7.5）
				if (hiddenIds.has(user.id)) continue;
				const where = places.get(user.id);
				if (where == null) {
					if (user.lastActiveDate == null || user.lastActiveDate.getTime() <= Date.now() - USER_ONLINE_THRESHOLD) continue;
					rows.push({ user, place: 'hataskey' });
				} else if (where.roomId === myRoomId) {
					continue;
				} else if (where.floor === 1) {
					rows.push({ user, place: myFloor === 2 ? 'lounge' : 'other-fire' });
				} else {
					rows.push({ user, place: myFloor === 2 ? 'other-study' : 'upper' });
				}
			}

			rows.sort((a, b) => (b.user.lastActiveDate?.getTime() ?? 0) - (a.user.lastActiveDate?.getTime() ?? 0));
			const top = rows.slice(0, LIMIT);
			const packed = await this.userEntityService.packMany(top.map(r => r.user), me, { schema: 'UserLite' });
			return { users: top.map((r, i) => ({ user: packed[i], place: r.place })) };
		});
	}
}
