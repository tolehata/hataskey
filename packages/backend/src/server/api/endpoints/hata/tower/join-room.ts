/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerRoomService } from '@/core/HataTowerRoomService.js';
import { codeParam, roomErrors, roomRes, toApiError } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'write:account',

	// 番号の総当たりを防ぐ
	limit: {
		duration: ms('1min'),
		max: 20,
	},

	errors: {
		noSuchRoom: roomErrors.noSuchRoom,
		roomIsFull: roomErrors.roomIsFull,
		alreadyPlaying: roomErrors.alreadyPlaying,
		cannotJoin: roomErrors.cannotJoin,
	},

	res: roomRes,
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
			try {
				return await this.roomService.join(me, ps.code);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
