/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRecordError, HataTowerRecordService } from '@/core/HataTowerRecordService.js';
import { ApiError } from '../../../error.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'write:account',

	limit: {
		duration: ms('1hour'),
		max: 120,
	},

	errors: {
		invalidTicket: {
			message: 'The ticket is invalid or has already been used.',
			code: 'INVALID_TICKET',
			id: '9402db22-06b1-4564-ae5e-45b96e19dc0f',
		},
		implausible: {
			message: 'The record is implausible.',
			code: 'IMPLAUSIBLE',
			id: 'd2486750-8082-4cee-bfb7-6d8903e26e50',
		},
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			best: { type: 'integer', optional: false, nullable: false },
			isNewBest: { type: 'boolean', optional: false, nullable: false },
			rank: { type: 'integer', optional: false, nullable: true },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		ticket: { type: 'string', minLength: 1, maxLength: 64 },
		height: { type: 'integer', minimum: 0, maximum: 100000 },
		placed: { type: 'integer', minimum: 0, maximum: 10000 },
		fallen: { type: 'integer', minimum: 0, maximum: 10000 },
	},
	required: ['ticket', 'height', 'placed', 'fallen'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private recordService: HataTowerRecordService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.recordService.register(me.id, ps);
			} catch (err) {
				if (err instanceof HataTowerRecordError) throw new ApiError(meta.errors[err.reason]);
				throw err;
			}
		});
	}
}
