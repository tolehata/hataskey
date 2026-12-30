/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingsSurfaceLeaveGuardRouter } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import type { Router } from '@/router.js';

type NavHook = NonNullable<Router['navHook']>;

/**
 * 離れるときの関門に渡すルーター。関門はブラウザーの「戻る」でも、前からある navHook を呼ぶ。
 * デッキの navHook は、移る代わりにウィンドウを開くので、「戻る」のときは呼ばせない
 */
export function guardedRouter(router: Router, catchesBack: () => boolean): SettingsSurfaceLeaveGuardRouter {
	const originals = new WeakMap<NavHook, NavHook>();
	let installed: NavHook | null = null;
	let goingBack = false;
	return {
		get navHook() {
			const hook = router.navHook;
			if (hook == null || hook === installed) return hook;
			const pushOnly: NavHook = (fullPath, flag) => !goingBack && hook(fullPath, flag);
			originals.set(pushOnly, hook);
			return pushOnly;
		},
		set navHook(hook) {
			installed = hook;
			router.navHook = hook == null ? null : originals.get(hook) ?? hook;
		},
		// 関門は「戻る」のときだけこれを読み、アドレスと違えば、続けて navHook を呼ぶ。
		// 止めなくてよいときは、アドレスをそのまま返して外す。ウィンドウの中のルーターも、アドレスと関係が無いので外す
		getCurrentFullPath() {
			if (!catchesBack()) return window.location.pathname + window.location.search + window.location.hash;
			goingBack = true;
			queueMicrotask(() => { goingBack = false; });
			return router.getCurrentFullPath();
		},
		// 聞いたあとのやり直し。デッキがウィンドウで開く物は、聞く前に開いているので、ここへは来ない
		pushByPath: (fullPath, flag) => router.pushByPath(fullPath, flag ?? 'forcePage'),
	};
}
