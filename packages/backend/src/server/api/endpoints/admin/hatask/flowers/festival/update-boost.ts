/* SPDX-License-Identifier: AGPL-3.0-only */
import { Injectable } from '@nestjs/common';
import { HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { FestivalBoostError } from '@/core/hatask-flower-v2.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { festivalBoostParam, festivalResponse } from './_schema.js';

export const meta = {
	tags: ['admin', 'hatask'],
	requireCredential: true, requireAdmin: true, secure: true, kind: 'write:admin:meta',
	limit: { duration: 60000, max: 30 },
	res: festivalResponse,
	errors: {
		closed: { message: 'The specified festival is no longer open.', code: 'HATASK_FLOWER_FESTIVAL_CLOSED', id: '35975b07-97aa-4259-ae96-376430c60d9f', httpStatusCode: 409 },
		invalidBoost: { message: 'The multiplier or boost period is invalid.', code: 'INVALID_HATASK_FLOWER_FESTIVAL_BOOST', id: '6f810210-b5e1-4cfc-9162-370dfbdee7ee' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { festivalId: { type: 'string', minLength: 1, maxLength: 32 }, boost: festivalBoostParam },
	required: ['festivalId', 'boost'], additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskFlowerV2Service) {
		super(meta, paramDef, async ps => {
			try {
				return await service.updateFestivalBoost(ps.festivalId, ps.boost);
			} catch (error) {
				if (error instanceof FestivalBoostError) throw new ApiError(meta.errors[error.reason]);
				throw error;
			}
		});
	}
}
