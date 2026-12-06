/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 端末に覚える値の入れ物（設計 6.6）。miLocalStorage の上に鍵の頭 `hataUiV:` を付けるだけの薄い層で、
// 移した logic の各 load*(storage) / save*(storage, v) にそのまま渡す。
// モックの鍵の名前（campfire-mock:prefs など）は頭を付けて使うので、モックが残した値は読まない。

import type { VStorage } from '../world-types.js';
import { miLocalStorage } from '@/local-storage.js';

const PREFIX = 'hataUiV:';

export const vStorage: VStorage = {
	getItem: key => miLocalStorage.getItem(`${PREFIX}${key}`),
	setItem: (key, value) => miLocalStorage.setItem(`${PREFIX}${key}`, value),
	removeItem: key => miLocalStorage.removeItem(`${PREFIX}${key}`),
};
