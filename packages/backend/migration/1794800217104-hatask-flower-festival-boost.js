/* SPDX-License-Identifier: AGPL-3.0-only */
export class HataskFlowerFestivalBoost1794800217104 {
	name = 'HataskFlowerFestivalBoost1794800217104';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "hatask_flower_festival" ADD COLUMN "boost" jsonb');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "hatask_flower_festival" DROP COLUMN "boost"');
	}
}
