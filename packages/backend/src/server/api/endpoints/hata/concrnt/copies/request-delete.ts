/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 写しも消したいと記録する（端末がコンカレから消すまでの「消す待ち」）。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { hataConcrntCopyErrors, hataConcrntCopySchema, packHataConcrntCopy, toHataConcrntCopyApiError } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない（端末はこの行を見て、つないだコンカレのアカウントで署名して削除する）
	secure: true,
	kind: 'write:account',
	limit: { duration: 60000, max: 60 },
	res: hataConcrntCopySchema,
	errors: { noSuchCopy: hataConcrntCopyErrors.noSuchCopy },
} as const;

export const paramDef = {
	type: 'object',
	properties: { noteId: { type: 'string', format: 'misskey:id' } },
	required: ['noteId'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntCopyService) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return packHataConcrntCopy(await service.setState(me.id, ps.noteId, 'delete-requested'));
			} catch (error) {
				throw toHataConcrntCopyApiError(error);
			}
		});
	}
}
