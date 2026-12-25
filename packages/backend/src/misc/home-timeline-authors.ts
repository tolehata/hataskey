/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SelectQueryBuilder } from 'typeorm';
import { MiFollowing } from '@/models/Following.js';
import type { MiNote } from '@/models/Note.js';
import type { MiUser } from '@/models/User.js';

/** フォローがこの人数以上なら、id を引数に並べず副問い合わせにする（引数が多いと、SQL の計画の時間が実行より長くなる） */
export const FOLLOWEES_SUBQUERY_THRESHOLD = 300;

/** 「自分かフォロー先の投稿」の条件を返す。必要な引数は query に入れる。どちらの形でも当たる投稿は同じ。 */
export function meOrFolloweesCondition(query: SelectQueryBuilder<MiNote>, meId: MiUser['id'], followeeIds: MiUser['id'][]): string {
	if (followeeIds.length < FOLLOWEES_SUBQUERY_THRESHOLD) {
		query.setParameter('meOrFolloweeIds', [meId, ...followeeIds]);
		return 'note.userId IN (:...meOrFolloweeIds)';
	}

	const followees = query.subQuery()
		.select('following.followeeId')
		.from(MiFollowing, 'following')
		.where('following.followerId = :meId')
		.getQuery();
	query.setParameter('meId', meId);
	return `(note.userId = :meId OR note.userId IN ${followees})`;
}
