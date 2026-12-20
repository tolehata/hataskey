/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { isHubPath, isPreviousSettingsPath } from './hub-route.js';
import { hasLeaveBlockers, leaveBlockersFor } from './leave-blockers.js';
import type { SettingsSurfaceLeaveGuardRouter } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import type { Router } from '@/router.js';
import { createSettingsSurfaceLeaveGuard } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import { mainRouter } from '@/router.js';
import { serverSaving } from '@/settings/server-stores.js';
import { settleStaged } from '@/settings/settle-staged.js';
import { staged } from '@/settings/staged.js';
import { holdPopstate } from '@/utility/popstate-hold.js';

type NavHook = NonNullable<Router['navHook']>;

/**
 * 離れるときの関門に渡すルーター。関門はブラウザーの「戻る」でも、前からある navHook を呼ぶ。
 * デッキの navHook は、移る代わりにウィンドウを開くので、「戻る」のときは呼ばせない
 */
function guardedRouter(router: Router, catchesBack: () => boolean): SettingsSurfaceLeaveGuardRouter {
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

/**
 * 反映を待つ変更があるまま設定を離れるときに、どうするかを聞く。
 * 出ている間だけ働く。ウィンドウを閉じたときは聞かず、変更はためたまま残る
 */
export function useStagedLeave(router: Router, apply: () => Promise<boolean>) {
	/** 離れると失われるか、結果の分からない変更がある。反映の途中で元の値へ戻すと、数は 0 でも、できたあとに残る */
	const isUnsettled = () => staged.applying.value || staged.size.value > 0;

	/** 止めた移動の行き先。止めたあとに聞くときに、どの作業から離れるかを決める */
	let blockedPath: string | null = null;

	/** 離れてよければ true。テーマの引き継ぎの途中なども、ここで聞く（leave-blockers.ts） */
	async function confirmLeave(): Promise<boolean> {
		const target = blockedPath;
		blockedPath = null;
		for (const blocker of leaveBlockersFor(target)) {
			if (!await blocker.confirm()) return false;
		}
		return settleStaged(apply);
	}

	const catchesBack = () => router === mainRouter && (isUnsettled() || hasLeaveBlockers());
	const leaves = (fullPath: string) => {
		const blocked = (isUnsettled() && (!isHubPath(fullPath) || isPreviousSettingsPath(fullPath))) || leaveBlockersFor(fullPath).length > 0;
		if (blocked) blockedPath = fullPath;
		return blocked;
	};

	const guard = createSettingsSurfaceLeaveGuard({
		router: guardedRouter(router, catchesBack),
		shouldBlockNavigation: leaves,
		shouldWarnBeforeUnload: () => isUnsettled() || serverSaving.value,
		requestDiscard: confirmLeave,
	});

	// 関門が「戻る」を止めるときだけ、先に受け取るルーターを待たせる
	let release: (() => void) | null = null;

	function install(): void {
		release ??= holdPopstate(fullPath => catchesBack() && fullPath !== router.getCurrentFullPath() && leaves(fullPath));
		guard.install();
	}

	function dispose(): void {
		release?.();
		release = null;
		guard.dispose();
	}

	onMounted(install);
	onActivated(install);
	onDeactivated(dispose);
	onBeforeUnmount(dispose);

	return { confirmLeave };
}
