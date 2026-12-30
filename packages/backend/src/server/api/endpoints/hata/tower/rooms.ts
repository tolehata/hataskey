/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRoomService } from '@/core/HataTowerRoomService.js';
import { roomRes } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'read:account',

	limit: {
		duration: ms('1min'),
		max: 60,
	},

	res: {
		type: 'array',
		optional: false, nullable: false,
		items: roomRes,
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
		private roomService: HataTowerRoomService,
	) {
		super(meta, paramDef, async (ps, me) => {
			return await this.roomService.list(me);
		});
	}
}
