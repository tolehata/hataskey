/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataboService } from '@/core/HataboService.js';
import { HATABO_RESULTS, hataboErrors } from '@/core/hatabo.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { turnSchema } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	requiredRolePolicy: 'canUseHatabo',
	errors: hataboErrors,
	kind: 'write:account',
	limit: { duration: 60000, max: 60 },
	res: turnSchema,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		id: { type: 'string', format: 'misskey:id' },
		answer: { type: 'string', maxLength: 12000 },
		status: { type: 'string', enum: HATABO_RESULTS },
		elapsedMs: { type: 'integer', minimum: 0, maximum: 86400000 },
	},
	required: ['id', 'answer', 'status', 'elapsedMs'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataboService) {
		super(meta, paramDef, async (ps, me) => service.finish(me.id, ps));
	}
}
