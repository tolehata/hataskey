/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataSpongeService, spongeTooManyWorks } from '@/core/HataSpongeService.js';
import { SPONGE_ACCESS, spongeErrors } from '@/core/hata-sponge.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { mold, preview } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	prohibitMoved: true,
	secure: true,
	kind: 'write:gallery',
	limit: { duration: 60000, max: 5 },
	errors: {
		invalid: spongeErrors.invalid,
		forbidden: spongeErrors.forbidden,
		mold: spongeErrors.mold,
		tooManyWorks: spongeTooManyWorks,
	},
	res: preview,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		title: { type: 'string', minLength: 1, maxLength: 60 },
		access: { type: 'string', enum: SPONGE_ACCESS, default: 'view' },
		isSensitive: { type: 'boolean', default: false },
		...mold.properties,
	},
	required: ['title', ...mold.required],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataSpongeService) {
		super(meta, paramDef, async (ps, me, token, flashToken) => service.publish(me, ps, token, flashToken));
	}
}
