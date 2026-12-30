/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataTowerBest1798300400000 {
	name = 'HataTowerBest1798300400000';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hata_tower_best" (
			"userId" character varying(32) NOT NULL,
			"mode" character varying(16) NOT NULL,
			"height" integer NOT NULL,
			"placed" integer NOT NULL,
			"achievedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			CONSTRAINT "PK_hata_tower_best" PRIMARY KEY ("userId", "mode"),
			CONSTRAINT "FK_hata_tower_best_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
		)`);
		await queryRunner.query('CREATE INDEX "IDX_hata_tower_best_ranking" ON "hata_tower_best" ("mode", "height" DESC, "achievedAt")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "hata_tower_best"');
	}
}
