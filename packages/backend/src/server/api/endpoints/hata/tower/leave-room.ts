/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import ms from 'ms';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRoomService } from '@/core/HataTowerRoomService.js';
import { codeParam } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'write:account',

	limit: {
		duration: ms('1min'),
		max: 30,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { code: codeParam },
	required: ['code'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private roomService: HataTowerRoomService,
	) {
		super(meta, paramDef, async (ps, me) => {
			await this.roomService.leave(me, ps.code);
		});
	}
}
