/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataskAkatsukiFavoriteId } from '@/components/hatask/hatask-akatsuki-types.js';
import { i18n } from '@/i18n.js';
const favoritesCopy = i18n.ts._hata._hatask._akatsukiFavorites;

export const HATASK_AKATSUKI_FAVORITES = [
	{ id: 'calendar', label: favoritesCopy.calendar, icon: 'ti ti-calendar-event' },
	{ id: 'todo', label: 'ToDo', icon: 'ti ti-checkbox' },
	{ id: 'meal', label: favoritesCopy.meals, icon: 'ti ti-soup' },
	{ id: 'flower', label: favoritesCopy.flowers, icon: 'ti ti-flower' },
] as const;

export function normalizeHataskAkatsukiFavorites(value: unknown): HataskAkatsukiFavoriteId[] {
	if (!Array.isArray(value)) return [];
	return [...new Set(value.filter((id): id is HataskAkatsukiFavoriteId => HATASK_AKATSUKI_FAVORITES.some(choice => choice.id === id)))].slice(0, 2);
}
