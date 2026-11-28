/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26): Hatask のホームを開いたときに、書き出しのお知らせを出すか決めて出す（1日に1回まで）。
// ほかの窓が開いている間は待ち、チュートリアルなどでホームを離れたら出さない（次にホームを開いたときにもう一度判定）。

import { defineAsyncComponent } from 'vue';
import { popup, popups } from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { enqueueHataDialog } from '@/utility/hata-dialog-queue.js';
import { hataNoticeDayKey, resolveHataNoticeTheme, waitForQuietPopups } from '@/utility/hata-notice.js';
import {
	HATASK_EXPORT_ITEMS,
	hataskExportAfterChoice,
	hataskExportReminderDue,
	loadHataskExportReminder,
	saveHataskExportReminder,
} from '@/utility/hatask-export-reminder.js';
import type { HataskExportChoice, HataskExportReminderState } from '@/utility/hatask-export-reminder.js';

export const HATASK_EXPORT_TIMING = { quietMs: 1200, giveUpMs: 20_000 } as const;
/** スマホの幅ではシート、それより広ければ真ん中の窓 */
const SHEET_QUERY = '(max-width: 599px)';

let checkedOn: string | null = null;
let running = false;

export async function maybeShowHataskExportReminder(options: { stillHome: () => boolean; openExport: () => void }): Promise<void> {
	const now = new Date();
	const day = hataNoticeDayKey(now);
	if (running || checkedOn === day) return;
	running = true;
	try {
		const state = await loadHataskExportReminder(misskeyApi, now);
		checkedOn = day;
		if (!hataskExportReminderDue(state, now)) return;
		if (!await waitForQuietPopups(popups, HATASK_EXPORT_TIMING.quietMs, HATASK_EXPORT_TIMING.giveUpMs) || !options.stillHome()) {
			// 出せなかった。今日のうちにもう一度ホームを開いたら判定し直す
			checkedOn = null;
			return;
		}
		const theme = await resolveHataNoticeTheme(misskeyApi);
		// 1日に1回まで：出した日を先に残す（ほかのタブ・端末と二重に出さない）
		let current: HataskExportReminderState = { ...state, lastShownOn: day };
		await saveHataskExportReminder(misskeyApi, current);
		enqueueHataDialog(() => new Promise<void>(resolve => {
			let openExportAfter = false;
			const { dispose } = popup(defineAsyncComponent(() => import('@/components/hata-notice/HataskExportReminder.vue')), {
				layout: window.matchMedia?.(SHEET_QUERY).matches ? 'sheet' : 'dialog',
				theme,
				lastExportAt: state.lastExportAt,
				now: now.getTime(),
				items: HATASK_EXPORT_ITEMS,
			}, {
				choose: (choice: HataskExportChoice) => {
					current = hataskExportAfterChoice(current, choice, new Date());
					void saveHataskExportReminder(misskeyApi, current).catch(error => { console.warn('Hatask export reminder choice was not saved:', error); });
					openExportAfter = choice === 'export';
				},
				closed: () => {
					dispose();
					resolve();
					// 窓が閉じてから、設定の書き出しの欄を開く
					if (openExportAfter) options.openExport();
				},
			});
		}));
	} catch (error) {
		console.warn('Hatask export reminder was skipped:', error);
	} finally {
		running = false;
	}
}

/** テスト用：1日1回の印を消す */
export function resetHataskExportReminderSession(): void {
	checkedOn = null;
	running = false;
}
