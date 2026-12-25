/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// 1665091090561 は renote_muting の索引を誤って muting に作っていて、renote_muting には主キーしか無い。
// 重複した行がありうるので、一意にはしない（行は消さない）。muting に残った 2 本は、最後の 1798200000000 で消す
export class RenoteMutingIndex1798000400000 {
	name = 'RenoteMutingIndex1798000400000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await ensureIndex(queryRunner, 'IDX_hata_renote_muting_muterId_muteeId', '"renote_muting" ("muterId", "muteeId")');
	}

	async down(queryRunner) {
		await dropIndex(queryRunner, 'IDX_hata_renote_muting_muterId_muteeId');
	}
}
