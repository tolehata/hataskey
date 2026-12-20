/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';

/** 端末に保存する UI の名前 */
export type StoredUi = 'simple' | 'hataskey3' | 'code' | 'virtual' | 'default' | 'deck';

/** UI を保存して、トップへ移動するか、再読み込みする。current は今の UI */
export function switchUi(next: StoredUi, current: string | null): void {
	miLocalStorage.setItem('ui', next);
	miLocalStorage.setItem('ui_setup_completed', 'true');
	// UI V は選んだ階の景色から始める（今の住所のまま開くと、その画面を臨時のページで開いた状態から始まるため。設計 6.5.6）
	// 一時指定のまま再読み込みすると、保存した UI よりも URL の指定が優先される。
	if (next === 'hataskey3' || next === 'virtual' || next === 'code' || current === 'code' || new URLSearchParams(window.location.search).has('ui')) window.location.assign('/');
	else window.location.reload();
}
