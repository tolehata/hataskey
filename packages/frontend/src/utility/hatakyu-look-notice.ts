/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-02 利用者の指示): ハタキュテーマ（らくがき・よふかし）が使えるようになったことを、Hatask を開いたときに1回だけ知らせる。
// 以前の Hatask V3 Akatsuki の紹介（HataskAkatsukiNotice・アカウントごとに1回・「適用する／あとで」）と同じ流れを、
// 新しいテーマ（registry `client/hatagoes` の `look`）とお知らせの窓（HataNoticeFrame）に乗せた。
// - 印はアカウントの registry（`client/hatagoes` の `kyuNotice`）。出す前に残し、ほかのタブ・端末と二重に出さない
// - もうハタキュテーマを使っている人・最初のテーマ選択（HataLookWelcome）で一覧を見た人には出さない
// - ハタキュ表示（hataBranding.useHatakyu）をオフにしている人には出さない（ハタキュの絵が主役の案内なので）
// - テーマを引き継いだ人には出さない（2026-12-19）
// - ほかの窓が開いている間は待ち、起動の案内の待ち行列（hata-dialog-queue）に並んで1枚ずつ出す

import { defineAsyncComponent } from 'vue';
import { popup, popups } from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { enqueueHataDialog } from '@/utility/hata-dialog-queue.js';
import { waitForQuietPopups } from '@/utility/hata-notice.js';
import { isLightHataLook } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { hataKyuLook } from '@/utility/hata-kyu-look.js';
import type { HataKyuLook } from '@/utility/hata-kyu-look.js';
import { useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import { themeMoved } from '@/theme/theme-moved.js';

type RegistryApi = (endpoint: 'i/registry/get' | 'i/registry/set', params: Record<string, unknown>) => Promise<unknown>;

/** 告知でどうしたか。already は告知を出す前からハタキュテーマだった（または一覧で見た）とき */
export type HatakyuLookNoticeChoice = HataKyuLook | 'later' | 'already' | null;
export type HatakyuLookNoticeMark = { shownAt: string; choice: HatakyuLookNoticeChoice };

export const HATAKYU_LOOK_NOTICE_SCOPE = ['client', 'hatagoes'] as const;
export const HATAKYU_LOOK_NOTICE_KEY = 'kyuNotice';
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

/** 最初のテーマ選択でハタキュを含む一覧を見た人は、案内済みにする（「さっき見たのに」と二度手間にしない）。 */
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
	apply: (theme: HataKyuLook) => Promise<void>;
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
		if (hataKyuLook(options.current()) != null) {
			markHatakyuLookNoticeSeen();
			return;
		}
		if (!await waitForQuietPopups(popups, HATAKYU_LOOK_NOTICE_TIMING.quietMs, HATAKYU_LOOK_NOTICE_TIMING.giveUpMs) || !options.stillOpen()) {
			// 出せなかった。次に Hatask を開いたときにもう一度判定する
			checked = false;
			return;
		}
		// 待っている間に設定でハタキュテーマにしていたら、もう知らせない
		if (hataKyuLook(options.current()) != null) {
			markHatakyuLookNoticeSeen();
			return;
		}
		// 出す前に印を残す（ほかのタブ・端末と二重に出さない）。どうしたかは閉じたときに書き直す
		await saveHatakyuLookNotice(null);
		const current = options.current();
		enqueueHataDialog(() => new Promise<void>(resolve => {
			const { dispose } = popup(defineAsyncComponent(() => import('@/components/hata-notice/HatakyuLookNotice.vue')), {
				layout: window.matchMedia?.(SHEET_QUERY).matches ? 'sheet' : 'dialog',
				initial: hatakyuLookNoticeDefault(current),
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
		}));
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
