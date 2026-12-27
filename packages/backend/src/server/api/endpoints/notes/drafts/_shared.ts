/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { FlashToken } from '@/misc/flash-token.js';
import type { MiAccessToken } from '@/models/AccessToken.js';

/** 投稿の権限が無いアプリからの予約を断るときのエラー */
export const schedulePermissionDenied = {
	message: 'Your app does not have the necessary permissions to schedule a note.',
	code: 'PERMISSION_DENIED',
	kind: 'permission',
	id: '0b5a5c0e-6d0c-4d58-9c39-1f4f0f7a2f6e',
} as const;

/**
 * 旗鯖fork: 予約した下書きは時刻が来ると投稿されるので、アプリには投稿の権限（write:notes）も求める。
 * 本人のログイン（どちらのトークンも無い）は、いつでも投稿できる
 */
export function canScheduleNote(token: MiAccessToken | null | undefined, flashToken: FlashToken | null | undefined): boolean {
	if (token != null && !token.permission.includes('write:notes')) return false;
	if (flashToken != null && !flashToken.permissions.includes('write:notes')) return false;
	return true;
}
