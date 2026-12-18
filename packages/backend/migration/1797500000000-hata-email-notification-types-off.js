/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 通知のメールの受け取る種類を、既定ですべてオフから始める。
 * Misskey の 1613155914446-emailNotificationTypes.js の既定（follow など 3 つ）を空の配列に変える。
 * 通知のメールはまだ送っていないので、保存されている値を消しても困る人はいない。
 */
export class HataEmailNotificationTypesOff1797500000000 {
	name = 'HataEmailNotificationTypesOff1797500000000'

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "user_profile" ALTER COLUMN "emailNotificationTypes" SET DEFAULT '[]'`);
		await queryRunner.query(`UPDATE "user_profile" SET "emailNotificationTypes" = '[]'`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "user_profile" ALTER COLUMN "emailNotificationTypes" SET DEFAULT '["follow","receiveFollowRequest","groupInvited"]'`);
	}
}
