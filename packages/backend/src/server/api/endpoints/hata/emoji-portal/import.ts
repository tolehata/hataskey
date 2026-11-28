/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 * 旗鯖fork(2026-11-25): カスタム絵文字ポータルの、まとめて追加。預けた ZIP・リモートの絵文字・自分のドライブの画像から、選んだものだけを登録する。結果は1件ずつ返す。
 */
import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { EmojiZipError, HataEmojiPortalService } from '@/core/HataEmojiPortalService.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['hata', 'admin'],
	requireCredential: true,
	requiredRolePolicy: 'canManageCustomEmojis',
	kind: 'write:admin:emoji',
	limit: { duration: ms('1min'), max: 120 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				key: { type: 'string', optional: false, nullable: false },
				ok: { type: 'boolean', optional: false, nullable: false },
				emojiId: { type: 'string', optional: false, nullable: true },
				error: { type: 'string', optional: false, nullable: true },
			},
		},
	},
	errors: {
		invalidZip: { message: 'The ZIP could not be read.', code: 'INVALID_ZIP', id: 'a3b0f0a5-3c0e-4c55-9b1f-0b7f0a3f6c11' },
		zipExpired: { message: 'The ZIP has expired.', code: 'ZIP_EXPIRED', id: 'e8a4b6b1-7a0d-4f8e-9d0e-5c1f2b3a4d75' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		token: { type: 'string', nullable: true, maxLength: 64, default: null },
		items: {
			type: 'array', minItems: 1, maxItems: 10,
			items: {
				type: 'object',
				properties: {
					key: { type: 'string', minLength: 1, maxLength: 64 },
					zipPath: { type: 'string', nullable: true, maxLength: 1024 },
					remoteEmojiId: { type: 'string', format: 'misskey:id', nullable: true },
					fileId: { type: 'string', format: 'misskey:id', nullable: true },
					name: { type: 'string', pattern: '^[a-zA-Z0-9_]+$', minLength: 1, maxLength: 128 },
					category: { type: 'string', nullable: true, maxLength: 128, default: null },
					aliases: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 128 }, default: [] },
					license: { type: 'string', nullable: true, maxLength: 1024, default: null },
					isSensitive: { type: 'boolean', default: false },
					localOnly: { type: 'boolean', default: false },
					roleIdsThatCanBeUsedThisEmojiAsReaction: { type: 'array', maxItems: 100, items: { type: 'string', format: 'misskey:id' }, default: [] },
					overwrite: { type: 'boolean', default: false },
				},
				required: ['key', 'name'],
			},
		},
	},
	required: ['items'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private hataEmojiPortalService: HataEmojiPortalService,
	) {
		super(meta, paramDef, async (ps, me) => {
			return await this.hataEmojiPortalService.importItems(me, ps.token, ps.items.map(item => ({ ...item, aliases: item.aliases ?? [], roleIdsThatCanBeUsedThisEmojiAsReaction: item.roleIdsThatCanBeUsedThisEmojiAsReaction ?? [] }))).catch((error: unknown) => {
				if (error instanceof EmojiZipError) {
					if (error.code === 'INVALID_ZIP') throw new ApiError(meta.errors.invalidZip);
					if (error.code === 'ZIP_EXPIRED') throw new ApiError(meta.errors.zipExpired);
				}
				throw error;
			});
		});
	}
}
