/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap の期間と対象の年を変える。3 つとも null で設定を消す。
 * 年を変えると、その年の回数は 0 から数え、前の年の Recap は見せなくなる（行は消さない）。
 */

import { Injectable } from '@nestjs/common';
import { HataskRecapService } from '@/core/HataskRecapService.js';
import { HataskRecapSettingsError } from '@/misc/hatask-recap.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { emptyHataskRecapSettings, hataskRecapSettingsResponse } from './_schema.js';

export const meta = {
	tags: ['admin', 'hatask'],
	requireCredential: true, requireAdmin: true, secure: true, kind: 'write:admin:meta',
	limit: { duration: 60000, max: 30 },
	res: hataskRecapSettingsResponse,
	errors: {
		invalidSettings: { message: 'The Hatask Recap period or year is invalid.', code: 'INVALID_HATASK_RECAP_SETTINGS', id: '7cc3fb93-3d18-415d-a680-ba2e5f7bdf15' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		startsAt: { type: 'string', maxLength: 35, nullable: true },
		endsAt: { type: 'string', maxLength: 35, nullable: true },
		year: { type: 'integer', minimum: 2000, maximum: 2100, nullable: true },
	},
	required: ['startsAt', 'endsAt', 'year'], additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskRecapService) {
		super(meta, paramDef, async ps => {
			try {
				return await service.updateSettings({ startsAt: ps.startsAt, endsAt: ps.endsAt, year: ps.year }) ?? emptyHataskRecapSettings;
			} catch (error) {
				if (error instanceof HataskRecapSettingsError) throw new ApiError(meta.errors.invalidSettings);
				throw error;
			}
		});
	}
}
