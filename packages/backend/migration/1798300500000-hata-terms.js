/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataTerms1798300500000 {
	name = 'HataTerms1798300500000';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hata_terms_revision" (
			"kind" character varying(32) NOT NULL,
			"revision" integer NOT NULL,
			"body" character varying(5000),
			"editorId" character varying(32),
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"reconsent" boolean NOT NULL,
			CONSTRAINT "PK_hata_terms_revision" PRIMARY KEY ("kind", "revision"),
			CONSTRAINT "FK_hata_terms_revision_editor" FOREIGN KEY ("editorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION
		)`);
		await queryRunner.query(`CREATE TABLE "hata_consent_record" (
			"id" character varying(32) NOT NULL,
			"userId" character varying(32) NOT NULL,
			"kind" character varying(32) NOT NULL,
			"revision" integer NOT NULL,
			"agreedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			CONSTRAINT "PK_hata_consent_record" PRIMARY KEY ("id"),
			CONSTRAINT "FK_hata_consent_record_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
		)`);
		await queryRunner.query('CREATE INDEX "IDX_hata_consent_record_user" ON "hata_consent_record" ("userId")');
		await queryRunner.query('ALTER TABLE "user_profile" ADD "hataConsentNoteCharmVersion" integer');
		await queryRunner.query('ALTER TABLE "user_profile" ADD "hataConsentTowerMaterial" boolean NOT NULL DEFAULT false');
		await queryRunner.query('ALTER TABLE "user_profile" ADD "hataConsentTowerMaterialDate" TIMESTAMP WITH TIME ZONE');
		await queryRunner.query('ALTER TABLE "user_profile" ADD "hataConsentTowerMaterialVersion" integer');
		// これまでのチャームの同意は、初期の文章（版 0）への同意として履歴にも残す
		await queryRunner.query('UPDATE "user_profile" SET "hataConsentNoteCharmVersion" = 0 WHERE "hataConsentNoteCharm"');
		await queryRunner.query(`INSERT INTO "hata_consent_record" ("id", "userId", "kind", "revision", "agreedAt")
			SELECT "userId", "userId", 'noteCharm', 0, "hataConsentNoteCharmDate" FROM "user_profile"
			WHERE "hataConsentNoteCharm" AND "hataConsentNoteCharmDate" IS NOT NULL`);
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "user_profile" DROP COLUMN "hataConsentTowerMaterialVersion"');
		await queryRunner.query('ALTER TABLE "user_profile" DROP COLUMN "hataConsentTowerMaterialDate"');
		await queryRunner.query('ALTER TABLE "user_profile" DROP COLUMN "hataConsentTowerMaterial"');
		await queryRunner.query('ALTER TABLE "user_profile" DROP COLUMN "hataConsentNoteCharmVersion"');
		await queryRunner.query('DROP TABLE "hata_consent_record"');
		await queryRunner.query('DROP TABLE "hata_terms_revision"');
	}
}
