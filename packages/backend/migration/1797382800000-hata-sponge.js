/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataSponge1797382800000 {
	name = 'HataSponge1797382800000';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hata_sponge_work" (
			"id" varchar(32) PRIMARY KEY,
			"authorId" varchar(32) NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
			"createdAt" timestamptz NOT NULL,
			"title" varchar(60) NOT NULL,
			"access" varchar(4) NOT NULL DEFAULT 'view' CHECK ("access" IN ('view','play')),
			"isSensitive" boolean NOT NULL DEFAULT false,
			"status" varchar(10) NOT NULL DEFAULT 'public' CHECK ("status" IN ('public','hidden','withdrawn','deleted')),
			"revision" integer NOT NULL DEFAULT 0,
			"pendingReports" integer NOT NULL DEFAULT 0 CHECK ("pendingReports" BETWEEN 0 AND "revision"),
			"thumbnail" jsonb,
			"frame" jsonb,
			"mold" jsonb,
			CHECK (("thumbnail" IS NOT NULL) = ("status" IN ('public','hidden'))),
			CHECK (("frame" IS NOT NULL) = ("status" IN ('public','hidden'))),
			CHECK (("mold" IS NOT NULL) = ("status" IN ('public','hidden') AND "access" = 'play'))
		)`);
		await queryRunner.query('CREATE INDEX "IDX_sponge_author" ON "hata_sponge_work" ("authorId")');
		await queryRunner.query(`CREATE INDEX "IDX_sponge_public" ON "hata_sponge_work" ("id") WHERE "status" = 'public'`);
		await queryRunner.query('CREATE INDEX "IDX_sponge_pending" ON "hata_sponge_work" ("id") WHERE "pendingReports" > 0');
		await queryRunner.query(`CREATE TABLE "hata_sponge_event" (
			"workId" varchar(32) NOT NULL REFERENCES "hata_sponge_work"("id") ON DELETE CASCADE,
			"revision" integer NOT NULL,
			"actorId" varchar(32) REFERENCES "user"("id") ON DELETE SET NULL,
			"createdAt" timestamptz NOT NULL,
			"action" varchar(8) NOT NULL CHECK ("action" IN ('report','hide','restore','delete','dismiss','withdraw')),
			"reason" varchar(400),
			PRIMARY KEY ("workId", "revision"),
			CHECK (("reason" IS NULL) = ("action" = 'withdraw'))
		)`);
		await queryRunner.query('CREATE INDEX "IDX_sponge_actor" ON "hata_sponge_event" ("actorId")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "hata_sponge_event"');
		await queryRunner.query('DROP TABLE "hata_sponge_work"');
	}
}
