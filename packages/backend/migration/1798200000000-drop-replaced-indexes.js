/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// 1798000200000 で置き換えた索引と、muting の本来の索引と同じ中身の余分な 2 本を消す。
// DROP INDEX は読み取りも止めるロックを取り、旗なしでは全移行が 1 つのトランザクションなので、コミットまで外れない。
// 時間のかかる索引の作成がすべて終わったあとに、まとめて消す
const indexes = [
	['IDX_13761f64257f40c5636d0ff95e', '"note_reaction" ("userId")'],
	['IDX_renote_muting_muterId', '"muting" ("muterId")'],
	['IDX_renote_muting_muteeId', '"muting" ("muteeId")'],
];

export class DropReplacedIndexes1798200000000 {
	name = 'DropReplacedIndexes1798200000000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		for (const [name] of indexes) await dropIndex(queryRunner, name);
	}

	async down(queryRunner) {
		for (const [name, definition] of indexes.toReversed()) await ensureIndex(queryRunner, name, definition);
	}
}
