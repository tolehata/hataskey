/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 端末に覚える値の入れ物（設計 6.6）。miLocalStorage の上に鍵の頭 `hataUiV:` を付けるだけの薄い層で、
// 移した logic の各 load*(storage) / save*(storage, v) にそのまま渡す。
// モックの鍵の名前（campfire-mock:prefs など）は頭を付けて使うので、モックが残した値は読まない。
// 鍵の頭は呼び出しごとに字のまま書く。設定の検索の保存の鍵の監査（lib/vite-plugin-create-settings-search-index-v2.ts）が、
// このファイルに `hataUiV:…` の読み書きがあることを分類の証拠として確かめるため。

import type { VStorage } from '../world-types.js';
import { miLocalStorage } from '@/local-storage.js';

export const vStorage: VStorage = {
	getItem: key => miLocalStorage.getItem(`hataUiV:${key}`),
	setItem: (key, value) => miLocalStorage.setItem(`hataUiV:${key}`, value),
	removeItem: key => miLocalStorage.removeItem(`hataUiV:${key}`),
};
