/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';
import { materialErrors, toApiError } from './_shared.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	secure: true,
	kind: 'write:account',

	// 追加（1 時間 20 回）と合わせて、画像の処理を 1 時間 60 回までにする
	limit: {
		duration: ms('1hour'),
		max: 40,
	},

	errors: {
		consentRequired: materialErrors.consentRequired,
		limitExceeded: materialErrors.limitExceeded,
		invalidFile: materialErrors.invalidFile,
		tooSmall: materialErrors.tooSmall,
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			kind: { type: 'string', optional: false, nullable: false, enum: ['cutout', 'background', 'card'] },
			dataUrl: { type: 'string', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { fileId: { type: 'string', format: 'misskey:id' } },
	required: ['fileId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private materialService: HataTowerMaterialService,
	) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.materialService.preview(me, ps.fileId);
			} catch (err) {
				throw toApiError(err);
			}
		});
	}
}
