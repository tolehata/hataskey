/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { isHubPath, isPreviousSettingsPath } from './hub-route.js';
import type { Router } from '@/router.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { createSettingsSurfaceLeaveGuard } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import { mainRouter } from '@/router.js';
import { serverSaving } from '@/settings/server-stores.js';
import { staged } from '@/settings/staged.js';

/**
 * 反映を待つ変更があるまま設定を離れるときに、どうするかを聞く。
 * 出ている間だけ働く。ウィンドウを閉じたときは聞かず、変更はためたまま残る
 */
export function useStagedLeave(router: Router, apply: () => Promise<boolean>) {
	const isMain = router === mainRouter;

	/** 離れてよければ true */
	async function confirmLeave(): Promise<boolean> {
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
		router: {
			get navHook() { return router.navHook; },
			set navHook(hook) { router.navHook = hook; },
			// ブラウザーの「戻る」は、これがアドレスと違うと、離れる操作とみなされる。
			// ウィンドウの中のルーターはアドレスと関係が無いので、アドレスをそのまま返して外す
			getCurrentFullPath: () => isMain ? router.getCurrentFullPath() : window.location.pathname + window.location.search + window.location.hash,
			pushByPath: (fullPath, flag) => router.pushByPath(fullPath, flag),
		},
		shouldBlockNavigation: fullPath => staged.size.value > 0 && (!isHubPath(fullPath) || isPreviousSettingsPath(fullPath)),
		shouldWarnBeforeUnload: () => isMain && (staged.size.value > 0 || serverSaving.value),
		requestDiscard: confirmLeave,
	});

	onMounted(guard.install);
	onActivated(guard.install);
	onDeactivated(guard.dispose);
	onBeforeUnmount(guard.dispose);

	return { confirmLeave };
}
