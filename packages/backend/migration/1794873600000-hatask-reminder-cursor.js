/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataskReminderCursor1794873600000 {
	name = 'HataskReminderCursor1794873600000';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hatask_reminder_cursor" (
			"userId" varchar(32) NOT NULL,
			"kind" varchar(8) NOT NULL,
			"nextFireAt" timestamptz,
			"processedUntil" timestamptz NOT NULL,
			"failureCount" integer NOT NULL DEFAULT 0,
			PRIMARY KEY ("userId", "kind"),
			CONSTRAINT "FK_9bfc7d43ce8b48c0d5d74e06a6b" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
		)`);
		await queryRunner.query('CREATE INDEX "IDX_HATASK_REMINDER_CURSOR_DUE" ON "hatask_reminder_cursor" ("nextFireAt") WHERE "nextFireAt" IS NOT NULL');
		// 予定を持つ人は、最初の配信で次の時刻を計算する。過ぎた通知は届かない。
		// ToDo の通知は初期オフなので、設定を変えたときに行を作る。
		await queryRunner.query(`INSERT INTO "hatask_reminder_cursor" ("userId", "kind", "nextFireAt", "processedUntil")
			SELECT DISTINCT r."userId", 'event', now(), now()
			FROM "registry_item" r JOIN "user" u ON u."id" = r."userId"
			WHERE r."domain" IS NULL AND r."scope" = ARRAY['client', 'hatask']::varchar[] AND r."key" = 'events' AND u."host" IS NULL`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "hatask_reminder_cursor"');
	}
}
