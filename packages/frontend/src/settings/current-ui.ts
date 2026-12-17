/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';
import { activeUi } from '@/utility/active-ui.js';
import type { UiId } from './types.js';

const uiIds: Readonly<Record<string, UiId>> = {
	simple: 'simple',
	hataskey3: 's',
	code: 'c',
	virtual: 'v',
	default: 'misskey',
	deck: 'misskey',
	// 枠だけの UI。タイムラインは Misskey UI と同じ pages/timeline.vue
	zen: 'misskey',
};

/** 今、表示している UI。?ui= の指定とロールの確認を済ませた、起動（boot/main-boot.ts）の結果を見る */
export function currentUiId(): UiId {
	const ui = activeUi ?? miLocalStorage.getItem('ui');
	// 廃止した UI と知らない値は、起動が Hataskey UI にする
	return (ui != null && Object.hasOwn(uiIds, ui)) ? uiIds[ui] : 'simple';
}
