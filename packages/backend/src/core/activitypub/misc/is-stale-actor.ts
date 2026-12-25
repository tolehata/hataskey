/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 活動を受け取ったあとに、投稿者の情報を裏で取り直す古さか（24 時間） */
export function isStaleActor(lastFetchedAt: Date | null): boolean {
	return lastFetchedAt == null || Date.now() - lastFetchedAt.getTime() > 1000 * 60 * 60 * 24;
}
