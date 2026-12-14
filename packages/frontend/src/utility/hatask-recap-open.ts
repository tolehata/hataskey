/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap を開く流れ：状態を読み直す → はじめの窓 → リール。リールの「作り直す」で、はじめの窓を「作る」の形で開き直す。
// - どの popup も closed で dispose する。窓を閉じるのは窓の側（見る・作った・あとで・幕・×・Esc のどれでも、閉じる動きのあとに closed）。
// - リールは重い（20 の場面）ので、開くときに読み込む（Hatask の画面がいつも抱えないように）。
// - テーマと動きは開いた所から受け取る（popup の中身は根に載るので、外枠の provide は届かない）。

import * as os from '@/os.js';
import { host } from '@@/js/config.js';
import HataskRecapStartDialog from '@/components/hatask/recap/HataskRecapStartDialog.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { hataskRecapServerName } from '@/utility/hatask-recap.js';
import type { HataskRecapResult } from '@/utility/hatask-recap.js';
import { hataskRecapErrorKind, loadHataskRecapStatus, showHataskRecap } from '@/utility/hatask-recap-status.js';

export type HataskRecapOpenOptions = {
	popup: typeof os.popup;
	theme: HataLookTheme;
	motion: boolean;
	/** make なら、作ったことがあっても「作る」の形で開く（リールの「作り直す」から） */
	mode?: 'auto' | 'make';
};

/** スマホの幅ではシート、それより広ければ真ん中の窓（ほかのお知らせの窓と同じ） */
const SHEET_QUERY = '(max-width: 599px)';

// 状態を読んでいる間や、「見る」で作った Recap を読んでいる間（窓は閉じた後で、まだ何もタイルを覆っていない）に押されても、
// 窓を開かない（開いた後は、窓やリールの幕がタイルを覆う）
let opening = false;

/** はじめの窓を開く。期間の外なら、知らせて終わる。 */
export async function openHataskRecap(o: HataskRecapOpenOptions): Promise<void> {
	if (opening) return;
	opening = true;
	try {
		const status = await loadHataskRecapStatus(true);
		if (status == null) return;
		if (!status.active) {
			os.toast(i18n.ts._hata._hatask._recap._start.notActive);
			return;
		}
		const serverName = hataskRecapServerName(instance.name, host);
		// 「見る」「作った」は覚えるだけにして、窓が閉じ切ってからリールを開く
		// （消えかけの窓がリールの上に重なると、リールの焦点の閉じ込めが窓に譲られてしまう）
		let next: { made: HataskRecapResult | null } | null = null;
		const { dispose } = o.popup(HataskRecapStartDialog, {
			status,
			theme: o.theme,
			motion: o.motion,
			layout: window.matchMedia?.(SHEET_QUERY).matches ? 'sheet' : 'dialog',
			mode: o.mode ?? 'auto',
			serverName,
		}, {
			view: () => { next = { made: null }; },
			made: (result: HataskRecapResult) => { next = { made: result }; },
			closed: () => {
				dispose();
				if (next != null) void openReel(o, serverName, next.made);
			},
		});
	} finally {
		opening = false;
	}
}

/** リールを開く。made が無ければ、作った Recap を読んでから。 */
async function openReel(o: HataskRecapOpenOptions, serverName: string, made: HataskRecapResult | null): Promise<void> {
	const me = $i;
	if (me == null) return;
	opening = true;
	try {
		const recap = made ?? await showHataskRecap();
		const { default: HataskRecapReel } = await import('@/components/hatask/recap/HataskRecapReel.vue');
		let remake = false;
		const { dispose } = o.popup(HataskRecapReel, {
			recap,
			theme: o.theme,
			motion: o.motion,
			serverName,
			host,
			user: { name: me.name, username: me.username, avatarUrl: me.avatarUrl },
		}, {
			// リールは remake のすぐ後に closed を出す。リールを外してから、はじめの窓を「作る」の形で開き直す
			remake: () => { remake = true; },
			closed: () => {
				dispose();
				if (remake) void openHataskRecap({ ...o, mode: 'make' });
			},
		});
	} catch (err) {
		// 期間が終わった・通信の失敗・部品を読めなかった。状態を読み直して、タイルも合わせる
		console.error('Failed to open the Recap', err);
		void loadHataskRecapStatus(true);
		os.toast(hataskRecapErrorKind(err) === 'notActive' ? i18n.ts._hata._hatask._recap._start.notActive : i18n.ts.somethingHappened);
	} finally {
		opening = false;
	}
}
