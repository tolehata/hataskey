/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 * 旗鯖fork(2026-11-25): カスタム絵文字ポータルの ZIP の一括インポート。自分のドライブの ZIP を預かって、中身を返す（まだ何も登録しない）。
 */
import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { DriveFilesRepository } from '@/models/_.js';
import { EmojiZipError, HataEmojiPortalService } from '@/core/HataEmojiPortalService.js';
import { DownloadService } from '@/core/DownloadService.js';
import { DI } from '@/di-symbols.js';
import { createTemp } from '@/misc/create-temp.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['hata', 'admin'],
	requireCredential: true,
	requiredRolePolicy: 'canManageCustomEmojis',
	kind: 'write:admin:emoji',
	limit: { duration: ms('1hour'), max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			token: { type: 'string', optional: false, nullable: false },
			hasMeta: { type: 'boolean', optional: false, nullable: false },
			entries: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						path: { type: 'string', optional: false, nullable: false },
						fileName: { type: 'string', optional: false, nullable: false },
						folder: { type: 'string', optional: false, nullable: true },
						image: { type: 'boolean', optional: false, nullable: false },
						tooLarge: { type: 'boolean', optional: false, nullable: false },
						type: { type: 'string', optional: false, nullable: true },
						size: { type: 'integer', optional: false, nullable: false },
						width: { type: 'integer', optional: false, nullable: true },
						height: { type: 'integer', optional: false, nullable: true },
						animated: { type: 'boolean', optional: false, nullable: false },
						preview: { type: 'string', optional: false, nullable: true },
						hasMeta: { type: 'boolean', optional: false, nullable: false },
						name: { type: 'string', optional: false, nullable: false },
						category: { type: 'string', optional: false, nullable: true },
						aliases: { type: 'array', optional: false, nullable: false, items: { type: 'string', optional: false, nullable: false } },
						license: { type: 'string', optional: false, nullable: true },
						isSensitive: { type: 'boolean', optional: false, nullable: false },
						localOnly: { type: 'boolean', optional: false, nullable: false },
					},
				},
			},
		},
	},
	errors: {
		noSuchFile: { message: 'No such file.', code: 'NO_SUCH_FILE', id: '3d5f4c0a-8f0f-4d21-9f84-9a2f1f7f3b86' },
		invalidZip: { message: 'The ZIP could not be read.', code: 'INVALID_ZIP', id: 'a3b0f0a5-3c0e-4c55-9b1f-0b7f0a3f6c11' },
		tooManyEntries: { message: 'The ZIP has too many files.', code: 'TOO_MANY_ENTRIES', id: '1f2f9a37-6f0a-4a37-8a52-3f0c9fb0c8d2' },
		tooLarge: { message: 'The ZIP is too large.', code: 'TOO_LARGE', id: '6f7c9a2e-4b6a-4e6e-9d7b-6b5f6a2f3a43' },
		noImage: { message: 'The ZIP has no image.', code: 'NO_IMAGE', id: 'c0d1a1c4-9d2f-4b4c-8f3a-2a2b7c9d5e64' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		fileId: { type: 'string', format: 'misskey:id' },
	},
	required: ['fileId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private downloadService: DownloadService,
		private hataEmojiPortalService: HataEmojiPortalService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const file = await this.driveFilesRepository.findOneBy({ id: ps.fileId, userId: me.id });
			if (file == null) throw new ApiError(meta.errors.noSuchFile);
			const [path, cleanup] = await createTemp();
			try {
				await this.downloadService.downloadUrl(file.url, path);
				return await this.hataEmojiPortalService.openZip(me.id, path).catch((error: unknown) => {
					if (error instanceof EmojiZipError) {
						if (error.code === 'INVALID_ZIP') throw new ApiError(meta.errors.invalidZip);
						if (error.code === 'TOO_MANY_ENTRIES') throw new ApiError(meta.errors.tooManyEntries);
						if (error.code === 'TOO_LARGE') throw new ApiError(meta.errors.tooLarge);
						if (error.code === 'NO_IMAGE') throw new ApiError(meta.errors.noImage);
					}
					throw error;
				});
			} finally {
				cleanup();
			}
		});
	}
}
