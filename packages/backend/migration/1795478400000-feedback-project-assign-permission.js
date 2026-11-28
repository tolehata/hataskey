/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataFeed のプロジェクトごとに、イシューの担当者を決められる人（管理者だけ／モデレーター）を選べるようにする。
export class FeedbackProjectAssignPermission1795478400000 {
	name = 'FeedbackProjectAssignPermission1795478400000';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "feedback_project" ADD "assignPermission" character varying(16) NOT NULL DEFAULT \'admin\'');
		await queryRunner.query('COMMENT ON COLUMN "feedback_project"."assignPermission" IS \'Who can assign issue moderators of this project (admin / moderator).\'');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "feedback_project" DROP COLUMN "assignPermission"');
	}
}
