/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';
import { dropIndex, ensureIndex } from './js/concurrent-index.js';

// 照合順序が C でない DB では、普通の索引は前方一致の LIKE に使えない。並べ替えはこの索引ではできないので、usernameLower 単独の索引は残す
export class UserUsernameLowerPatternIndex1798000300000 {
	name = 'UserUsernameLowerPatternIndex1798000300000';
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined;

	async up(queryRunner) {
		await ensureIndex(queryRunner, 'IDX_hata_user_usernameLower_pattern', '"user" ("usernameLower" text_pattern_ops)');
	}

	async down(queryRunner) {
		await dropIndex(queryRunner, 'IDX_hata_user_usernameLower_pattern');
	}
}
