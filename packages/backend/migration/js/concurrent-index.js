/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './migration-config.js';

// migration:revert は旗があってもトランザクションで包む。その中では CONCURRENTLY を使えないので、実際の状態も見る
function concurrently(queryRunner) {
	return isConcurrentIndexMigrationEnabled() && !queryRunner.isTransactionActive ? 'CONCURRENTLY ' : '';
}

/**
 * 索引が無ければ作る。CONCURRENTLY の途中の失敗で残った無効な索引は、消してから作り直す
 * @param definition CREATE INDEX の ON より後ろ
 */
export async function ensureIndex(queryRunner, name, definition) {
	const [existing] = await queryRunner.query('SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass($1)', [`"${name}"`]);
	if (existing?.indisvalid === true) return;
	if (existing) await dropIndex(queryRunner, name);
	await queryRunner.query(`CREATE INDEX ${concurrently(queryRunner)}"${name}" ON ${definition}`);
}

export async function dropIndex(queryRunner, name) {
	await queryRunner.query(`DROP INDEX ${concurrently(queryRunner)}IF EXISTS "${name}"`);
}
