/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';
import { materialErrors, toApiError } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	secure: true,
	kind: 'write:report-abuse',

	limit: {
		duration: ms('1hour'),
		max: 30,
	},

	errors: {
		notFound: materialErrors.notFound,
		alreadyReported: materialErrors.alreadyReported,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		materialId: { type: 'string', format: 'misskey:id' },
		reason: { type: 'string', minLength: 1, maxLength: 500 },
	},
	required: ['materialId', 'reason'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				await this.materialService.report(me, ps.materialId, ps.reason);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
