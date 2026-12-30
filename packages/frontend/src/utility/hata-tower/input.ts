/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HATA_TOWER } from 'misskey-bubble-game';

export const AIM_MAX = HATA_TOWER.AIM_MAX;
/** キーを 1 回押したときに動く量 */
export const AIM_STEP = 8;
export const TURN_STEP = Math.PI / 4;

export type TowerAction = 'left' | 'right' | 'rotateLeft' | 'rotateRight' | 'drop';

/** 幅 400・高さ 620 の範囲が、必ず画面に入る倍率 */
export function viewZoom(width: number, height: number): number {
	return Math.min(width / 400, height / 620);
}

export function clampAim(x: number): number {
	return Math.max(-AIM_MAX, Math.min(AIM_MAX, x));
}

export function pointerToAim(clientX: number, rect: DOMRect): number {
	return clampAim((clientX - rect.left - rect.width / 2) / viewZoom(rect.width, rect.height));
}

const ACTIONS = new Map<string, TowerAction>([
	['arrowleft', 'left'], ['arrowright', 'right'], ['arrowup', 'rotateRight'], ['x', 'rotateRight'], ['z', 'rotateLeft'], [' ', 'drop'], ['arrowdown', 'drop'],
]);

export function keyToAction(key: string): TowerAction | null {
	return ACTIONS.get(key.toLowerCase()) ?? null;
}
