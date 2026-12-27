/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 2 要素認証の登録に使う一時の秘密は、これまで使ったあとも残っていた。
// 2 要素認証が無効の人の分と、本物の秘密と同じ物（登録を終えた分）を消す。
// 登録の途中だった人は、設定の画面で始めからやり直しになる
export class ClearUsedTwoFactorTempSecret1798300100000 {
	name = 'ClearUsedTwoFactorTempSecret1798300100000';

	async up(queryRunner) {
		await queryRunner.query(`
			UPDATE "user_profile"
			SET "twoFactorTempSecret" = NULL
			WHERE "twoFactorTempSecret" IS NOT NULL
				AND ("twoFactorEnabled" = FALSE OR "twoFactorTempSecret" = "twoFactorSecret")
		`);
	}

	async down() {
		// 消した秘密は戻せない。残っている必要も無い
	}
}
