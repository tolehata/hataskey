/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataboService } from '@/core/HataboService.js';
import { hataboErrors } from '@/core/hatabo.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { beginSchema } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	requiredRolePolicy: 'canUseHatabo',
	errors: hataboErrors,
	kind: 'write:account',
	limit: { duration: 60000, max: 60 },
	res: beginSchema,
} as const;

const requestId = { type: 'string', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' } as const;

export const paramDef = {
	type: 'object',
	properties: {
		requestId,
		message: { type: 'string', minLength: 1, maxLength: 3000 },
		editId: { type: 'string', format: 'misskey:id' },
		replyId: { type: 'string', format: 'misskey:id' },
		priorReplyRequestIds: { type: 'array', minItems: 1, maxItems: 16, uniqueItems: true, items: requestId },
	},
	required: ['requestId', 'message'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataboService) {
		super(meta, paramDef, async (ps, me) => service.begin(me.id, ps));
	}
}
