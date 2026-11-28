/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HataskRsvpReminderCursor1795564800000 {
	name = 'HataskRsvpReminderCursor1795564800000';

	async up(queryRunner) {
		// 参加と答えた、これからの共有予定がある人。最初の配信で次の時刻を計算し、過ぎた通知は届けない。
		await queryRunner.query(`INSERT INTO "hatask_reminder_cursor" ("userId", "kind", "nextFireAt", "processedUntil")
			SELECT DISTINCT r."userId", 'rsvp', now(), now()
			FROM "hatask_rsvp" r JOIN "hatask_event" ev ON ev."id" = r."eventId" JOIN "user" u ON u."id" = r."userId"
			WHERE r."status" = 'going' AND ev."userId" <> r."userId" AND u."host" IS NULL
				AND ev."date" >= to_char(now() - interval '2 days', 'YYYY-MM-DD')`);
	}

	async down(queryRunner) {
		await queryRunner.query(`DELETE FROM "hatask_reminder_cursor" WHERE "kind" = 'rsvp'`);
	}
}
