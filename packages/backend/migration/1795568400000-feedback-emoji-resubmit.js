/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataFeed の絵文字申請の「修正して再申請」。元の申請を指す列（1件につき1回まで）。
export class FeedbackEmojiResubmit1795568400000 {
	name = 'FeedbackEmojiResubmit1795568400000';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" ADD "resubmitOfId" character varying(32)');
		await queryRunner.query('COMMENT ON COLUMN "feedback_emoji_request"."resubmitOfId" IS \'The original request this request resubmits (does not use the weekly quota).\'');
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_feedback_emoji_request_resubmit" ON "feedback_emoji_request" ("resubmitOfId")');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" ADD CONSTRAINT "FK_feedback_emoji_request_resubmit" FOREIGN KEY ("resubmitOfId") REFERENCES "feedback_emoji_request"("id") ON DELETE SET NULL ON UPDATE NO ACTION');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" DROP CONSTRAINT "FK_feedback_emoji_request_resubmit"');
		await queryRunner.query('DROP INDEX "IDX_feedback_emoji_request_resubmit"');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" DROP COLUMN "resubmitOfId"');
	}
}
