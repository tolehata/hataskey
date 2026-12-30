/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataTowerMode } from 'misskey-bubble-game';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';

const key = (mode: HataTowerMode) => `hataTowerBest:${mode}:${$i?.id ?? 'guest'}` as const;

/** この端末に残した自己最高（cm）。無ければ 0 */
export function loadLocalBest(mode: HataTowerMode): number {
	const value = Number(miLocalStorage.getItem(key(mode)));
	return Number.isFinite(value) && value > 0 ? value : 0;
}

export function saveLocalBest(mode: HataTowerMode, height: number): void {
	if (height > loadLocalBest(mode)) miLocalStorage.setItem(key(mode), String(height));
}
