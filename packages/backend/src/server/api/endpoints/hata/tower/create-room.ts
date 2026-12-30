/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRoomService } from '@/core/HataTowerRoomService.js';
import { modeParam, roomErrors, roomRes, toApiError } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'write:account',

	limit: {
		duration: ms('1hour'),
		max: 30,
	},

	errors: { tooManyRooms: roomErrors.tooManyRooms },

	res: roomRes,
} as const;

export const paramDef = {
	type: 'object',
	properties: { isPublic: { type: 'boolean' }, mode: modeParam },
	required: ['isPublic'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private roomService: HataTowerRoomService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.roomService.create(me, ps.isPublic, ps.mode);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
