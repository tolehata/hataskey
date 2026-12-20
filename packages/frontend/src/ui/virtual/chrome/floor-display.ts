/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

// 起動中の階数計と操作盤を、扉の階数計と同じ角度にする。
export const DIAL_ANGLE = { 1: -64, 2: 0, 3: 64 } as const;

export function floorWord(floor: VFloor): string {
	const names = i18n.ts._hata._uiV.floors;
	return floor === 3 ? names.rooftop : floor === 2 ? names.study : names.lounge;
}

// 1F と 3F は輪の先頭に同じ uid「fire」を使う。表示は今いる階から選ぶ。
export function anchorName(floor: VFloor): string {
	const t = i18n.ts._hata._uiV;
	return floor === 3 ? t.hataria.garden : floor === 2 ? t.kinds.study : t.kinds.fire;
}

export function anchorIcon(floor: VFloor): string {
	return floor === 3 ? 'plant-2' : floor === 2 ? 'books' : 'campfire';
}
