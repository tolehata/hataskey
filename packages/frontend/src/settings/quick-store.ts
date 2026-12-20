/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isSettingShown, settingDefs } from './catalog.js';
import { QUICK_DEFAULT, QUICK_TILES, isQuickCandidate } from './quick.js';
import { store } from '@/store.js';

// 簡易トグルの並び。保存するのは鍵だけで、今の UI やロールで出せない鍵も保存には残す（出せるようになれば同じ位置に戻る）

export const QUICK_MAX = 8;

function saved(): string[] {
	return store.r.settingsQuickToggles.value ?? [...QUICK_DEFAULT];
}

function shown(key: string): boolean {
	const def = settingDefs.get(key);
	return def != null && key in QUICK_TILES && isQuickCandidate(def) && isSettingShown(def);
}

/** 出す簡易トグル（8 個まで） */
export function quickKeys(): string[] {
	return saved().filter(shown).slice(0, QUICK_MAX);
}

/** 足せる簡易トグル */
export function quickChoices(): string[] {
	const now = quickKeys();
	return Object.keys(QUICK_TILES).filter(key => shown(key) && !now.includes(key));
}

function write(keys: string[]): void {
	store.set('settingsQuickToggles', keys);
}

/** 末尾に足す。見えているのが 8 個なら足さない */
export function addQuick(key: string): void {
	if (!shown(key) || quickKeys().length >= QUICK_MAX || quickKeys().includes(key)) return;
	write([...saved().filter(k => k !== key), key]);
}

/** 外す。見えているのが 1 個なら外さない */
export function removeQuick(key: string): void {
	if (quickKeys().length <= 1 || !quickKeys().includes(key)) return;
	write(saved().filter(k => k !== key));
}

/** 見えている並びの from 番目を to 番目へ。見えない鍵は保存の中の位置のまま */
export function moveQuick(from: number, to: number): void {
	const visible = quickKeys();
	if (from === to || visible[from] == null || visible[to] == null) return;
	const next = [...visible];
	next.splice(to, 0, ...next.splice(from, 1));
	let i = 0;
	write(saved().map(key => visible.includes(key) ? next[i++] : key));
}
