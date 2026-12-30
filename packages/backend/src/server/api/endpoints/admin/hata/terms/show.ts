/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HataTermsService } from '@/core/HataTermsService.js';
import { hataTermsKinds } from '@/models/HataTermsRevision.js';

export const meta = {
	tags: ['admin', 'hata'],

	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'read:admin:meta',

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			revision: { type: 'integer', optional: false, nullable: false },
			body: { type: 'string', optional: false, nullable: true },
			history: {
				type: 'array',
				optional: false, nullable: false,
				items: {
					type: 'object',
					optional: false, nullable: false,
					properties: {
						revision: { type: 'integer', optional: false, nullable: false },
						body: { type: 'string', optional: false, nullable: true },
						editor: {
							type: 'object',
							optional: false, nullable: true,
							properties: {
								id: { type: 'string', format: 'misskey:id', optional: false, nullable: false },
								username: { type: 'string', optional: false, nullable: false },
							},
						},
						createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
						reconsent: { type: 'boolean', optional: false, nullable: false },
					},
				},
			},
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
			const history = await this.hataTermsService.history(ps.kind);
			return {
				revision: history[0]?.revision ?? 0,
				body: history[0]?.body ?? null,
				history: history.map(({ revision, body, editor, createdAt, reconsent }) => ({
					revision,
					body,
					editor: editor && { id: editor.id, username: editor.username },
					createdAt: createdAt.toISOString(),
					reconsent,
				})),
			};
		});
	}
}
