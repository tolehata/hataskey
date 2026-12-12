/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap の期間と対象の年を見る。
 */

import { Injectable } from '@nestjs/common';
import { HataskRecapService } from '@/core/HataskRecapService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { emptyHataskRecapSettings, hataskRecapSettingsResponse } from './_schema.js';

export const meta = {
	tags: ['admin', 'hatask'],
	requireCredential: true, requireAdmin: true, secure: true, kind: 'read:admin:meta',
	limit: { duration: 60000, max: 60 },
	res: hataskRecapSettingsResponse,
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskRecapService) {
		super(meta, paramDef, async () => service.getSettings() ?? emptyHataskRecapSettings);
	}
}
