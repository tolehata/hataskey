/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: ログインに使うコンカレントの連携を見る。許可が切のときも、解除できるように返す。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { runConcrntSigninApi } from './_shared.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない
	secure: true,
	kind: 'read:account',
	res: {
		optional: false, nullable: false,
		oneOf: [{
			type: 'object', optional: false, nullable: false,
			properties: {
				linked: { type: 'boolean', optional: false, nullable: false, enum: [false] },
			},
		}, {
			type: 'object', optional: false, nullable: false,
			properties: {
				linked: { type: 'boolean', optional: false, nullable: false, enum: [true] },
				ccid: { type: 'string', optional: false, nullable: false },
				name: { type: 'string', optional: false, nullable: true },
				domain: { type: 'string', optional: false, nullable: true },
				linkedAt: { type: 'string', optional: false, nullable: false, format: 'date-time' },
				lastUsedAt: { type: 'string', optional: false, nullable: true, format: 'date-time' },
			},
		}],
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntSigninService) {
		super(meta, paramDef, async (_ps, me) => await runConcrntSigninApi(async () => {
			const row = await service.show(me.id);
			if (row == null) return { linked: false };
			return {
				linked: true,
				ccid: row.ccid,
				name: row.name,
				domain: row.domain,
				linkedAt: row.linkedAt.toISOString(),
				lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
			};
		}));
	}
}
