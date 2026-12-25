/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// 利用者のリアクション一覧（userId で絞って id の順）用。userId 単独の索引は、先頭の列が同じこの索引で置き換える（消すのは最後の 1798200000000）
export class NoteReactionUserIdIndex1798000200000 {
	name = 'NoteReactionUserIdIndex1798000200000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await ensureIndex(queryRunner, 'IDX_hata_note_reaction_userId_id', '"note_reaction" ("userId", "id" DESC)');
	}

	async down(queryRunner) {
		await dropIndex(queryRunner, 'IDX_hata_note_reaction_userId_id');
	}
}
