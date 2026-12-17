/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 旗鯖独自のプロフィール実績を REST API に含めてよいかを判定する。
 * リモートユーザーには、DB 上の値の有無にかかわらず常に返さない。
 */
export function canExposeLocalProfileBadge(userHost: string | null, isSelf: boolean, isEnabled: boolean): boolean {
	return userHost == null && (isSelf || isEnabled);
}
