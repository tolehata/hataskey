/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ノート検索（sqlLike）の LOWER(text) LIKE は、式の統計が無いと当たる件数を大きく見誤り、よくある語ほど遅い計画になる。
// 索引ではないので投稿は重くならず、どちらの文もノートの読み書きを止めない
export class NoteLowerTextStatistics1798000000000 {
	name = 'NoteLowerTextStatistics1798000000000';

	async up(queryRunner) {
		await queryRunner.query(`CREATE STATISTICS IF NOT EXISTS "STAT_hata_note_lower_text" ON (LOWER("text")) FROM "note"`);
		await queryRunner.query(`ANALYZE "note"`);
	}

	async down(queryRunner) {
		await queryRunner.query(`DROP STATISTICS IF EXISTS "STAT_hata_note_lower_text"`);
	}
}
