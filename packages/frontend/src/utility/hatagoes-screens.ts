/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// HataGoes で開ける画面を、その人のロールで絞る。HataGoes（pages/hatagoes.vue）と新しい設定画面（＋メニュー・ナビの候補）が同じ判定を使う。
// 出し入れの目安で、開いた先はそれぞれの画面が自分で確かめる

import type * as Misskey from 'cherrypick-js';
import { HATAGOES_CATALOG, isHatagoesVisibleScreen } from './hatagoes-catalog.js';
import type { HatagoesCatalogEntry } from './hatagoes-catalog.js';
import { hataskRecapScreenVisible } from './hatask-recap-status.js';

type Me = Pick<Misskey.entities.MeDetailed, 'isAdmin' | 'isModerator' | 'policies'>;

const policy = (i: Me | null | undefined, key: string): unknown => (i?.policies as Record<string, unknown> | undefined)?.[key];

/** HataFeed を開けるか（管理者・モデレーターと、ロールで許された人） */
export function canAccessHatagoesFeed(i: Me | null | undefined): boolean {
	return !!i && (i.isAdmin || i.isModerator || policy(i, 'canAccessHataFeed') === true);
}

/** その人が HataGoes で開ける画面。recapVisible は Recap のタイルを出すか（期間中か。computed の中で呼べば、変わると出し入れする） */
export function hatagoesScreensFor(i: Me | null | undefined, recapVisible: () => boolean = hataskRecapScreenVisible): HatagoesCatalogEntry[] {
	return HATAGOES_CATALOG.filter((screen: HatagoesCatalogEntry) => {
		if (!isHatagoesVisibleScreen(screen)) return false;
		if (screen.app === 'hatafeed' && !canAccessHatagoesFeed(i)) return false;
		if (screen.access === 'admin') return !!i?.isAdmin;
		if (screen.access === 'moderator' || screen.access === 'hatafeedStaff') return !!(i?.isAdmin || i?.isModerator);
		if (screen.access === 'canUseHatabo') return policy(i, 'canUseHatabo') === true;
		if (screen.access === 'canUseMascot') return policy(i, 'canUseMascot') !== false;
		if (screen.access === 'hataskRecap') return recapVisible();
		return true;
	});
}
