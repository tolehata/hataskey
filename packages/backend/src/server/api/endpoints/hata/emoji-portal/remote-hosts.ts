/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 * 旗鯖fork(2026-11-25): カスタム絵文字ポータルのリモートの、サーバーの一覧（絵文字の多い順・件数つき）。
 */
import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataEmojiPortalService } from '@/core/HataEmojiPortalService.js';

export const meta = {
	tags: ['hata', 'admin'],
	requireCredential: true,
	requiredRolePolicy: 'canManageCustomEmojis',
	kind: 'read:admin:emoji',
	limit: { duration: ms('1min'), max: 60 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				host: { type: 'string', optional: false, nullable: false },
				count: { type: 'integer', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		query: { type: 'string', nullable: true, maxLength: 128, default: null },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private hataEmojiPortalService: HataEmojiPortalService,
	) {
		super(meta, paramDef, async (ps) => {
			return await this.hataEmojiPortalService.remoteHosts(ps.query, ps.limit);
		});
	}
}
