/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-20): 自動統合（auto: true）されたアカウントに、最初の起動で 1 回だけ「テーマを統合しました」を出す。
// 印はアカウント単位の registry（['client', 'hataskey'] の 'themeAutoMoveNotice'）。
// 表示の順番が来てから予約し、閉じたときにだけ表示済みにする。

import { claimThemeAction } from '@/theme/theme-claim.js';
import { $i } from '@/i.js';
import { popup, popups } from '@/os.js';
import { THEME_AUTO_MOVE_ENABLED } from '@/theme/theme-move-version.js';
import { getStartupThemeFlowPromise } from '@/theme/theme-auto-move.js';
import { THEME_MOVED_SCOPE, isAutoMoved } from '@/theme/theme-moved.js';
import type { ThemeAutoMoveNoticeAction } from '@/components/hata-notice/ThemeAutoMoveNotice.vue';
import { enqueueHataDialog } from '@/utility/hata-dialog-queue.js';
import { waitForQuietPopups } from '@/utility/hata-notice.js';
import { SKIP_PATH } from '@/utility/hata-pwa-suggest-boot.js';
import { misskeyApi } from '@/utility/misskey-api.js';

export const THEME_AUTO_MOVE_NOTICE_KEY = 'themeAutoMoveNotice';
export const THEME_AUTO_MOVE_NOTICE_TIMING = { quietMs: 1200, giveUpMs: 20_000, waitFlowMs: 10_000 } as const;
const SHEET_QUERY = '(max-width: 599px)';
const INSTALL_PATH = '/settings/look/theme?open=themeInstall';
const CUSTOMIZE_PATH = '/settings/look/theme?open=themeMake';

let running = false;

async function waitStartupFlow(): Promise<boolean> {
	const flow = getStartupThemeFlowPromise();
	if (flow == null) return true;
	let timer: number | undefined;
	try {
		return await Promise.race([
			flow.then(() => true, () => false),
			new Promise<boolean>(resolve => {
				timer = window.setTimeout(() => resolve(false), THEME_AUTO_MOVE_NOTICE_TIMING.waitFlowMs);
			}),
		]);
	} finally {
		if (timer != null) window.clearTimeout(timer);
	}
}

async function hasNoticeBeenShown(): Promise<boolean> {
	try {
		const value = await misskeyApi('i/registry/get', { scope: [...THEME_MOVED_SCOPE], key: THEME_AUTO_MOVE_NOTICE_KEY });
		return value != null;
	} catch (error) {
		if ((error as { code?: string } | null)?.code === 'NO_SUCH_KEY') return false;
		throw error;
	}
}

async function markNoticeShown(themeClaim: string, now = new Date()): Promise<void> {
	await misskeyApi('i/registry/set', {
		scope: [...THEME_MOVED_SCOPE],
		key: THEME_AUTO_MOVE_NOTICE_KEY,
		themeClaim,
		value: { version: 1, shownAt: now.toISOString() },
	});
}

async function navigateAfterClose(action: ThemeAutoMoveNoticeAction): Promise<void> {
	const target = action === 'install' ? INSTALL_PATH : action === 'customize' ? CUSTOMIZE_PATH : null;
	if (target == null) return;
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(target, 'forcePage');
}

export async function maybeShowThemeAutoMoveNotice(opts: { isSafeMode?: boolean } = {}): Promise<void> {
	if (!THEME_AUTO_MOVE_ENABLED || opts.isSafeMode || $i == null || running) return;
	if (SKIP_PATH.test(window.location.pathname)) return;
	running = true;
	try {
		const settled = await waitStartupFlow();
		if (!settled || !isAutoMoved.value) return;

		const seen = await hasNoticeBeenShown();
		if (seen) return;

		if (!await waitForQuietPopups(popups, THEME_AUTO_MOVE_NOTICE_TIMING.quietMs, THEME_AUTO_MOVE_NOTICE_TIMING.giveUpMs)) return;
		if (!isAutoMoved.value || SKIP_PATH.test(window.location.pathname)) return;

		enqueueHataDialog(async () => {
			if (!isAutoMoved.value || SKIP_PATH.test(window.location.pathname)) return;
			const { default: notice } = await import('@/components/hata-notice/ThemeAutoMoveNotice.vue');
			const claim = await claimThemeAction('themeNoticeClaim').catch(error => {
				if (error?.code !== 'SETTINGS_CONFLICT') throw error;
				return null;
			});
			if (!claim) return;
			try {
				if (!isAutoMoved.value || SKIP_PATH.test(window.location.pathname)) {
					await claim.release();
					return;
				}
				const action = await new Promise<ThemeAutoMoveNoticeAction>(resolve => {
					let pendingAction: ThemeAutoMoveNoticeAction = 'close';
					const { dispose } = popup(notice, {
						layout: window.matchMedia?.(SHEET_QUERY).matches ? 'sheet' : 'dialog',
					}, {
						done: (result: ThemeAutoMoveNoticeAction) => { pendingAction = result; },
						closed: () => {
							dispose();
							resolve(pendingAction);
						},
					});
				});
				void navigateAfterClose(action);
				await markNoticeShown(claim.id);
			} catch (error) {
				await claim.release();
				throw error;
			} finally {
				claim.stop();
			}
		}, 15);
	} catch (error) {
		console.warn('Theme auto move notice was skipped:', error);
	} finally {
		running = false;
	}
}

/** テスト用：実行中フラグを戻す */
export function resetThemeAutoMoveNoticeForTest(): void {
	running = false;
}
