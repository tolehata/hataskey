/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: ノートに付いた、コンカレの写しの対応を見る。無ければ null。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { hataConcrntCopyNullableSchema, packHataConcrntCopy } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない（端末はこの行を見て、つないだコンカレのアカウントで署名して削除する）
	secure: true,
	kind: 'read:account',
	limit: { duration: 60000, max: 120 },
	res: hataConcrntCopyNullableSchema,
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
			const row = await service.show(me.id, ps.noteId);
			return row ? packHataConcrntCopy(row) : null;
		});
	}
}
