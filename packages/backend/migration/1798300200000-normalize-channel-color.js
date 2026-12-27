/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// チャンネルの色に、色コードと色の名前のほかは保存できないようにした（endpoints/channels/_shared.ts）。
// それより前に保存された、どちらでもない値を既定の色にする
export class NormalizeChannelColor1798300200000 {
	name = 'NormalizeChannelColor1798300200000';

	async up(queryRunner) {
		await queryRunner.query(`
			UPDATE "channel"
			SET "color" = '#86b300'
			WHERE "color" !~ '^(#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|[a-zA-Z]+)$'
		`);
	}

	async down() {
		// 置き換えた値は色ではないので、戻さない
	}
}
