/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataSpongeService } from '@/core/HataSpongeService.js';
import { spongeErrors } from '@/core/hata-sponge.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { page, review } from '../_schema.js';

export const meta = {
	tags: ['hata', 'admin'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'write:admin:resolve-abuse-user-report',
	limit: { duration: 60000, max: 60 },
	errors: {
		invalid: spongeErrors.invalid,
		forbidden: spongeErrors.forbidden,
	},
	res: { type: 'array', items: review },
} as const;

export const paramDef = {
	...page,
	properties: { ...page.properties, pendingOnly: { type: 'boolean', default: false } },
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataSpongeService) {
		super(meta, paramDef, async (ps, me, token, flashToken) => service.review(me, ps, token, flashToken));
	}
}
