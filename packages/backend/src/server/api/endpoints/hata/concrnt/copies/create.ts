/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレへ同時投稿した写しの対応を記録する。同じ写しなら今の行を返す。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { hataConcrntCopyErrors, hataConcrntCopySchema, packHataConcrntCopy, toHataConcrntCopyApiError } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'write:account',
	limit: { duration: 60000, max: 60 },
	res: hataConcrntCopySchema,
	errors: { noSuchNote: hataConcrntCopyErrors.noSuchNote, notCrosspostable: hataConcrntCopyErrors.notCrosspostable, conflict: hataConcrntCopyErrors.conflict },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		noteId: { type: 'string', format: 'misskey:id' },
		ccid: { type: 'string', pattern: '^con1[0-9a-z]{38}$' },
		domain: { type: 'string', minLength: 1, maxLength: 256 },
		profile: { type: 'string', minLength: 1, maxLength: 128 },
		messageUri: { type: 'string', pattern: '^cc(kv)?://', maxLength: 1024 },
		mediaUris: { type: 'array', maxItems: 16, items: { type: 'string', maxLength: 1024 } },
	},
	required: ['noteId', 'ccid', 'domain', 'profile', 'messageUri', 'mediaUris'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntCopyService) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return packHataConcrntCopy(await service.create(me.id, ps));
			} catch (error) {
				throw toHataConcrntCopyApiError(error);
			}
		});
	}
}
