/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { InjectionKey, Ref } from 'vue';
import type { SettingDef } from '@/settings/types.js';

/** 「？」の説明を開く。重ねる物は設定画面（index.vue）の最前面の 1 か所に出す。anchor は押したボタンで、閉じたらそこへ戻る */
export const openHelpKey = Symbol() as InjectionKey<(def: SettingDef, anchor: HTMLElement) => void>;

/** 説明を開いている項目の鍵。開いた「？」のボタンは × になる */
export const openedHelpKey = Symbol() as InjectionKey<Readonly<Ref<string | null>>>;
