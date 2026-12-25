/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 旗鯖fork: CherryPick の「ノートのイベント」と「ユーザーグループ」を廃止し、表と列を消す。
 * - ノート・下書き・編集の履歴は、行も本文も残す。消えるのは、付いていたイベント（題名・日時・詳細）だけ。
 * - 対象が「グループ」のアンテナは、行ごと消す。別の対象に変えると、予期しないノートを集めてしまうため。
 * - messaging_message（今のチャットになる前の古い表。entity は無い）は、user_group への外部キーだけを外す。
 *   外部キーが残ったままグループを消すと、グループ宛ての行が連鎖して消えるので、必ず先に外す。行と groupId の値は残す。
 */
export class DropNoteEventUserGroup1797900000000 {
	name = 'DropNoteEventUserGroup1797900000000';

	async up(queryRunner) {
		// アンテナ
		await queryRunner.query(`DELETE FROM "antenna" WHERE "src"::"text" = 'group'`);
		await queryRunner.query(`ALTER TABLE "antenna" DROP CONSTRAINT IF EXISTS "FK_ccbf5a8c0be4511133dcc50ddeb"`);
		await queryRunner.query(`ALTER TABLE "antenna" DROP COLUMN IF EXISTS "userGroupJoiningId"`);
		await queryRunner.query(`ALTER TYPE "public"."antenna_src_enum" RENAME TO "antenna_src_enum_old"`);
		await queryRunner.query(`CREATE TYPE "public"."antenna_src_enum" AS ENUM('home', 'all', 'users', 'list', 'users_blacklist')`);
		await queryRunner.query(`ALTER TABLE "antenna" ALTER COLUMN "src" TYPE "public"."antenna_src_enum" USING "src"::"text"::"public"."antenna_src_enum"`);
		await queryRunner.query(`DROP TYPE "public"."antenna_src_enum_old"`);

		// グループ（参照している側から消す）
		await queryRunner.query(`ALTER TABLE IF EXISTS "messaging_message" DROP CONSTRAINT IF EXISTS "FK_2c4be03b446884f9e9c502135be"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "user_group_invite"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "user_group_invitation"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "user_group_joining"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "user_group"`);

		// ノートのイベント
		await queryRunner.query(`DROP TABLE IF EXISTS "event"`);
		await queryRunner.query(`DROP TYPE IF EXISTS "public"."event_notevisibility_enum"`);
		await queryRunner.query(`ALTER TABLE "note" DROP COLUMN IF EXISTS "hasEvent"`);
		await queryRunner.query(`ALTER TABLE "note_draft" DROP COLUMN IF EXISTS "hasEvent", DROP COLUMN IF EXISTS "eventStart", DROP COLUMN IF EXISTS "eventEnd", DROP COLUMN IF EXISTS "eventTitle", DROP COLUMN IF EXISTS "eventMetadata"`);
		await queryRunner.query(`ALTER TABLE "note_history" DROP COLUMN IF EXISTS "event"`);

		// 設定に残った、廃止した通知の種類とロールのポリシー
		await queryRunner.query(`UPDATE "user_profile" SET "notificationRecieveConfig" = "notificationRecieveConfig" - 'groupInvited' WHERE "notificationRecieveConfig" ? 'groupInvited'`);
		await queryRunner.query(`UPDATE "user_profile" SET "emailNotificationTypes" = "emailNotificationTypes" - 'groupInvited' WHERE "emailNotificationTypes" ? 'groupInvited'`);
		await queryRunner.query(`UPDATE "role" SET "policies" = "policies" - 'emailNotifyGroupInvited' WHERE "policies" ? 'emailNotifyGroupInvited'`);
		await queryRunner.query(`UPDATE "meta" SET "policies" = "policies" - 'emailNotifyGroupInvited' WHERE "policies" ? 'emailNotifyGroupInvited'`);
	}

