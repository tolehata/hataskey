/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレへ同時投稿した写しの対応 API が返す形（HataConcrntCopy）と、エラー。
 */

import type { MiHataConcrntCopy } from '@/models/HataConcrntCopy.js';
import { ApiError } from '@/server/api/error.js';
import { HataConcrntCopyError } from '@/core/HataConcrntCopyService.js';

const str = { type: 'string', optional: false, nullable: false } as const;

export const hataConcrntCopySchema = {
	type: 'object', optional: false, nullable: false,
	properties: {
		id: { type: 'string', optional: false, nullable: false, format: 'id' },
		noteId: { type: 'string', optional: false, nullable: false, format: 'id' },
		ccid: str,
		domain: str,
		profile: str,
		messageUri: str,
		mediaUris: { type: 'array', optional: false, nullable: false, items: str },
		state: { type: 'string', optional: false, nullable: false, enum: ['sent', 'delete-requested', 'kept'] },
		noteDeleted: { type: 'boolean', optional: false, nullable: false },
		createdAt: { type: 'string', optional: false, nullable: false, format: 'date-time' },
		updatedAt: { type: 'string', optional: false, nullable: false, format: 'date-time' },
	},
} as const;

export const hataConcrntCopyNullableSchema = { ...hataConcrntCopySchema, nullable: true } as const;

export const hataConcrntCopyErrors = {
	noSuchNote: { message: 'No such note.', code: 'NO_SUCH_NOTE', id: '7c1e5a52-3b0f-4a6e-9d0b-2f6a1c8e4d31' },
	notCrosspostable: { message: 'This note cannot be crossposted.', code: 'NOT_CROSSPOSTABLE', id: '0b8d3f6a-5c24-4e97-8a13-9e7b2d4c6f58' },
	conflict: { message: 'A different copy is already recorded for this note.', code: 'CONFLICT', id: 'e4a92c17-81d6-4b35-a0f8-3c5d7e1b9a62' },
	noSuchCopy: { message: 'No such copy.', code: 'NO_SUCH_COPY', id: '5f3b7d90-2a48-4c61-b7e5-8d1a0c9f3e74' },
	invalidMessageUri: { message: 'messageUri must be a post key of the given ccid and profile.', code: 'INVALID_MESSAGE_URI', id: 'a3c61f08-7d52-4b9e-8e14-6b2f0d9c5a17' },
} as const;

export function packHataConcrntCopy(row: MiHataConcrntCopy) {
	return {
		id: row.id,
		noteId: row.noteId,
		ccid: row.ccid,
		domain: row.domain,
		profile: row.profile,
		messageUri: row.messageUri,
		mediaUris: row.mediaUris,
		state: row.state,
		noteDeleted: row.noteDeletedAt !== null,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

/** サービスの HataConcrntCopyError を、同じ名前の ApiError にする */
export function toHataConcrntCopyApiError(error: unknown): unknown {
	if (error instanceof HataConcrntCopyError && error.reason in hataConcrntCopyErrors) return new ApiError(hataConcrntCopyErrors[error.reason]);
	return error;
}
