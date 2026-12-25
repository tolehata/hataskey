/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HatagoesRitual } from './hatagoes-home-v3.js';
import { recordAkatsukiUsage } from './hatask-akatsuki-usage.js';

const USAGE_ALIAS: Record<HatagoesRitual, string> = {
	mood: 'mood',
	meal: 'meal',
	todo: 'todo',
	water: 'garden',
	reading: 'hycollection',
};
const USAGE_ALIASES = Object.values(USAGE_ALIAS);

/** Share the existing per-account, device-local frequency and its 60-second throttle. */
export function recordHatagoesHomeUsage(userId: string | undefined, id: HatagoesRitual, now = Date.now()): void {
	if (!userId || !Object.hasOwn(USAGE_ALIAS, id)) return;
	recordAkatsukiUsage(userId, USAGE_ALIAS[id], USAGE_ALIASES, now);
}
