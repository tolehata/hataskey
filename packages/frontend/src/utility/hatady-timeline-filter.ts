/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUIS* / HatadyTimelineUI*・版 192): Hataskey UI S・Hataskey UI の
// Hatady タイムラインの絞り込み（範囲・活動の種類・期間）。ナビの2段目（HatadyTimelineFilterBar）と一覧（MkHatadyTimeline）が同じものを見る。

import { reactive } from 'vue';
import type { HatadyTimelineKind, HatadyTimelineScope } from '@/utility/hatady-timeline.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
const tlPeriodCopy = () => i18n.ts._hata._hatady._timelinePeriod;

export type HatadyTimelinePeriodPreset = 'all' | 'today' | 'week' | 'month' | 'custom';
export type HatadyTimelinePeriod = { preset: HatadyTimelinePeriodPreset; since?: string; until?: string };
export type HatadyTimelineFilter = { scope: HatadyTimelineScope; kind: HatadyTimelineKind; period: HatadyTimelinePeriod };
export type HatadyTimelineRange = { sinceDate?: number; untilDate?: number };

export const HATADY_TIMELINE_SCOPES: readonly HatadyTimelineScope[] = ['mine', 'recent', 'following'];
export const HATADY_TIMELINE_KINDS: readonly HatadyTimelineKind[] = ['all', 'study', 'movie', 'game', 'exercise', 'work', 'cooking'];
export const HATADY_TIMELINE_PERIOD_PRESETS: readonly Exclude<HatadyTimelinePeriodPreset, 'custom'>[] = ['all', 'today', 'week', 'month'];

export function createHatadyTimelineFilter(initial: Partial<HatadyTimelineFilter> = {}): HatadyTimelineFilter {
	return reactive({ scope: 'recent', kind: 'all', period: { preset: 'all' }, ...initial }) as HatadyTimelineFilter;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

function startOfDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function localDate(value: string | undefined, end: boolean): number | undefined {
	if (!value || !DATE.test(value)) return undefined;
	const [year, month, day] = value.split('-').map(Number);
	return end ? new Date(year, month - 1, day, 23, 59, 59, 999).getTime() : new Date(year, month - 1, day).getTime();
}

/** 期間を API の sinceDate / untilDate（端末の時間帯）にする。週は月曜はじまり */
export function hatadyTimelinePeriodRange(period: HatadyTimelinePeriod, now: Date = new Date()): HatadyTimelineRange {
	const today = startOfDay(now);
	switch (period.preset) {
		case 'today': return { sinceDate: today.getTime() };
		case 'week': {
			const back = (today.getDay() + 6) % 7;
			return { sinceDate: new Date(today.getFullYear(), today.getMonth(), today.getDate() - back).getTime() };
		}
		case 'month': return { sinceDate: new Date(today.getFullYear(), today.getMonth(), 1).getTime() };
		case 'custom': {
			const range: HatadyTimelineRange = {};
			const since = localDate(period.since, false);
			const until = localDate(period.until, true);
			if (since != null) range.sinceDate = since;
			if (until != null) range.untilDate = until;
			return range;
		}
		default: return {};
	}
}

export function hatadyTimelineInRange(occurredAt: string, range: HatadyTimelineRange): boolean {
	const at = Date.parse(occurredAt);
	if (Number.isNaN(at)) return true;
	if (range.sinceDate != null && at < range.sinceDate) return false;
	if (range.untilDate != null && at > range.untilDate) return false;
	return true;
}

const PRESET_LABELS: Record<Exclude<HatadyTimelinePeriodPreset, 'custom'>, string> = { get all() { return tlPeriodCopy().allTime; }, get today() { return tlPeriodCopy().today; }, get week() { return tlPeriodCopy().week; }, get month() { return tlPeriodCopy().month; } };

export function hatadyTimelinePresetLabel(preset: Exclude<HatadyTimelinePeriodPreset, 'custom'>): string {
	return PRESET_LABELS[preset];
}

function shortDate(value: string | undefined): string {
	if (!value || !DATE.test(value)) return '';
	return new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', month: 'long', day: 'numeric' }).format(new Date(`${value}T00:00:00Z`));
}

export function hatadyTimelinePeriodLabel(period: HatadyTimelinePeriod): string {
	if (period.preset !== 'custom') return PRESET_LABELS[period.preset];
	const since = shortDate(period.since);
	const until = shortDate(period.until);
	if (since && until) return since === until ? since : `${since}〜${until}`;
	if (since) return `${since}〜`;
	if (until) return `〜${until}`;
	return PRESET_LABELS.all;
}

/** 日付の指定が使えるか（両方あるなら開始が終了より後でない） */
export function hatadyTimelineCustomValid(since: string, until: string): boolean {
	if (!since && !until) return false;
	if ((since && !DATE.test(since)) || (until && !DATE.test(until))) return false;
	return !(since && until && since > until);
}

/** 切り替えの向き（範囲・種類の並びで後ろへ進むなら右から） */
export function hatadyTimelineDirection(before: HatadyTimelineFilter, after: HatadyTimelineFilter): 1 | -1 {
	if (before.scope !== after.scope) return HATADY_TIMELINE_SCOPES.indexOf(after.scope) > HATADY_TIMELINE_SCOPES.indexOf(before.scope) ? 1 : -1;
	if (before.kind !== after.kind) return HATADY_TIMELINE_KINDS.indexOf(after.kind) > HATADY_TIMELINE_KINDS.indexOf(before.kind) ? 1 : -1;
	return after.period.preset === 'all' ? -1 : 1;
}

/** 絞り込みを変える（ナビの2段目から）。期間は丸ごと入れ替える */
export function updateHatadyTimelineFilter(filter: HatadyTimelineFilter, patch: Partial<HatadyTimelineFilter>): void {
	Object.assign(filter, patch);
}

export function hatadyTimelineFilterKey(filter: HatadyTimelineFilter): string {
	return JSON.stringify([filter.scope, filter.kind, filter.period.preset, filter.period.since ?? '', filter.period.until ?? '']);
}
