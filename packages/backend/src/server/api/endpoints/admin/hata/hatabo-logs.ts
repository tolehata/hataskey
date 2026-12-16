/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataboService } from '@/core/HataboService.js';
import { HATABO_REASONS } from '@/core/hatabo.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { pageProperties, turnSchema } from '../../hata/hatabo/_schema.js';

export const meta = {
	tags: ['admin', 'hata'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'read:admin:show-user',
	limit: { duration: 60000, max: 15 },
	res: { type: 'array', items: turnSchema },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		userId: { type: 'string', format: 'misskey:id' },
		reason: { type: 'string', enum: HATABO_REASONS },
		...pageProperties,
	},
	required: ['userId', 'reason'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataboService) {
		super(meta, paramDef, async (ps, me) => service.review(me.id, ps.userId, ps.reason, ps));
	}
}
