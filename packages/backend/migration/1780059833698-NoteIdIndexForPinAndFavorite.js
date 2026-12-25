/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 環境変数の名前がここだけ違うと、ormconfig.js のトランザクションの分け方と食い違うので、共通の関数で見る
import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';

export class NoteIdIndexForPinAndFavorite1780059833698 {
	name = 'NoteIdIndexForPinAndFavorite1780059833698';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await this.ensureValidIndex(queryRunner, 'IDX_0e00498f180193423c992bc437', 'note_favorite', 'noteId');
		await this.ensureValidIndex(queryRunner, 'IDX_68881008f7c3588ad7ecae471c', 'user_note_pining', 'noteId');
	}

	async down(queryRunner) {
		// 旗鯖fork: migration:revert は旗があってもトランザクションで包む。その中では CONCURRENTLY を使えない
		const concurrently = isConcurrentIndexMigrationEnabled() && !queryRunner.isTransactionActive ? 'CONCURRENTLY' : '';

		await queryRunner.query(`DROP INDEX ${concurrently} IF EXISTS "public"."IDX_68881008f7c3588ad7ecae471c"`);
		await queryRunner.query(`DROP INDEX ${concurrently} IF EXISTS "public"."IDX_0e00498f180193423c992bc437"`);
	}

	async ensureValidIndex(queryRunner, indexName, tableName, columnName) {
		if (isConcurrentIndexMigrationEnabled()) {
			const hasValidIndex = await queryRunner.query(`SELECT indisvalid FROM pg_index INNER JOIN pg_class ON pg_index.indexrelid = pg_class.oid WHERE pg_class.relname = '${indexName}'`);
			if (hasValidIndex.length === 0 || hasValidIndex[0].indisvalid !== true) {
				await queryRunner.query(`DROP INDEX IF EXISTS "${indexName}"`);
				await queryRunner.query(`CREATE INDEX CONCURRENTLY "${indexName}" ON "${tableName}" ("${columnName}")`);
			}
		} else {
			await queryRunner.query(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${tableName}" ("${columnName}")`);
		}
	}
}
