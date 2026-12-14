/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap（1 年のふり返り）の保存の表と、管理者が決める期間の設定。
 * あわせて、花に注いだ時刻を数えられるように hatask_flower_request に createdAt を足す。
 * 今ある行には、このマイグレーションを当てた時刻が入る（注ぎの id は乱数で、時刻を取り出せないため）。
 * 年を決め打ちせず、どの年に更新しても今ある行はどこか 1 つの年に 1 度だけ数える。
 */
export class HataskRecap1797037200000 {
	name = 'HataskRecap1797037200000'

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "hatask_recap" (
			"id" varchar(32) NOT NULL,
			"userId" varchar(32) NOT NULL,
			"year" integer NOT NULL,
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"makeCount" integer NOT NULL DEFAULT 0,
			"data" jsonb NOT NULL,
			CONSTRAINT "PK_hatask_recap" PRIMARY KEY ("id"),
			CONSTRAINT "FK_hatask_recap_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
		)`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_hatask_recap_user_year" ON "hatask_recap" ("userId", "year")`);
		await queryRunner.query(`ALTER TABLE "meta" ADD COLUMN "hataskRecap" jsonb`);
		// 1 段で足す。PostgreSQL は now() をこの時に 1 度だけ求めて、今ある行に入れる
		await queryRunner.query(`ALTER TABLE "hatask_flower_request" ADD COLUMN "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "hatask_flower_request" DROP COLUMN "createdAt"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "hataskRecap"`);
		await queryRunner.query(`DROP INDEX "IDX_hatask_recap_user_year"`);
		await queryRunner.query(`DROP TABLE "hatask_recap"`);
	}
}
