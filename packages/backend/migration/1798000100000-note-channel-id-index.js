/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// チャンネルのタイムライン（channelId で絞って id の順）用。channelId IS NULL で絞る問い合わせがあるので、channelId 単独の索引は残す
export class NoteChannelIdIndex1798000100000 {
	name = 'NoteChannelIdIndex1798000100000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await ensureIndex(queryRunner, 'IDX_hata_note_channelId_id', '"note" ("channelId", "id" DESC) WHERE "channelId" IS NOT NULL');
	}

	async down(queryRunner) {
		await dropIndex(queryRunner, 'IDX_hata_note_channelId_id');
	}
}
