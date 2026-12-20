/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 宴のクールタイムの起点として、最後に宴を始めた時刻を利用者ごとに残す。
 * utage_session はノートの削除で一緒に消えるため、プロフィールの側に置く。
 */
export class UtageCooldown1797600000000 {
	name = 'UtageCooldown1797600000000'

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "user_profile" ADD "lastUtageStartedAt" TIMESTAMP WITH TIME ZONE');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "user_profile" DROP COLUMN "lastUtageStartedAt"');
	}
}
