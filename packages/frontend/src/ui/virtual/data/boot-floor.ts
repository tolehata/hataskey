/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { vStorage } from './prefs.js';
import { startFloor } from '../logic/floors.js';
import { preloadFloor } from '../logic/floor-modules.js';
import { loadPrefs } from '../logic/prefs.js';
import type { VFloor, VPrefs } from '../world-types.js';

/** 旧版の庭園の保存値を含め、先読みと起動のどちらでも同じ設定と入室条件から決める。 */
export function loadBootPrefs(upperRole: boolean): { prefs: VPrefs; floor: VFloor } {
	const prefs = loadPrefs(vStorage) as VPrefs;
	return { prefs, floor: startFloor(prefs.floor, { upperRole }) };
}

export function preloadBootFloor(upperRole: boolean) {
	return preloadFloor(loadBootPrefs(upperRole).floor);
}
