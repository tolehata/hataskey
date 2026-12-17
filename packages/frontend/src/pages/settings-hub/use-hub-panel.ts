/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Router } from '@/router.js';
import { mainRouter } from '@/router.js';

type Trail = {
	/** 最後に行から開いたパネルと、その 1 つ前のページ */
	opened: { panel: string; page: string } | null;
	/** 履歴の今と 1 つ前が、どちらもこのページ */
	doubled: string | null;
};

// 設定の画面は作り直されることがあるので、ルーターに持たせる
const trails = new WeakMap<Router, Trail>();

function trailOf(router: Router): Trail {
	const known = trails.get(router);
	if (known != null) return known;
	const trail: Trail = { opened: null, doubled: null };
	trails.set(router, trail);
	router.addListener('push', ({ fullPath }) => {
		// ほかの所から同じパネルに来たら、1 つ前はページではない
		if (trail.opened?.panel === fullPath) trail.opened = null;
		trail.doubled = null;
	});
	router.addListener('replace', () => { trail.doubled = null; });
	return trail;
}

/** パネルの開閉。閉じるときは、行から開いたなら履歴を戻り、URL を直接開いたならページに置き換える */
export function useHubPanel(router: Router) {
	const trail = trailOf(router);

	function open(panel: string): void {
		const page = router.getCurrentFullPath();
		if (trail.doubled === page) router.replaceByPath(panel);
		else router.pushByPath(panel, 'forcePage');
		trail.opened = { panel, page };
	}

	function close(page: string): void {
		const opened = trail.opened;
		if (opened == null || opened.panel !== router.getCurrentFullPath()) {
			router.replaceByPath(page);
		} else if (router === mainRouter) {
			window.history.back();
		} else {
			// ウィンドウの履歴には外から触れない。ページを 2 つ重ねておき、次に開くときに 1 つを使う
			router.replaceByPath(opened.page);
			trail.doubled = opened.page;
		}
	}

	return { open, close };
}
