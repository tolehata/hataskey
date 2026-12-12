/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 今年作った Hatask Recap を見る（作ったときの数字と、いまの全体の数字）。回数は使わない。
 */

import { Injectable } from '@nestjs/common';
import { HataskRecapError, HataskRecapService } from '@/core/HataskRecapService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { hataskRecapErrors, hataskRecapResponse } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	limit: { duration: 60000, max: 60 },
	res: hataskRecapResponse,
	errors: { notActive: hataskRecapErrors.notActive, notFound: hataskRecapErrors.notFound },
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataskRecapService) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await service.show(me.id);
			} catch (error) {
				if (error instanceof HataskRecapError && error.reason in meta.errors) throw new ApiError(meta.errors[error.reason as keyof typeof meta.errors]);
				throw error;
			}
		});
	}
}
