/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';
import { materialErrors, toApiError } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	secure: true,
	kind: 'write:account',

	errors: {
		notFound: materialErrors.notFound,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { materialId: { type: 'string', format: 'misskey:id' } },
	required: ['materialId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				await this.materialService.delete(me, ps.materialId);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