	/**
	 * 表と列の形だけを戻す。イベント・グループ・招待・対象が「グループ」のアンテナ・設定の値は戻らない。
	 */
	async down(queryRunner) {
		// ノートのイベント
		await queryRunner.query(`ALTER TABLE "note_history" ADD "event" jsonb`);
		await queryRunner.query(`ALTER TABLE "note_draft" ADD "hasEvent" boolean DEFAULT false, ADD "eventStart" TIMESTAMP WITH TIME ZONE, ADD "eventEnd" TIMESTAMP WITH TIME ZONE, ADD "eventTitle" character varying(128), ADD "eventMetadata" jsonb DEFAULT '{}'`);
		await queryRunner.query(`ALTER TABLE "note" ADD "hasEvent" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`CREATE TYPE "public"."event_notevisibility_enum" AS ENUM('public', 'home', 'followers', 'specified')`);
		await queryRunner.query(`CREATE TABLE "event" ("noteId" character varying(32) NOT NULL, "start" TIMESTAMP WITH TIME ZONE NOT NULL, "end" TIMESTAMP WITH TIME ZONE, "title" character varying(128) NOT NULL, "metadata" jsonb NOT NULL DEFAULT '{}', "noteVisibility" "public"."event_notevisibility_enum" NOT NULL, "userId" character varying(32) NOT NULL, "userHost" character varying(128), CONSTRAINT "PK_2b481f231cd035e84390072bf7b" PRIMARY KEY ("noteId"))`);
		await queryRunner.query(`CREATE INDEX "IDX_785ee5fc1ea38a1b9b38ff88e5" ON "event" ("start")`);
		await queryRunner.query(`CREATE INDEX "IDX_01cd2b829e0263917bf570cb67" ON "event" ("userId")`);
		await queryRunner.query(`CREATE INDEX "IDX_f6ba57dff679ccbcfe004698ec" ON "event" ("userHost")`);
		await queryRunner.query(`ALTER TABLE "event" ADD CONSTRAINT "FK_2b481f231cd035e84390072bf7b" FOREIGN KEY ("noteId") REFERENCES "note"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

		// グループ
		await queryRunner.query(`CREATE TABLE "user_group" ("id" character varying(32) NOT NULL, "name" character varying(256) NOT NULL, "userId" character varying(32) NOT NULL, "isPrivate" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_3c29fba6fe013ec8724378ce7c9" PRIMARY KEY ("id"))`);
		await queryRunner.query(`CREATE INDEX "IDX_3d6b372788ab01be58853003c9" ON "user_group" ("userId")`);
		await queryRunner.query(`ALTER TABLE "user_group" ADD CONSTRAINT "FK_3d6b372788ab01be58853003c93" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

		await queryRunner.query(`CREATE TABLE "user_group_joining" ("id" character varying(32) NOT NULL, "userId" character varying(32) NOT NULL, "userGroupId" character varying(32) NOT NULL, CONSTRAINT "PK_15f2425885253c5507e1599cfe7" PRIMARY KEY ("id"))`);
		await queryRunner.query(`CREATE INDEX "IDX_f3a1b4bd0c7cabba958a0c0b23" ON "user_group_joining" ("userId")`);
		await queryRunner.query(`CREATE INDEX "IDX_67dc758bc0566985d1b3d39986" ON "user_group_joining" ("userGroupId")`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_d9ecaed8c6dc43f3592c229282" ON "user_group_joining" ("userId", "userGroupId")`);
		await queryRunner.query(`ALTER TABLE "user_group_joining" ADD CONSTRAINT "FK_f3a1b4bd0c7cabba958a0c0b231" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "user_group_joining" ADD CONSTRAINT "FK_67dc758bc0566985d1b3d399865" FOREIGN KEY ("userGroupId") REFERENCES "user_group"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

		await queryRunner.query(`CREATE TABLE "user_group_invitation" ("id" character varying(32) NOT NULL, "userId" character varying(32) NOT NULL, "userGroupId" character varying(32) NOT NULL, CONSTRAINT "PK_160c63ec02bf23f6a5c5e8140d6" PRIMARY KEY ("id"))`);
		await queryRunner.query(`CREATE INDEX "IDX_bfbc6305547539369fe73eb144" ON "user_group_invitation" ("userId")`);
		await queryRunner.query(`CREATE INDEX "IDX_5cc8c468090e129857e9fecce5" ON "user_group_invitation" ("userGroupId")`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_e9793f65f504e5a31fbaedbf2f" ON "user_group_invitation" ("userId", "userGroupId")`);
		await queryRunner.query(`ALTER TABLE "user_group_invitation" ADD CONSTRAINT "FK_bfbc6305547539369fe73eb144a" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "user_group_invitation" ADD CONSTRAINT "FK_5cc8c468090e129857e9fecce5a" FOREIGN KEY ("userGroupId") REFERENCES "user_group"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

		await queryRunner.query(`CREATE TABLE "user_group_invite" ("id" character varying(32) NOT NULL, "userId" character varying(32) NOT NULL, "userGroupId" character varying(32) NOT NULL, CONSTRAINT "PK_3893884af0d3a5f4d01e7921a97" PRIMARY KEY ("id"))`);
		await queryRunner.query(`CREATE INDEX "IDX_1039988afa3bf991185b277fe0" ON "user_group_invite" ("userId")`);
		await queryRunner.query(`CREATE INDEX "IDX_e10924607d058004304611a436" ON "user_group_invite" ("userGroupId")`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_78787741f9010886796f2320a4" ON "user_group_invite" ("userId", "userGroupId")`);
		await queryRunner.query(`ALTER TABLE "user_group_invite" ADD CONSTRAINT "FK_1039988afa3bf991185b277fe03" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "user_group_invite" ADD CONSTRAINT "FK_e10924607d058004304611a436a" FOREIGN KEY ("userGroupId") REFERENCES "user_group"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

		// グループ宛ての行の groupId は、もう無いグループを指したまま残っている。既にある行は確かめない形（NOT VALID）で付け直す
		await queryRunner.query(`ALTER TABLE IF EXISTS "messaging_message" ADD CONSTRAINT "FK_2c4be03b446884f9e9c502135be" FOREIGN KEY ("groupId") REFERENCES "user_group"("id") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID`);

		// アンテナ
		await queryRunner.query(`ALTER TYPE "public"."antenna_src_enum" RENAME TO "antenna_src_enum_old"`);
		await queryRunner.query(`CREATE TYPE "public"."antenna_src_enum" AS ENUM('home', 'all', 'users', 'list', 'users_blacklist', 'group')`);
		await queryRunner.query(`ALTER TABLE "antenna" ALTER COLUMN "src" TYPE "public"."antenna_src_enum" USING "src"::"text"::"public"."antenna_src_enum"`);
		await queryRunner.query(`DROP TYPE "public"."antenna_src_enum_old"`);
		await queryRunner.query(`ALTER TABLE "antenna" ADD "userGroupJoiningId" character varying(32)`);
		await queryRunner.query(`ALTER TABLE "antenna" ADD CONSTRAINT "FK_ccbf5a8c0be4511133dcc50ddeb" FOREIGN KEY ("userGroupJoiningId") REFERENCES "user_group_joining"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
	}
}
