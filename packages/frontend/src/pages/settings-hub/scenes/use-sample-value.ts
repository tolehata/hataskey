/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { inject } from 'vue';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';

/** 見本で使う設定の値。まだ反映していない変更も重なる。computed かテンプレートの中で読む */
export function useSampleValue(): <T>(key: string) => T {
	const changer = inject(settingChangerKey)!;
	return key => changer.valueOf(settingDefs.get(key)!);
}
