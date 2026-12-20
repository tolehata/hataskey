/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataSpongeService } from '@/core/HataSpongeService.js';
import { SPONGE_ACTIONS, spongeErrors } from '@/core/hata-sponge.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { id, reason } from '../_schema.js';

export const meta = {
	tags: ['hata', 'admin'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'write:admin:resolve-abuse-user-report',
	limit: { duration: 60000, max: 20 },
	errors: {
		invalid: spongeErrors.invalid,
		forbidden: spongeErrors.forbidden,
		missing: spongeErrors.missing,
		conflict: spongeErrors.conflict,
		state: spongeErrors.state,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		id,
		action: { type: 'string', enum: SPONGE_ACTIONS },
		reason,
		expectedRevision: { type: 'integer', minimum: 0, maximum: 2147483646 },
	},
	required: ['id', 'action', 'reason', 'expectedRevision'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataSpongeService) {
		super(meta, paramDef, async (ps, me, token, flashToken) => service.moderate(me, ps, token, flashToken));
	}
}
