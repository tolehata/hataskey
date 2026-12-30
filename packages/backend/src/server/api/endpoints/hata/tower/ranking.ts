/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRecordService } from '@/core/HataTowerRecordService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { modeParam } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: false,

	limit: {
		duration: ms('1min'),
		max: 60,
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			entries: {
				type: 'array',
				optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, ref: 'HataTowerRankingEntry' },
			},
			mine: {
				type: 'object',
				optional: false, nullable: true,
				properties: {
					rank: { type: 'integer', optional: false, nullable: false },
					height: { type: 'integer', optional: false, nullable: false },
					placed: { type: 'integer', optional: false, nullable: false },
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { mode: modeParam },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private recordService: HataTowerRecordService,
		private userEntityService: UserEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const { entries, mine } = await this.recordService.ranking(ps.mode, me?.id ?? null);
			const users = new Map((await this.userEntityService.packMany(entries.map(e => e.userId), me, { schema: 'UserLite' })).map(u => [u.id, u]));
			return {
				entries: entries.flatMap(({ userId, ...entry }) => users.has(userId) ? [{ ...entry, user: users.get(userId)! }] : []),
				mine,
			};
		});
	}
}
