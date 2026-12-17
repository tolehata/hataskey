/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { isHubPath, isPreviousSettingsPath } from './hub-route.js';
import type { SettingsSurfaceLeaveGuardRouter } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import type { Router } from '@/router.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { createSettingsSurfaceLeaveGuard } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import { mainRouter } from '@/router.js';
import { serverSaving } from '@/settings/server-stores.js';
import { staged } from '@/settings/staged.js';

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

	/** 離れてよければ true */
	async function confirmLeave(): Promise<boolean> {
		// もう送っている物は「破棄」できないので、結果を見てから聞く
		if (staged.applying.value) await staged.apply();
		if (staged.size.value === 0) return true;
		const copy = i18n.ts._hata._settingsHub._save;
		const { canceled, result } = await os.actions({
			type: 'warning',
			title: copy.leaveTitle,
			text: copy.leaveText,
			actions: [
				{ value: 'apply', text: copy.apply, primary: true },
				{ value: 'discard', text: copy.discard, danger: true },
				{ value: 'cancel', text: i18n.ts.cancel },
			],
		});
		if (canceled || result === 'cancel') return false;
		if (result === 'discard') {
			staged.discard();
			return true;
		}
		return await apply() && staged.size.value === 0;
	}

	const guard = createSettingsSurfaceLeaveGuard({
		router: guardedRouter(router, () => router === mainRouter && isUnsettled()),
		shouldBlockNavigation: fullPath => isUnsettled() && (!isHubPath(fullPath) || isPreviousSettingsPath(fullPath)),
		shouldWarnBeforeUnload: () => isUnsettled() || serverSaving.value,
		requestDiscard: confirmLeave,
	});

	onMounted(guard.install);
	onActivated(guard.install);
	onDeactivated(guard.dispose);
	onBeforeUnmount(guard.dispose);

	return { confirmLeave };
}
