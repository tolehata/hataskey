/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// グループ付きのチャートの表に (group, date DESC) の索引を足す。
// 今ある (date, group) の一意の索引は、重複の防止と日付の範囲の更新に使うので残す。
// 名前は core.ts の schemaToEntity と同じ「IDX_<表の名前>_group_date」
const tables = [
	'__chart__instance',
	'__chart_day__instance',
	'__chart__per_user_drive',
	'__chart_day__per_user_drive',
	'__chart__per_user_following',
	'__chart_day__per_user_following',
	'__chart__per_user_notes',
	'__chart_day__per_user_notes',
	'__chart__per_user_pv',
	'__chart_day__per_user_pv',
	'__chart__per_user_reaction',
	'__chart_day__per_user_reaction',
];

export class ChartGroupDateIndex1798100000000 {
	name = 'ChartGroupDateIndex1798100000000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		for (const table of tables) {
			await ensureIndex(queryRunner, `IDX_${table}_group_date`, `"${table}" ("group", "date" DESC)`);
		}
	}

	async down(queryRunner) {
		for (const table of tables.toReversed()) {
			await dropIndex(queryRunner, `IDX_${table}_group_date`);
		}
	}
}
