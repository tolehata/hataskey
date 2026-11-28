/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { i18n } from '@/i18n.js';

const icons = {
	sleep: 'ti-moon', work: 'ti-briefcase', study: 'ti-school', family: 'ti-home-heart',
	friends: 'ti-users', health: 'ti-heartbeat', weather: 'ti-cloud', hobby: 'ti-palette',
	exercise: 'ti-run', outing: 'ti-map-pin', rest: 'ti-beach', sns: 'ti-message-circle',
} as const;

export type MoodTagId = keyof typeof icons;

export const MOOD_TAGS = (Object.keys(icons) as MoodTagId[]).map(id => ({
	id,
	icon: icons[id],
	get label(): string { return i18n.ts._hata._hatask._moodReview[id]; },
}));

/** Older rows have no tags. Count a tag at most once per entry. */
export function moodTags(value: unknown): MoodTagId[] {
	if (!Array.isArray(value)) return [];
	return [...new Set(value.filter((id): id is MoodTagId => typeof id === 'string' && Object.hasOwn(icons, id)))];
}
