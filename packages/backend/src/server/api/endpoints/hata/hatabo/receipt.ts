/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataboService } from '@/core/HataboService.js';
import { hataboErrors } from '@/core/hatabo.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { receiptProperties, receiptSchema } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	requiredRolePolicy: 'canUseHatabo',
	errors: hataboErrors,
	kind: 'write:account',
	limit: { duration: 60000, max: 180 },
	res: { type: 'object', properties: { ...receiptProperties, granted: { type: 'boolean' } }, required: [...receiptSchema.required, 'granted'] },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		id: { type: 'string', format: 'misskey:id' },
		...receiptProperties,
	},
	required: ['id', ...receiptSchema.required],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataboService) {
		super(meta, paramDef, async (ps, me) => service.receipt(me.id, ps.id, { slot: ps.slot, kind: ps.kind, digest: ps.digest, state: ps.state, target: ps.target, version: ps.version }));
	}
}
