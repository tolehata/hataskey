/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';

export const meta = {
	tags: ['admin', 'hata'],

	requireCredential: true,
	requireModerator: true,
	secure: true,
	kind: 'read:admin:drive',

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			total: { type: 'integer', optional: false, nullable: false },
			items: {
				type: 'array',
				optional: false, nullable: false,
				items: {
					type: 'object',
					optional: false, nullable: false,
					allOf: [
						{ type: 'object', optional: false, nullable: false, ref: 'HataTowerMaterial' },
						{
							type: 'object',
							optional: false, nullable: false,
							properties: {
								user: { type: 'object', optional: false, nullable: false, ref: 'UserLite' },
								reportCount: { type: 'integer', optional: false, nullable: false },
								reports: {
									type: 'array',
									optional: false, nullable: false,
									items: {
										type: 'object',
										optional: false, nullable: false,
										properties: {
											user: { type: 'object', optional: false, nullable: false, ref: 'UserLite' },
											reason: { type: 'string', optional: false, nullable: false },
											createdAt: { type: 'string', optional: false, nullable: false, format: 'date-time' },
										},
									},
								},
							},
						},
					],
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		filter: { type: 'string', enum: ['all', 'reported', 'hidden'], default: 'all' },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
		offset: { type: 'integer', minimum: 0, default: 0 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			return await this.materialService.listForStaff(me, ps);
		});
	}
}
