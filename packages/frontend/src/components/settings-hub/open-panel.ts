/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { InjectionKey } from 'vue';
import type { SettingDef } from '@/settings/types.js';

/** kind: 'nav' の項目を、今のページの中のパネルで開く。query は道筋に添える値（カスタマイズの ?from= など）。設定の枠が渡す */
export const openPanelKey = Symbol() as InjectionKey<(def: SettingDef, query?: Record<string, string>) => void>;

/** 今開いているパネルを閉じて、ページに戻る。設定の枠が渡す */
export const closePanelKey = Symbol() as InjectionKey<() => void>;
