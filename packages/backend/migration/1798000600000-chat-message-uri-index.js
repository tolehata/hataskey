/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// リモートの返信を受け取るたびに、返信先がチャットのメッセージかを uri で調べる。
// uri が重複した行がありうるので、一意にはしない
export class ChatMessageUriIndex1798000600000 {
	name = 'ChatMessageUriIndex1798000600000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await ensureIndex(queryRunner, 'IDX_hata_chat_message_uri', '"chat_message" ("uri") WHERE "uri" IS NOT NULL');
	}

	async down(queryRunner) {
		await dropIndex(queryRunner, 'IDX_hata_chat_message_uri');
	}
}
