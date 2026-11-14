/* SPDX-License-Identifier: AGPL-3.0-only */
export class FeedbackEmojiTerms1793836800000 {
	name = 'FeedbackEmojiTerms1793836800000';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "meta" ADD "emojiRequestTermsUrl" character varying(1024)');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" ADD "termsRequired" boolean');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" ADD "termsUrl" character varying(1024)');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" ADD "termsAcceptedAt" TIMESTAMP WITH TIME ZONE');
		await queryRunner.query('ALTER TABLE "feedback_emoji_change_request" ADD "termsRequired" boolean');
		await queryRunner.query('ALTER TABLE "feedback_emoji_change_request" ADD "termsUrl" character varying(1024)');
		await queryRunner.query('ALTER TABLE "feedback_emoji_change_request" ADD "termsAcceptedAt" TIMESTAMP WITH TIME ZONE');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "feedback_emoji_change_request" DROP COLUMN "termsAcceptedAt"');
		await queryRunner.query('ALTER TABLE "feedback_emoji_change_request" DROP COLUMN "termsUrl"');
		await queryRunner.query('ALTER TABLE "feedback_emoji_change_request" DROP COLUMN "termsRequired"');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" DROP COLUMN "termsAcceptedAt"');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" DROP COLUMN "termsUrl"');
		await queryRunner.query('ALTER TABLE "feedback_emoji_request" DROP COLUMN "termsRequired"');
		await queryRunner.query('ALTER TABLE "meta" DROP COLUMN "emojiRequestTermsUrl"');
	}
}
