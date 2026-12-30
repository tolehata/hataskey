/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';
import { materialErrors, toApiError } from '../../../../hata/tower/materials/_shared.js';

export const meta = {
	tags: ['admin', 'hata'],

	requireCredential: true,
	requireModerator: true,
	secure: true,
	kind: 'write:admin:drive',

	errors: {
		notFound: materialErrors.notFound,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		materialId: { type: 'string', format: 'misskey:id' },
		action: { type: 'string', enum: ['hide', 'show', 'delete'] },
		reason: { type: 'string', maxLength: 500, default: '' },
	},
	required: ['materialId', 'action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				await this.materialService.moderate(me, ps.materialId, ps.action, ps.reason);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
