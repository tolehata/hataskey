/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap を作る（作り直す）。作れる回数を 1 つ使う。
 */

import { Injectable } from '@nestjs/common';
import { HataskRecapError, HataskRecapService } from '@/core/HataskRecapService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { hataskRecapErrors, hataskRecapResponse } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'write:account',
	limit: { duration: 60000, max: 5 },
	res: hataskRecapResponse,
	errors: { notActive: hataskRecapErrors.notActive, limitReached: hataskRecapErrors.limitReached },
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskRecapService) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await service.create(me.id);
			} catch (error) {
				if (error instanceof HataskRecapError && error.reason in meta.errors) throw new ApiError(meta.errors[error.reason as keyof typeof meta.errors]);
				throw error;
			}
		});
	}
}
