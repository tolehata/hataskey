/* SPDX-License-Identifier: AGPL-3.0-only */
import { Injectable } from '@nestjs/common';
import { HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { festivalResponse } from './_schema.js';

export const meta = {
	tags: ['admin', 'hatask'],
	requireCredential: true, requireAdmin: true, secure: true, kind: 'read:admin:meta',
	limit: { duration: 60000, max: 60 },
	res: festivalResponse,
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskFlowerV2Service) {
		super(meta, paramDef, () => service.showCurrentFestival());
	}
}
