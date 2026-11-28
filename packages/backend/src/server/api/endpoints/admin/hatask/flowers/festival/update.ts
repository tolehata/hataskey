/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28 利用者の指示): 花まつりの開催期間と目標数を変える。期間が終わった祭りでも変えられる（終了を延ばせば、進み具合はそのままで続く）。
import { Injectable } from '@nestjs/common';
import { HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { FESTIVAL_GOAL_MAX, FestivalScheduleError } from '@/core/hatask-flower-v2.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { festivalResponse } from './_schema.js';

export const meta = {
	tags: ['admin', 'hatask'],
	requireCredential: true, requireAdmin: true, secure: true, kind: 'write:admin:meta',
	limit: { duration: 60000, max: 30 },
	res: festivalResponse,
	errors: {
		closed: { message: 'The specified festival does not exist or has already bloomed.', code: 'HATASK_FLOWER_FESTIVAL_CLOSED', id: 'b0a8c1f5-6f0a-4b62-9d0e-3c5d0e9a7f41', httpStatusCode: 409 },
		invalidSchedule: { message: 'The festival period or goal is invalid.', code: 'INVALID_HATASK_FLOWER_FESTIVAL_SCHEDULE', id: '1d5b6c0e-2f6e-4c57-8a55-0f3f7d2c9b68' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		festivalId: { type: 'string', minLength: 1, maxLength: 32 },
		startsAt: { type: 'string', maxLength: 35 },
		endsAt: { type: 'string', maxLength: 35 },
		goal: { type: 'integer', minimum: 1, maximum: FESTIVAL_GOAL_MAX },
	},
	required: ['festivalId', 'startsAt', 'endsAt', 'goal'], additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskFlowerV2Service) {
		super(meta, paramDef, async ps => {
			try {
				return await service.updateFestivalSchedule(ps.festivalId, { startsAt: ps.startsAt, endsAt: ps.endsAt, goal: ps.goal });
			} catch (error) {
				if (error instanceof FestivalScheduleError) throw new ApiError(meta.errors[error.reason]);
				throw error;
			}
		});
	}
}
