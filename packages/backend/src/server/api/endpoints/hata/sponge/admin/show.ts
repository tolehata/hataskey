/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataSpongeService } from '@/core/HataSpongeService.js';
import { spongeErrors } from '@/core/hata-sponge.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { detail, id } from '../_schema.js';

export const meta = {
	tags: ['hata', 'admin'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'write:admin:resolve-abuse-user-report',
	limit: { duration: 60000, max: 40 },
	errors: {
		invalid: spongeErrors.invalid,
		forbidden: spongeErrors.forbidden,
		missing: spongeErrors.missing,
	},
	res: detail,
} as const;

export const paramDef = {
	type: 'object',
	properties: { id, untilRevision: { type: 'integer', minimum: 1, maximum: 2147483647 } },
	required: ['id'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataSpongeService) {
		super(meta, paramDef, async (ps, me, token, flashToken) => service.inspect(me, ps, token, flashToken));
	}
}
