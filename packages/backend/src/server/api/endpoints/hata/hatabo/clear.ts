/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataboService } from '@/core/HataboService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	kind: 'write:account',
	limit: { duration: 60000, max: 5 },
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataboService) {
		super(meta, paramDef, async (_ps, me) => service.clear(me.id));
	}
}
