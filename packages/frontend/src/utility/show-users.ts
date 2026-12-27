/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';

/** users/show の 1 回の要求で渡す利用者の数 */
const CHUNK_SIZE = 100;

/**
 * ID から利用者をまとめて取得する。サーバーは 1 回に渡せる件数を限っているので、分けて順番に取得する。
 * 並びは渡した ID の順で、重複と、見つからない利用者は除かれる。1 回でも失敗したら全体を失敗とする。
 */
export async function showUsers(userIds: readonly string[]): Promise<Misskey.entities.UserDetailed[]> {
	const ids = [...new Set(userIds)];
	const users: Misskey.entities.UserDetailed[] = [];
	for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
		users.push(...await misskeyApi('users/show', { userIds: ids.slice(i, i + CHUNK_SIZE) }));
	}
	return users;
}
