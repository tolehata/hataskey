/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataUiC1797292800000 {
	name = 'HataUiC1797292800000';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "user_profile"
			ADD COLUMN "hataConsentHataboDate" timestamptz,
			ADD COLUMN "hataConsentHataboVersion" varchar(32)`);
		await queryRunner.query(`CREATE TABLE "hata_ui_c_layout" (
			"userId" varchar(32) PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
			"revision" integer NOT NULL,
			"layout" jsonb NOT NULL
		)`);

		const turn = `
			"id" varchar(32) PRIMARY KEY,
			"userId" varchar(32) NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
			"requestId" uuid NOT NULL,
			"createdAt" timestamptz NOT NULL,
			"message" text NOT NULL,
			"answer" text NOT NULL DEFAULT '',
			"elapsedMs" integer NOT NULL DEFAULT 0,
			"status" varchar(16) NOT NULL DEFAULT 'pending'`;
		await queryRunner.query(`CREATE TABLE "hatabo_history" (${turn})`);
		await queryRunner.query('CREATE INDEX "IDX_hatabo_history_owner" ON "hatabo_history" ("userId", "id")');
		await queryRunner.query('CREATE INDEX "IDX_hatabo_history_expires" ON "hatabo_history" ("createdAt")');
		await queryRunner.query(`CREATE TABLE "hatabo_log" (${turn},
			"charged" boolean NOT NULL,
			"chainId" varchar(32) NOT NULL,
			"previousId" varchar(32),
			"receipts" jsonb NOT NULL DEFAULT '[]'
		)`);
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_hatabo_log_request" ON "hatabo_log" ("userId", "requestId")');
		await queryRunner.query('CREATE INDEX "IDX_hatabo_log_chain" ON "hatabo_log" ("userId", "chainId", "id")');
		await queryRunner.query('CREATE INDEX "IDX_hatabo_log_quota" ON "hatabo_log" ("userId", "createdAt")');
		await queryRunner.query('CREATE INDEX "IDX_hatabo_log_owner" ON "hatabo_log" ("userId", "id")');
		await queryRunner.query(`CREATE TABLE "hatabo_review" (
			"id" varchar(32) PRIMARY KEY,
			"userId" varchar(32) NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
			"reviewerId" varchar(32) NOT NULL,
			"createdAt" timestamptz NOT NULL,
			"reason" varchar(32) NOT NULL,
			"untilId" varchar(32)
		)`);
		await queryRunner.query('CREATE INDEX "IDX_hatabo_review_owner" ON "hatabo_review" ("userId", "id")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "hatabo_review", "hatabo_history", "hatabo_log", "hata_ui_c_layout"');
		await queryRunner.query('ALTER TABLE "user_profile" DROP COLUMN "hataConsentHataboDate", DROP COLUMN "hataConsentHataboVersion"');
	}
}
