/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の「今日の窓」（カルーセル）の設定。既定値は src/core/hatagoes-carousel.ts で補う。
export class HatagoesCarousel1794800217102 {
	name = 'HatagoesCarousel1794800217102';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "hatagoesCarousel" jsonb NOT NULL DEFAULT '{}'`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "hatagoesCarousel"`);
	}
}
