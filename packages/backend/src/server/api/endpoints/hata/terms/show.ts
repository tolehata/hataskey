/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTermsService } from '@/core/HataTermsService.js';
import { hataTermsKinds } from '@/models/HataTermsRevision.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,
	kind: 'read:account',

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			kind: { type: 'string', enum: hataTermsKinds, optional: false, nullable: false },
			revision: { type: 'integer', optional: false, nullable: false },
			body: { type: 'string', optional: false, nullable: true, description: 'null のときは、クライアントが持つ初期の文章を表示する。' },
			updatedAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		kind: { type: 'string', enum: hataTermsKinds },
	},
	required: ['kind'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private hataTermsService: HataTermsService,
	) {
		super(meta, paramDef, async (ps) => {
			const terms = await this.hataTermsService.current(ps.kind);
			return { ...terms, updatedAt: terms.updatedAt?.toISOString() ?? null };
		});
	}
}
