/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 利用者の指摘): Hatady の窓・面（HyDialog・本や作品の詳細・目標・検索・通知など）の配色。
// HataGoes の PC（Hatady の新しいデザイン）や HataFeed から開いたときは、シェルが渡すテーマ（'look'＝Hatask のテーマ。色の変数はポップアップの入れ物が持つ）。
// それ以外（シェルの外）は今までどおり保存されている Hatady のテーマ。2026-11-27 段階8g からスマホの Hatady もシェルが 'look' を渡す。
// 前は窓が保存されている Hatady のテーマを自分で付け直していて、PC でも旧テーマの色になっていた。

import { computed, inject } from 'vue';
import type { ComputedRef } from 'vue';
import { HATA_GOES_THEME } from '@/utility/hatagoes-context.js';
import { hatadyTheme } from '@/utility/hatady-prefs.js';
import type { HatadyTheme } from '@/utility/hatady-prefs.js';

export function useHatadySurfaceTheme(): ComputedRef<HatadyTheme | 'look'> {
	const goes = inject(HATA_GOES_THEME, null);
	return computed(() => goes?.value.hatadyTheme === 'look' ? 'look' : hatadyTheme.value);
}
