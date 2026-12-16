/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレントでのログインの連携の表と、meta の有効・無効の列。
 */
export class HataConcrntSignin1797400000000 {
	name = 'HataConcrntSignin1797400000000'

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hata_concrnt_signin" (
			"id" varchar(32) NOT NULL,
			"ccid" varchar(128) NOT NULL,
			"userId" varchar(32),
			"applicationId" varchar(32),
			"name" varchar(128),
			"domain" varchar(256),
			"linkedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"lastUsedAt" TIMESTAMP WITH TIME ZONE,
			CONSTRAINT "PK_hata_concrnt_signin" PRIMARY KEY ("id"),
			CONSTRAINT "CHK_hata_concrnt_signin_owner" CHECK (("userId" IS NULL) <> ("applicationId" IS NULL)),
			CONSTRAINT "FK_hata_concrnt_signin_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE,
			CONSTRAINT "FK_hata_concrnt_signin_application" FOREIGN KEY ("applicationId") REFERENCES "registration_application"("id") ON DELETE CASCADE
		)`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_hata_concrnt_signin_ccid" ON "hata_concrnt_signin" ("ccid")`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_hata_concrnt_signin_user" ON "hata_concrnt_signin" ("userId")`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_hata_concrnt_signin_application" ON "hata_concrnt_signin" ("applicationId")`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "enableConcrntSignin" boolean NOT NULL DEFAULT false`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "enableConcrntSignin"`);
		await queryRunner.query(`DROP INDEX "IDX_hata_concrnt_signin_application"`);
		await queryRunner.query(`DROP INDEX "IDX_hata_concrnt_signin_user"`);
		await queryRunner.query(`DROP INDEX "IDX_hata_concrnt_signin_ccid"`);
		await queryRunner.query(`DROP TABLE "hata_concrnt_signin"`);
	}
}
