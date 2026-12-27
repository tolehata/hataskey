/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HATADY_RATE_LIMITS } from '@/misc/hatady-rate-limit.js';
import { HATADY_COLLECTION_KINDS, HATADY_COLLECTION_SCOPES, HATADY_COLLECTION_SORTS } from '@/misc/hatady-collection-query.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import { MEDIA_ERRORS, mapMediaError } from './media/_shared.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	limit: HATADY_RATE_LIMITS.read,
	errors: MEDIA_ERRORS,
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			// kind が book なら本（hata/hatady/books の 1 件）、ほかは作品（hata/hatady/media/works/list の 1 件）
			items: { type: 'array', optional: false, nullable: false, items: { type: 'object', optional: false, nullable: false, additionalProperties: true } },
			nextCursor: { type: 'string', optional: false, nullable: true },
			// 最初のページ（cursor を渡さないとき）にだけ付く
			total: { type: 'integer', optional: true, nullable: false },
			statusCounts: { type: 'object', optional: true, nullable: false, additionalProperties: { type: 'integer', optional: false, nullable: false } },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		scope: { type: 'string', enum: HATADY_COLLECTION_SCOPES },
		kind: { type: 'string', enum: HATADY_COLLECTION_KINDS, default: 'all' },
		status: { type: 'string', enum: ['reading', 'finished', 'want', 'tsundoku', 'planned', 'in_progress', 'completed', 'mastered', 'on_hold', 'dropped'] },
		favorites: { type: 'boolean', default: false },
		recommended: { type: 'boolean', default: false },
		query: { type: 'string', maxLength: 256 },
		sort: { type: 'string', enum: HATADY_COLLECTION_SORTS, default: 'updatedAt' },
		order: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
		lang: { type: 'string', maxLength: 32 },
		origin: { type: 'string', enum: ['domestic', 'foreign', 'co_production', 'other'] },
		viewingMode: { type: 'string', enum: ['dubbed', 'subtitled', 'original'] },
		isRecommended: { type: 'boolean' },
		minRecommendation: { type: 'integer', minimum: 0, maximum: 10 },
		cursor: { type: 'string', minLength: 1, maxLength: 8192 },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 100 },
	},
	required: ['scope'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private service: HatadyMediaService) {
		super(meta, paramDef, async (ps, me, token, flashToken) => {
			try {
				// スタッフの確認として見せるのは本人のログインだけ。アプリと Play のトークンでは見せない
				if (ps.scope === 'all' && (token != null || flashToken != null)) throw new Error(HatadyMediaService.ERR_NOT_FOUND);
				return await this.service.listCollection(me.id, ps);
			} catch (e) {
				return mapMediaError(e);
			}
		});
	}
}
