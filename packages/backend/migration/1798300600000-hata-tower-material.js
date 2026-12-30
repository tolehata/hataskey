/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataTowerMaterial1798300600000 {
	name = 'HataTowerMaterial1798300600000';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hata_tower_material" (
			"id" character varying(32) NOT NULL,
			"userId" character varying(32) NOT NULL,
			"title" character varying(30) NOT NULL,
			"sourceFileId" character varying(32),
			"imageFileId" character varying(32),
			"shape" jsonb NOT NULL,
			"status" character varying(16) NOT NULL DEFAULT 'public',
			"reportCount" integer NOT NULL DEFAULT 0,
			CONSTRAINT "PK_hata_tower_material" PRIMARY KEY ("id"),
			CONSTRAINT "FK_hata_tower_material_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
			CONSTRAINT "FK_hata_tower_material_source" FOREIGN KEY ("sourceFileId") REFERENCES "drive_file"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
			CONSTRAINT "FK_hata_tower_material_image" FOREIGN KEY ("imageFileId") REFERENCES "drive_file"("id") ON DELETE SET NULL ON UPDATE NO ACTION
		)`);
		await queryRunner.query('CREATE INDEX "IDX_hata_tower_material_user" ON "hata_tower_material" ("userId")');
		await queryRunner.query('CREATE INDEX "IDX_hata_tower_material_source" ON "hata_tower_material" ("sourceFileId")');
		await queryRunner.query('CREATE INDEX "IDX_hata_tower_material_image" ON "hata_tower_material" ("imageFileId")');
		await queryRunner.query(`CREATE TABLE "hata_tower_material_report" (
			"materialId" character varying(32) NOT NULL,
			"userId" character varying(32) NOT NULL,
			"reason" character varying(500) NOT NULL,
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			CONSTRAINT "PK_hata_tower_material_report" PRIMARY KEY ("materialId", "userId"),
			CONSTRAINT "FK_hata_tower_material_report_material" FOREIGN KEY ("materialId") REFERENCES "hata_tower_material"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
			CONSTRAINT "FK_hata_tower_material_report_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
		)`);
		await queryRunner.query('CREATE INDEX "IDX_hata_tower_material_report_user" ON "hata_tower_material_report" ("userId")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "hata_tower_material_report"');
		await queryRunner.query('DROP TABLE "hata_tower_material"');
	}
}
