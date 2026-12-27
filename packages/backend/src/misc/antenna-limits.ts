/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: アンテナの条件は届くノートごとに照合するので、件数と長さに上限を置く。
// 作成・更新・取り込みの 3 か所で同じ値を使う

/** 保存できる利用者の件数 */
export const ANTENNA_MAX_USERS = 1000;

/** 語の組（画面では 1 行が 1 組）。100 組まで、1 組 16 語まで、1 語 128 文字まで */
export const antennaKeywordsParam = {
	type: 'array',
	maxItems: 100,
	items: {
		type: 'array',
		maxItems: 16,
		items: { type: 'string', maxLength: 128 },
	},
} as const;

export const antennaUsersParam = {
	type: 'array',
	maxItems: ANTENNA_MAX_USERS,
	items: { type: 'string', maxLength: 512 },
} as const;

// 照合に使う件数の上限。上限を設ける前に保存された設定も今までどおり働くよう、保存の上限よりずっと大きくしてある
export const ANTENNA_MATCH_MAX_KEYWORD_GROUPS = 1000;
export const ANTENNA_MATCH_MAX_KEYWORDS_PER_GROUP = 50;
export const ANTENNA_MATCH_MAX_USERS = 10000;
