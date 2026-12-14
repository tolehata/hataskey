/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap の期間と、今年あと何回作れるか。
 */

import { Injectable } from '@nestjs/common';
import { HataskRecapService } from '@/core/HataskRecapService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { hataskRecapStatusResponse } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	limit: { duration: 60000, max: 60 },
	res: hataskRecapStatusResponse,
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskRecapService) {
		super(meta, paramDef, (ps, me) => service.getStatus(me.id));
	}
}
