/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	secure: true,
	kind: 'read:account',

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			limit: { type: 'integer', optional: false, nullable: false },
			used: { type: 'integer', optional: false, nullable: false },
			items: {
				type: 'array',
				optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, ref: 'HataTowerMaterial' },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			return await this.materialService.listMine(me);
		});
	}
}
