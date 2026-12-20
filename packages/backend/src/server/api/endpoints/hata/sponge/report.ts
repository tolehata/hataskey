/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataSpongeService } from '@/core/HataSpongeService.js';
import { spongeErrors } from '@/core/hata-sponge.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { id, reason } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	kind: 'write:report-abuse',
	limit: { duration: 60000, max: 8 },
	errors: {
		invalid: spongeErrors.invalid,
		forbidden: spongeErrors.forbidden,
		missing: spongeErrors.missing,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { id, reason },
	required: ['id', 'reason'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataSpongeService) {
		super(meta, paramDef, async (ps, me, token, flashToken) => service.report(me, ps, token, flashToken));
	}
}
