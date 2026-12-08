/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 「ほかの UI に切り替える」（設計 6.2）。UI V を選んだ人が ?ui= を知らなくても出られるように、UI の選択画面（MkUISetup）を開く。
// 描き手を立ち上げられないときの窓（chrome/VRendererFailed.vue）と、低スペックの警告（data/low-spec-flow.ts）の両方から呼ぶ。
// 開き方は、ほかの所（左メニュー・設定）と同じ。選択画面を閉じたら解決する（ほかの UI を選んだときは読み込み直すので、解決しない）。
// 起動の前の低スペックの警告は、切り替えずに閉じたら、もう一度警告を出すのに使う。

import { defineAsyncComponent } from 'vue';
import * as os from '@/os.js';

export function openUiSetup(): Promise<void> {
	return new Promise(resolve => {
		const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkUISetup.vue')), {}, {
			closed: () => {
				dispose();
				resolve();
			},
		});
	});
}
