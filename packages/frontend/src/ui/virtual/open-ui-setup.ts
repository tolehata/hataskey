/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 「ほかの UI に切り替える」（設計 6.2）。UI V を選んだ人が ?ui= を知らなくても出られるように、UI の選択画面（MkUISetup）を開く。
// 描き手を立ち上げられないときの窓（chrome/VRendererFailed.vue）と、低スペックの警告（Task 31）の両方から呼ぶ。
// 開き方は、ほかの所（左メニュー・設定）と同じ。

import { defineAsyncComponent } from 'vue';
import * as os from '@/os.js';

export function openUiSetup(): void {
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkUISetup.vue')), {}, { closed: () => dispose() });
}
