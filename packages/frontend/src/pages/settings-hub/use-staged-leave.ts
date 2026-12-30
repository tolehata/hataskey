/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { isHubPath, isPreviousSettingsPath } from './hub-route.js';
import { hasLeaveBlockers, leaveBlockersFor } from './leave-blockers.js';
import type { Router } from '@/router.js';
import { createSettingsSurfaceLeaveGuard } from '@/pages/settings-redesign/settings-surface-leave-guard.js';
import { mainRouter } from '@/router.js';
import { serverSaving } from '@/settings/server-stores.js';
import { settleStaged } from '@/settings/settle-staged.js';
import { staged } from '@/settings/staged.js';
import { guardedRouter } from '@/utility/guarded-router.js';
import { holdPopstate } from '@/utility/popstate-hold.js';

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
