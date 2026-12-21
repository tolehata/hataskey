// SPDX-License-Identifier: AGPL-3.0-only
export class AiUsage1797840000000 {
	name = 'AiUsage1797840000000';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "note" ADD "aiUsage" jsonb');
		await queryRunner.query('ALTER TABLE "note_draft" ADD "aiUsage" jsonb');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "note_draft" DROP COLUMN "aiUsage"');
		await queryRunner.query('ALTER TABLE "note" DROP COLUMN "aiUsage"');
	}
}
