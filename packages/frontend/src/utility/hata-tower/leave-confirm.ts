/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import type { Router } from '@/router.js';
import { createSettingsSurfaceLeaveGuard } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import { mainRouter } from '@/router.js';
import { guardedRouter } from '@/utility/guarded-router.js';
import { holdPopstate } from '@/utility/popstate-hold.js';

/** shouldAsk が true の間に画面を離れようとしたら、先に confirm で聞く。ブラウザーの「戻る」も止める */
export function useLeaveConfirm(router: Router, shouldAsk: () => boolean, confirm: () => Promise<boolean>): void {
	const catchesBack = () => router === mainRouter && shouldAsk();
	const guard = createSettingsSurfaceLeaveGuard({
		router: guardedRouter(router, catchesBack),
		shouldBlockNavigation: shouldAsk,
		shouldWarnBeforeUnload: () => false, // 読み込み直しても部屋には残り、続けられる
		requestDiscard: confirm,
	});
	let release: (() => void) | null = null;

	function install() {
		release ??= holdPopstate(fullPath => catchesBack() && fullPath !== router.getCurrentFullPath());
		guard.install();
	}

	function dispose() {
		release?.();
		release = null;
		guard.dispose();
	}

	onMounted(install);
	onActivated(install);
	onDeactivated(dispose);
	onBeforeUnmount(dispose);
}
