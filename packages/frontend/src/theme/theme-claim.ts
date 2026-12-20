/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 同じアカウントの複数端末から、同時に移行・通知を始めない。
// 完了の印と同じトランザクションで予約が消える。中断時は本人の予約だけ解放する。
import { misskeyApi } from '@/utility/misskey-api.js';
import { THEME_MOVED_SCOPE } from './theme-moved.js';

export async function claimThemeAction(key: 'themeMoveClaim' | 'themeNoticeClaim') {
	const themeClaim = crypto.randomUUID();
	const write = (value: string | true | null) => misskeyApi('i/registry/set', {
		scope: [...THEME_MOVED_SCOPE], key, value, themeClaim,
	}, undefined, AbortSignal.timeout(10_000));
	await write(themeClaim);
	// 長い通信やお知らせの表示中は予約を延長する。解放後に届いても再取得はしない。
	const timer = window.setInterval(() => {
		void write(true).catch(() => window.clearInterval(timer));
	}, 60_000);
	return {
		id: themeClaim,
		stop: () => window.clearInterval(timer),
		release: async () => {
			window.clearInterval(timer);
			await write(null).catch(() => {
				// 通信が途切れてもサーバーで期限切れになる。
			});
		},
	};
}
