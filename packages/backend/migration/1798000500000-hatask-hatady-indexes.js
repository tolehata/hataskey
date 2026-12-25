/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// 毎分の花の通知（未送信の行）、Hatady の記録ごとのリアクション、記録・コメントを消すときの通知の後始末用
export class HataskHatadyIndexes1798000500000 {
	name = 'HataskHatadyIndexes1798000500000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await ensureIndex(queryRunner, 'IDX_hatask_flower_notice_pending', '"hatask_flower_notice" ("userId") WHERE "sentAt" IS NULL');
		await ensureIndex(queryRunner, 'IDX_hatady_media_reaction_session', '"hatady_media_reaction" ("sessionId") WHERE "sessionId" IS NOT NULL');
		await ensureIndex(queryRunner, 'IDX_hatady_notification_logId', '"hatady_notification" ("logId") WHERE "logId" IS NOT NULL');
		await ensureIndex(queryRunner, 'IDX_hatady_notification_commentId', '"hatady_notification" ("commentId") WHERE "commentId" IS NOT NULL');
		await ensureIndex(queryRunner, 'IDX_hatady_notification_media_session', '"hatady_notification" ("mediaSessionId") WHERE "mediaSessionId" IS NOT NULL');
	}

	async down(queryRunner) {
		await dropIndex(queryRunner, 'IDX_hatady_notification_media_session');
		await dropIndex(queryRunner, 'IDX_hatady_notification_commentId');
		await dropIndex(queryRunner, 'IDX_hatady_notification_logId');
		await dropIndex(queryRunner, 'IDX_hatady_media_reaction_session');
		await dropIndex(queryRunner, 'IDX_hatask_flower_notice_pending');
	}
}
