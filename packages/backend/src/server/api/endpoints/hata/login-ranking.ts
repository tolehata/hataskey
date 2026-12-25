/*
 * SPDX-FileCopyrightText: Hata
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import type { UserProfilesRepository } from '@/models/_.js';

export const meta = {
	tags: ['account'],
	requireCredential: true,
	kind: 'read:account',
	res: {
		type: 'object',
		properties: {
			rank: { type: 'number' },
			totalUsers: { type: 'number' },
		},
	},
	// 旗鯖fork(セキュリティ): ローカルの全プロファイルを集計する COUNT で重い。1分30回に抑制。
	limit: { duration: ms('1min'), max: 30 },
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> {
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,
	) {
		super(meta, paramDef, async (ps, me) => {
			// 自分のログイン日数を取得
			const myProfile = await this.userProfilesRepository.findOne({
				select: { userId: true, loggedInDates: true },
				where: { userId: me.id },
			});
			const myDays = myProfile?.loggedInDates?.length ?? 0;

			// 自分より多いユーザー数と総ユーザー数を、1 回の走査で数える。
			// loggedInDates を書くのはローカルの利用者が /api/i を呼んだときだけなので、リモートの行は読まない
			const counts = await this.userProfilesRepository
				.createQueryBuilder('profile')
				.select('COUNT(*)', 'total')
				.addSelect('COUNT(*) FILTER (WHERE array_length(profile."loggedInDates", 1) > :myDays)', 'above')
				.where('profile."userHost" IS NULL')
				.andWhere('array_length(profile."loggedInDates", 1) > 0')
				.setParameter('myDays', myDays)
				.getRawOne<{ total: string; above: string }>();

			const rank = parseInt(counts?.above ?? '0', 10) + 1;
			const totalUsers = parseInt(counts?.total ?? '0', 10);

			return {
				rank,
				totalUsers,
			};
		});
	}
}
