/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTermsError, HataTermsService } from '@/core/HataTermsService.js';
import { hataTermsKinds } from '@/models/HataTermsRevision.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['admin', 'hata'],

	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'write:admin:meta',

	errors: {
		conflict: {
			message: 'The terms have been updated by someone else.',
			code: 'CONFLICT',
			id: '0379953f-87e4-46d2-b05f-928fb777ca30',
		},
		empty: {
			message: 'The terms must not be blank.',
			code: 'EMPTY',
			id: 'a18c0648-7178-4278-a642-7a7d32542b05',
		},
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			revision: { type: 'integer', optional: false, nullable: false },
			cleared: { type: 'integer', optional: false, nullable: false, description: '再同意が必要になった人数。' },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		kind: { type: 'string', enum: hataTermsKinds },
		body: { type: 'string', minLength: 1, maxLength: 5000, nullable: true, description: 'null のときは、初期の文章に戻す。' },
		expectedRevision: { type: 'integer', minimum: 0, description: '編集を始めたときの版。' },
		reconsent: { type: 'boolean', default: false },
	},
	required: ['kind', 'body', 'expectedRevision'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private hataTermsService: HataTermsService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.hataTermsService.update(me, ps);
			} catch (err) {
				if (err instanceof HataTermsError && err.reason !== 'changed') throw new ApiError(meta.errors[err.reason]);
				throw err;
			}
		});
	}
}
