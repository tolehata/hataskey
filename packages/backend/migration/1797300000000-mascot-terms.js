/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class MascotTerms1797300000000 {
	name = 'MascotTerms1797300000000';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "meta" ADD COLUMN "mascotTerms" text');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "meta" DROP COLUMN "mascotTerms"');
	}
}
