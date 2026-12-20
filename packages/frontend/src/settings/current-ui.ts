/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { UiId } from './types.js';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { activeUi } from '@/utility/active-ui.js';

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

const uiNames: Readonly<Record<UiId, string>> = {
	simple: 'Hataskey UI',
	s: 'Hataskey UI S',
	c: 'Hataskey UI C',
	v: 'Hataskey UI V',
	misskey: 'Misskey UI',
};

/** 画面に並べる順 */
export const allUis = Object.keys(uiNames) as readonly UiId[];

export function uiName(id: UiId): string {
	return uiNames[id];
}

/** 自分が使える UI か。UI C は、ロールで使えないことがある */
export function isUiAvailable(id: UiId): boolean {
	return id !== 'c' || $i?.policies.canUseUiC === true;
}
