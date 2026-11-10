/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HatagoesRitual } from './hatagoes-home-v3.js';
import { akatsukiUsageScore, normalizeAkatsukiUsage, readAkatsukiUsage, recordAkatsukiUsage } from './hatask-akatsuki-usage.js';
import { readHatagoesDeviceCache, writeHatagoesDeviceCache } from './hatasaba-device-prefs.js';

const DEFAULT_ORDER: readonly HatagoesRitual[] = ['water', 'mood', 'meal', 'todo', 'reading'];
const USAGE_ALIAS: Record<HatagoesRitual, string> = {
	mood: 'mood',
	meal: 'meal',
	todo: 'todo',
	water: 'garden',
	reading: 'hycollection',
};
const USAGE_ALIASES = Object.values(USAGE_ALIAS);

/** Select up to two visible records without changing inputs or persisting record content. */
export function selectHatagoesHomeRitualsFromUsage(
	eligible: readonly HatagoesRitual[],
	usage: unknown,
	previous: unknown = [],
	now = Date.now(),
): HatagoesRitual[] {
	const available = DEFAULT_ORDER.filter(id => eligible.includes(id));
	const normalized = normalizeAkatsukiUsage(usage, now);
	const score = (id: HatagoesRitual) => akatsukiUsageScore(normalized, USAGE_ALIAS[id], now);
	const ranked = [...available].sort((a, b) => score(b) - score(a) || DEFAULT_ORDER.indexOf(a) - DEFAULT_ORDER.indexOf(b));
	// Expired history must not leave an old choice pinned indefinitely.
	if (ranked.every(id => score(id) === 0)) return available.slice(0, 2);
	const selected = Array.isArray(previous)
		? [...new Set(previous.filter((id): id is HatagoesRitual => available.includes(id)))].slice(0, 2)
		: [];
	for (const id of ranked) {
		if (selected.length >= 2) break;
		if (!selected.includes(id)) selected.push(id);
	}
	for (const candidate of ranked) {
		if (selected.includes(candidate)) continue;
		// Keep positions stable; on a tie the later slot is the first replacement.
		const weakest = selected.reduce((index, id, next) => score(id) <= score(selected[index]) ? next : index, 0);
		const incumbentScore = score(selected[weakest]);
		const candidateScore = score(candidate);
		if (candidateScore - incumbentScore >= 1 && candidateScore >= incumbentScore * 1.25) {
			selected[weakest] = candidate;
		}
	}
	return selected;
}

/** Share the existing per-account, device-local frequency and its 60-second throttle. */
export function recordHatagoesHomeUsage(userId: string | undefined, id: HatagoesRitual, now = Date.now()): void {
	if (!userId || !Object.hasOwn(USAGE_ALIAS, id)) return;
	recordAkatsukiUsage(userId, USAGE_ALIAS[id], USAGE_ALIASES, now);
}

export function selectHatagoesHomeRituals(userId: string | undefined, eligible: readonly HatagoesRitual[], now = Date.now()): HatagoesRitual[] {
	if (!userId) return selectHatagoesHomeRitualsFromUsage(eligible, {}, [], now);
	const key = `hatagoes:state:${userId}:home-records` as const;
	let previous: unknown;
	try { previous = JSON.parse(readHatagoesDeviceCache(key) ?? 'null'); } catch { /* Ignore damaged optional state. */ }
	const selected = selectHatagoesHomeRitualsFromUsage(eligible, readAkatsukiUsage(userId), previous, now);
	if (!Array.isArray(previous) || previous.length !== selected.length || previous.some((id, index) => id !== selected[index])) {
		writeHatagoesDeviceCache(key, selected);
	}
	return selected;
}
