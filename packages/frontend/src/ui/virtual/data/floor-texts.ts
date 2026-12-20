/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 階を移るときのトーストと読み上げの文。移した logic/floors.js の announceStart・announceArrive・failText・ROLE_LOST_TEXT は
// 日本語の直書きなので、画面の文は locales の _hata._uiV から引いて組む。日本語は floors.js と一字一句同じ。
// 階の名前（「1F ラウンジ」「2F 書斎」）は、人の一覧の「いる所」と同じ _uiV.people.places.lounge・upper。

import type { VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

/** 階の名前（左上の札と同じ「1F ラウンジ」「2F 書斎」） */
function floorName(floor: VFloor): string {
	const places = i18n.ts._hata._uiV.people.places;
	return floor === 2 ? places.upper : floor === 3 ? places.roof : places.lounge;
}

/** 移動の始まりの読み上げ */
export function announceStart(to: VFloor): string {
	return i18n.tsx._hata._uiV.elevator.movingTo({ floor: floorName(to) });
}

/** 着いたときの読み上げ */
export function announceArrive(floor: VFloor): string {
	return i18n.tsx._hata._uiV.elevator.arrived({ floor: floorName(floor) });
}

/** 行き先を読み込めず、元の階で扉を開けたときの知らせ */
export function failText(from: VFloor, to: VFloor): string {
	const T = i18n.tsx._hata._uiV.elevator;
	return to > from ? T.failUp({ to: String(to) }) : T.failDown({ to: String(to) });
}

/** 2F にいる最中（または上がる途中）にロールが外れて、1F へ下ろすときの知らせと読み上げ */
export function roleLostText(): string {
	return i18n.ts._hata._uiV.elevator.roleLost;
}
