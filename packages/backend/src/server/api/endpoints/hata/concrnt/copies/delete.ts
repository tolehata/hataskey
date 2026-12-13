/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 写しの対応の行を削除する（コンカレから消し終えたあと）。無い行は何もしない。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない（端末はこの行を見て、つないだコンカレのアカウントで署名して削除する）
	secure: true,
	kind: 'write:account',
	limit: { duration: 60000, max: 120 },
} as const;

export const paramDef = {
	type: 'object',
	properties: { copyId: { type: 'string', format: 'misskey:id' } },
	required: ['copyId'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntCopyService) {
		super(meta, paramDef, async (ps, me) => {
			await service.remove(me.id, ps.copyId);
		});
	}
}
