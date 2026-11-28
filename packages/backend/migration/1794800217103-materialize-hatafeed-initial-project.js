/* SPDX-License-Identifier: AGPL-3.0-only */
export class MaterializeHatafeedInitialProject1794800217103 {
	name = 'MaterializeHatafeedInitialProject1794800217103';

	async up(queryRunner) {
		await queryRunner.query(`
			CREATE FUNCTION hatafeed_seed_initial_project(root_user_id varchar) RETURNS void LANGUAGE sql AS $$
				INSERT INTO "feedback_project" ("id", "createdAt", "updatedAt", "ownerId", "name", "isOfficial")
				SELECT replace(gen_random_uuid()::text, '-', ''), now(), now(), root_user_id, 'Hataskey', TRUE
				WHERE root_user_id IS NOT NULL AND NOT EXISTS (
					SELECT 1 FROM "feedback_project" WHERE "isOfficial" = TRUE
				);

				UPDATE "feedback_issue" AS issue SET "projectId" = initial."id"
				FROM (SELECT "id" FROM "feedback_project" WHERE "isOfficial" = TRUE ORDER BY "id" DESC LIMIT 1) AS initial
				WHERE issue."projectId" IS NULL;
			$$
		`);
		// On a fresh database the root account is created after migrations run.
		// Only provisioning the root seeds the project, so deleting it never triggers a new seed.
		await queryRunner.query(`
			CREATE FUNCTION hatafeed_seed_on_root_setup() RETURNS trigger LANGUAGE plpgsql AS $$
			BEGIN
				PERFORM hatafeed_seed_initial_project(NEW."rootUserId");
				RETURN NEW;
			END;
			$$
		`);
		await queryRunner.query(`
			CREATE TRIGGER hatafeed_seed_on_root_setup
			AFTER UPDATE OF "rootUserId" ON "meta"
			FOR EACH ROW WHEN (OLD."rootUserId" IS NULL AND NEW."rootUserId" IS NOT NULL)
			EXECUTE FUNCTION hatafeed_seed_on_root_setup()
		`);
		// Existing rows may wait for root setup. New writes must have a project.
		await queryRunner.query('ALTER TABLE "feedback_issue" ADD CONSTRAINT "CHK_feedback_issue_project_required" CHECK ("projectId" IS NOT NULL) NOT VALID');
		await queryRunner.query(`
			SELECT hatafeed_seed_initial_project((SELECT "rootUserId" FROM "meta" ORDER BY "id" DESC LIMIT 1))
		`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TRIGGER hatafeed_seed_on_root_setup ON "meta"');
		await queryRunner.query('DROP FUNCTION hatafeed_seed_on_root_setup()');
		await queryRunner.query('DROP FUNCTION hatafeed_seed_initial_project(varchar)');
		await queryRunner.query('ALTER TABLE "feedback_issue" DROP CONSTRAINT "CHK_feedback_issue_project_required"');
		// The old null alias cannot enforce a project's suspension.
		await queryRunner.query(`
			UPDATE "feedback_issue" AS issue SET "projectId" = NULL
			FROM (SELECT "id", "suspended" FROM "feedback_project" WHERE "isOfficial" = TRUE ORDER BY "id" DESC LIMIT 1) AS initial
			WHERE issue."projectId" = initial."id" AND initial."suspended" = FALSE
		`);
	}
}
