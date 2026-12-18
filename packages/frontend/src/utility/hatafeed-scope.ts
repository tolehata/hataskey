/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25 段階7): HataFeed の画面と窓の配色。HataFeed 専用のテーマはやめて、Hatask のテーマ（hata-look の18種）で表示する。
// シェルの中ではシェルのテーマ、外（設定の画面・設定の引き継ぎの書き出しの窓）では保存されている Hatask のテーマを読む。
// --hy-* への割り当ては hatady-ui.css の [data-hatady-theme='look']。

import { computed, inject } from 'vue';
import type { CSSProperties } from 'vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataLookControlVars, hataLookVars, isLightHataLook, useHataLook } from '@/utility/hata-look.js';
import type { HataLookInput, HataLookTheme } from '@/utility/hata-look.js';

let outside: ReturnType<typeof useHataLook> | undefined;

/** シェルの外で使うテーマ。開くたびに読み直す（読めないあいだ・読めなかったときは、前に読めたテーマか端末の明暗） */
function outsideLook(): ReturnType<typeof useHataLook> {
	outside ??= useHataLook();
	void outside.load();
	return outside;
}

/** テーマの変数と明暗をまとめた属性。v-bind でルートに付ける */
export function hataFeedScopeAttrs(theme: HataLookInput): { 'data-hatady-theme': 'look'; style: CSSProperties } {
	return { 'data-hatady-theme': 'look', style: { ...hataLookVars(theme), ...hataLookControlVars(theme), colorScheme: isLightHataLook(theme) ? 'light' : 'dark' } };
}

export function useHataFeedScope() {
	const host = inject(HATA_GOES_HOST, null);
	const look = host?.newLook == null ? outsideLook() : null;
	const theme = computed<HataLookTheme>(() => host?.newLook?.value ?? (look ?? outsideLook()).theme());
	const light = computed(() => isLightHataLook(theme.value));
	return { theme, light, attrs: computed(() => hataFeedScopeAttrs(theme.value)) };
}
