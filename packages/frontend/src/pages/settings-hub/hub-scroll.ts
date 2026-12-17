/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { hubPageAt, hubPanelAt, isHubPath } from './hub-route.js';
import type { Router } from '@/router.js';
import type { SettingPage } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';

// 設定の外へ出て戻ると、RouterView は戻り先の URL ごとに画面の実体を作り直すことがある。位置は実体ではなくルーターに持たせる
const positionsOf = new WeakMap<Router, Map<string, number>>();

const keyOf = (page: SettingPage | null, panel: SettingDef | null) => `${page?.path ?? ''}?${panel?.key ?? ''}`;
const keyAt = (fullPath: string) => keyOf(hubPageAt(fullPath), hubPanelAt(fullPath));

/** ページとパネルごとの、本文のスクロールの位置 */
export function hubScroll(router: Router) {
	let positions = positionsOf.get(router);
	if (positions == null) {
		const created = positions = new Map();
		positionsOf.set(router, created);
		// 戻る（replace）ではなく進んだときは、先頭から見せる。画面の実体が無い間の移りも見るので、ルーターと同じだけ残す
		router.addListener('push', ({ fullPath }) => {
			if (isHubPath(fullPath)) created.delete(keyAt(fullPath));
		});
	}
	const saved = positions;
	return {
		/** redirect を通ると離れる前の URL が残らないので、見ていたページで覚える */
		save: (page: SettingPage | null, panel: SettingDef | null, top: number) => { saved.set(keyOf(page, panel), top); },
		/** 見ていたことが無いか、進んで来たページなら undefined */
		read: (fullPath: string) => saved.get(keyAt(fullPath)),
	};
}
