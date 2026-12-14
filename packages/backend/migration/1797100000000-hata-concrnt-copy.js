/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレへ同時投稿した写しの対応の表。
 */
export class HataConcrntCopy1797100000000 {
	name = 'HataConcrntCopy1797100000000'

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hata_concrnt_copy" (
			"id" varchar(32) NOT NULL,
			"userId" varchar(32) NOT NULL,
			"noteId" varchar(32) NOT NULL,
			"ccid" varchar(128) NOT NULL,
			"domain" varchar(256) NOT NULL,
			"profile" varchar(128) NOT NULL,
			"messageUri" varchar(1024) NOT NULL,
			"mediaUris" varchar(1024) array NOT NULL DEFAULT '{}',
			"state" varchar(32) NOT NULL,
			"noteDeletedAt" TIMESTAMP WITH TIME ZONE,
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			CONSTRAINT "PK_hata_concrnt_copy" PRIMARY KEY ("id"),
			CONSTRAINT "CHK_hata_concrnt_copy_state" CHECK ("state" IN ('sent','delete-requested','kept')),
			CONSTRAINT "FK_hata_concrnt_copy_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
		)`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_hata_concrnt_copy_user_note" ON "hata_concrnt_copy" ("userId", "noteId")`);
		await queryRunner.query(`CREATE INDEX "IDX_hata_concrnt_copy_user_state" ON "hata_concrnt_copy" ("userId", "state")`);
	}

	async down(queryRunner) {
		await queryRunner.query(`DROP INDEX "IDX_hata_concrnt_copy_user_state"`);
		await queryRunner.query(`DROP INDEX "IDX_hata_concrnt_copy_user_note"`);
		await queryRunner.query(`DROP TABLE "hata_concrnt_copy"`);
	}
}
