/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { In, IsNull, Raw } from 'typeorm';
import type { UsersRepository } from '@/models/_.js';
import { ApiError } from '@/server/api/error.js';

export const HATASK_EVENT_AUDIENCE_ERROR = {
	message: 'Select between 1 and 100 local members for this event.',
	code: 'INVALID_HATASK_EVENT_AUDIENCE',
	id: '1622f943-c39d-4afb-9db0-de8d979351c4',
} as const;

export const hataskEventAudienceProperties = {
	visibility: { type: 'string', enum: ['public', 'specified'] },
	visibleUserIds: { type: 'array', items: { type: 'string', format: 'misskey:id' }, maxItems: 100, uniqueItems: true },
} as const;

export type HataskEventAudience = { userId: string; visibility?: string; visibleUserIds?: readonly string[] };

export function canViewHataskEvent(event: HataskEventAudience, viewerId: string): boolean {
	return event.userId === viewerId || event.visibility == null || event.visibility === 'public' ||
		(event.visibility === 'specified' && event.visibleUserIds?.includes(viewerId) === true);
}

/**
 * 利用者の ID の列に付ける条件。閲覧者とブロック関係（両方向）にある人と、凍結・削除された人を除く。
 * 予定の作者（一覧・参加の回答）と、回答者の一覧で共用する。自分の予定は、呼び出し側でこの条件を通さない。
 */
export function visibleHataskEventUser(viewerId: string) {
	return Raw(column => `(EXISTS (SELECT 1 FROM "user" person WHERE person.id = ${column} AND person."isSuspended" = FALSE AND person."isDeleted" = FALSE)
		AND NOT EXISTS (SELECT 1 FROM blocking WHERE (blocking."blockerId" = :eventViewerId AND blocking."blockeeId" = ${column})
			OR (blocking."blockeeId" = :eventViewerId AND blocking."blockerId" = ${column})))`, { eventViewerId: viewerId });
}

export async function validateHataskEventAudience(
	event: HataskEventAudience,
	users: UsersRepository,
): Promise<string[]> {
	if (event.visibility !== 'specified') return [];
	const ids = [...new Set(event.visibleUserIds ?? [])].filter(id => id !== event.userId);
	if (ids.length === 0 || ids.length > 100) throw new ApiError(HATASK_EVENT_AUDIENCE_ERROR);
	const count = await users.countBy({ id: In(ids), host: IsNull(), isDeleted: false, isSuspended: false });
	if (count !== ids.length) throw new ApiError(HATASK_EVENT_AUDIENCE_ERROR);
	return ids;
}
