/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';

export const meta = {
	tags: ['hata'],

	requireCredential: false,

	limit: {
		duration: ms('1min'),
		max: 20,
	},

	res: { type: 'object', optional: false, nullable: false, ref: 'HataTowerPool' },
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
			return await this.materialService.pool(me == null ? [] : [me.id]);
		});
	}
}
