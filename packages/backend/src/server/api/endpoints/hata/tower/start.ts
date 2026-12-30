/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRecordService } from '@/core/HataTowerRecordService.js';
import { modeParam } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'write:account',

	limit: {
		duration: ms('1hour'),
		max: 120,
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			ticket: { type: 'string', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { mode: modeParam },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private recordService: HataTowerRecordService,
	) {
		super(meta, paramDef, async (ps, me) => {
			return { ticket: await this.recordService.issueTicket(me.id, ps.mode) };
		});
	}
}
