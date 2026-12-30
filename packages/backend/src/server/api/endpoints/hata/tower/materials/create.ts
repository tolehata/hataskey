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
	kind: 'write:account',

	limit: {
		duration: ms('1hour'),
		max: 20,
	},

	errors: {
		consentRequired: materialErrors.consentRequired,
		limitExceeded: materialErrors.limitExceeded,
		invalidFile: materialErrors.invalidFile,
		tooSmall: materialErrors.tooSmall,
	},

	res: { type: 'object', optional: false, nullable: false, ref: 'HataTowerMaterial' },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		fileId: { type: 'string', format: 'misskey:id' },
		title: { type: 'string', minLength: 1, maxLength: 30, pattern: '\\S' },
	},
	required: ['fileId', 'title'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.materialService.create(me, ps);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
