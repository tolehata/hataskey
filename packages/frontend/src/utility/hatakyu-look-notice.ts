/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Bambu ではハタキュに加えてクリスマス・お正月も紹介する。
// 旧案内の既読記録（kyuNotice）は残し、ハタキュを選んだ人にも新しい案内を一度だけ出す。

import { defineAsyncComponent } from 'vue';
import { popup, popups } from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { enqueueHataDialog } from '@/utility/hata-dialog-queue.js';
import { waitForQuietPopups } from '@/utility/hata-notice.js';
import { HATASK_THEME_NOTICE_KEY, hataLookSeason, isLightHataLook } from '@/utility/hata-look.js';
import type { HataLookTheme, HataSeason } from '@/utility/hata-look.js';
import type { HataKyuLook } from '@/utility/hata-kyu-look.js';
import { useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import { themeMoved } from '@/theme/theme-moved.js';

type RegistryApi = (endpoint: 'i/registry/get' | 'i/registry/set', params: Record<string, unknown>) => Promise<unknown>;

export type HataskNoticeTheme = HataKyuLook | HataSeason;
/** already は季節テーマを使っているか、最初のテーマ一覧を見た場合。 */
export type HatakyuLookNoticeChoice = HataskNoticeTheme | 'later' | 'already' | null;
export type HatakyuLookNoticeMark = { shownAt: string; choice: HatakyuLookNoticeChoice };

export const HATAKYU_LOOK_NOTICE_SCOPE = ['client', 'hatagoes'] as const;
export const HATAKYU_LOOK_NOTICE_KEY = HATASK_THEME_NOTICE_KEY;
export const HATAKYU_LOOK_NOTICE_TIMING = { quietMs: 1200, giveUpMs: 20_000 } as const;
/** スマホの幅ではシート、それより広ければ真ん中の窓（書き出しのお知らせと同じ） */
const SHEET_QUERY = '(max-width: 599px)';

/** 告知を出したことがあるか。キーが無ければ false、読めなければ例外（その回は出さない）。 */
export async function loadHatakyuLookNoticeSeen(api: RegistryApi = misskeyApi as RegistryApi): Promise<boolean> {
	try {
		const value = await api('i/registry/get', { scope: [...HATAKYU_LOOK_NOTICE_SCOPE], key: HATAKYU_LOOK_NOTICE_KEY });
		return value != null;
	} catch (error) {
		if ((error as { code?: string } | null)?.code === 'NO_SUCH_KEY') return false;
		throw error;
	}
}

export async function saveHatakyuLookNotice(choice: HatakyuLookNoticeChoice, api: RegistryApi = misskeyApi as RegistryApi, now = new Date()): Promise<void> {
	const value: HatakyuLookNoticeMark = { shownAt: now.toISOString(), choice };
	await api('i/registry/set', { scope: [...HATAKYU_LOOK_NOTICE_SCOPE], key: HATAKYU_LOOK_NOTICE_KEY, value });
}

/** 最初のテーマ選択で新テーマを含む一覧を見た人は、案内済みにする（「さっき見たのに」と二度手間にしない）。 */
export function markHatakyuLookNoticeSeen(): void {
	void saveHatakyuLookNotice('already').catch(error => { console.warn('Hatakyu look notice mark was not saved:', error); });
}

/** 告知で最初に選んでおくテーマ。いまのテーマの明暗に合わせる（明るいテーマの人には昼、暗いテーマの人には夜）。 */
export function hatakyuLookNoticeDefault(current: HataLookTheme): HataKyuLook {
	return isLightHataLook(current) ? 'rakugaki' : 'yofukashi';
}

let checked = false;
let running = false;

export type HatakyuLookNoticeOptions = {
	/** まだ Hatask を開いているか（待っている間に離れたら出さない） */
	stillOpen: () => boolean;
	/** いまのテーマ */
	current: () => HataLookTheme;
	/** テーマを保存する。失敗したら例外 */
	apply: (theme: HataskNoticeTheme) => Promise<void>;
};

export async function maybeShowHatakyuLookNotice(options: HatakyuLookNoticeOptions): Promise<void> {
	if (checked || running) return;
	running = true;
	try {
		if (!useHatakyuBranding()) return;
		// 2026-12-19: テーマを引き継いだ人には出さない（Hatask のテーマは適用中のテーマから描くので、ここで選んでも意味が変わる）
		if (themeMoved.value) return;
		const seen = await loadHatakyuLookNoticeSeen();
		checked = true;
		if (seen) return;
		if (hataLookSeason(options.current()) != null) {
			markHatakyuLookNoticeSeen();
			return;
		}
		if (!await waitForQuietPopups(popups, HATAKYU_LOOK_NOTICE_TIMING.quietMs, HATAKYU_LOOK_NOTICE_TIMING.giveUpMs) || !options.stillOpen()) {
			// 出せなかった。次に Hatask を開いたときにもう一度判定する
			checked = false;
			return;
		}
		enqueueHataDialog(async () => {
			// ほかの案内を待っている間に Hatask を離れたり、テーマを切り替えたりする場合がある。
			if (!options.stillOpen() || !useHatakyuBranding() || themeMoved.value) {
				checked = false;
				return;
			}
			if (hataLookSeason(options.current()) != null) {
				markHatakyuLookNoticeSeen();
				return;
			}
			try {
				// 他の端末で待ち時間に案内済みになった場合は開かない。
				if (await loadHatakyuLookNoticeSeen()) return;
				await saveHatakyuLookNotice(null);
			} catch (error) {
				checked = false;
				console.warn('Hatask theme notice was skipped:', error);
				return;
			}
			if (!options.stillOpen() || !useHatakyuBranding() || themeMoved.value) return;
			return new Promise<void>(resolve => {
				const { dispose } = popup(defineAsyncComponent(() => import('@/components/hata-notice/HatakyuLookNotice.vue')), {
					layout: window.matchMedia?.(SHEET_QUERY).matches ? 'sheet' : 'dialog',
					initial: hatakyuLookNoticeDefault(options.current()),
					apply: options.apply,
				}, {
					done: (choice: HatakyuLookNoticeChoice) => {
						void saveHatakyuLookNotice(choice).catch(error => { console.warn('Hatakyu look notice choice was not saved:', error); });
					},
					closed: () => {
						dispose();
						resolve();
					},
				});
			});
		});
	} catch (error) {
		checked = false;
		console.warn('Hatakyu look notice was skipped:', error);
	} finally {
		running = false;
	}
}

/** テスト用：このタブで判定済みの印を消す */
export function resetHatakyuLookNoticeSession(): void {
	checked = false;
	running = false;
}
