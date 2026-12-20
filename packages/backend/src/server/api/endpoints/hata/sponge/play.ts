/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataSpongeService } from '@/core/HataSpongeService.js';
import { spongeErrors } from '@/core/hata-sponge.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { mold, summary, target } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: false,
	limit: { duration: 60000, max: 40 },
	errors: {
		invalid: spongeErrors.invalid,
		missing: spongeErrors.missing,
		viewOnly: spongeErrors.viewOnly,
	},
	res: {
		type: 'object',
		properties: { ...summary.properties, mold },
		required: [...summary.required, 'mold'],
	},
} as const;

export const paramDef = target;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataSpongeService) {
		super(meta, paramDef, async (ps, me) => service.play(me, ps));
	}
}
