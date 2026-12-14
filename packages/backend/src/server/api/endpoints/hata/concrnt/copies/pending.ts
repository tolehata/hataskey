/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 端末が片付ける写し（消す待ち・ノートが消えた・残す）の一覧。種類ごとに limit 件まで、削除待ち・ノートが消えた・保持の順に返す。
 * sinceId を渡すと、その行より後だけを返す（1 つの種類をページで送って全部読むため）。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { hataConcrntCopySchema, packHataConcrntCopy } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない（端末はこの行を見て、つないだコンカレのアカウントで署名して削除する）
	secure: true,
	kind: 'read:account',
	limit: { duration: 60000, max: 120 },
	res: { type: 'array', optional: false, nullable: false, items: hataConcrntCopySchema },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		include: { type: 'array', minItems: 1, items: { type: 'string', enum: ['delete-requested', 'note-deleted', 'kept'] } },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
		sinceId: { type: 'string', format: 'misskey:id' },
	},
	required: ['include'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntCopyService) {
		super(meta, paramDef, async (ps, me) => {
			return (await service.pending(me.id, ps.include, ps.limit, ps.sinceId)).map(packHataConcrntCopy);
		});
	}
}
