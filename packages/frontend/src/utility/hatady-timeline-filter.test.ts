/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	createHatadyTimelineFilter,
	hatadyTimelineCustomValid,
	hatadyTimelineDirection,
	hatadyTimelineFilterKey,
	hatadyTimelineInRange,
	hatadyTimelinePeriodLabel,
	hatadyTimelinePeriodRange,
	updateHatadyTimelineFilter,
} from '@/utility/hatady-timeline-filter.js';

// 2026-11-26 は木曜日
const NOW = new Date(2026, 10, 26, 15, 30);

// 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUIS* / UI*)
describe('Hatady タイムラインの絞り込み', () => {
	test('期間：今日・今週（月曜はじまり）・今月・日付の指定（終わりの日は 23:59:59.999 まで）', () => {
		expect(hatadyTimelinePeriodRange({ preset: 'all' }, NOW)).toEqual({});
		expect(hatadyTimelinePeriodRange({ preset: 'today' }, NOW)).toEqual({ sinceDate: new Date(2026, 10, 26).getTime() });
		expect(hatadyTimelinePeriodRange({ preset: 'week' }, NOW)).toEqual({ sinceDate: new Date(2026, 10, 23).getTime() });
		expect(hatadyTimelinePeriodRange({ preset: 'week' }, new Date(2026, 10, 29, 9))).toEqual({ sinceDate: new Date(2026, 10, 23).getTime() });
		expect(hatadyTimelinePeriodRange({ preset: 'month' }, NOW)).toEqual({ sinceDate: new Date(2026, 10, 1).getTime() });
		expect(hatadyTimelinePeriodRange({ preset: 'custom', since: '2026-11-01', until: '2026-11-03' }, NOW)).toEqual({ sinceDate: new Date(2026, 10, 1).getTime(), untilDate: new Date(2026, 10, 3, 23, 59, 59, 999).getTime() });
		expect(hatadyTimelinePeriodRange({ preset: 'custom', until: '2026-11-03' }, NOW)).toEqual({ untilDate: new Date(2026, 10, 3, 23, 59, 59, 999).getTime() });
		expect(hatadyTimelinePeriodRange({ preset: 'custom', since: 'bad' }, NOW)).toEqual({});
	});

	test('期間の中か（届いた記録を足すかどうか）', () => {
		const range = hatadyTimelinePeriodRange({ preset: 'custom', since: '2026-11-01', until: '2026-11-03' }, NOW);
		expect(hatadyTimelineInRange(new Date(2026, 10, 2, 12).toISOString(), range)).toBe(true);
		expect(hatadyTimelineInRange(new Date(2026, 9, 31, 23).toISOString(), range)).toBe(false);
		expect(hatadyTimelineInRange(new Date(2026, 10, 4, 0).toISOString(), range)).toBe(false);
		expect(hatadyTimelineInRange('not a date', range)).toBe(true);
	});

	test('期間の名前と、日付の指定が使えるか', () => {
		expect(hatadyTimelinePeriodLabel({ preset: 'week' })).toBe('今週');
		expect(hatadyTimelinePeriodLabel({ preset: 'custom', since: '2026-11-01', until: '2026-11-03' })).toBe('11月1日〜11月3日');
		expect(hatadyTimelinePeriodLabel({ preset: 'custom', since: '2026-11-01', until: '2026-11-01' })).toBe('11月1日');
		expect(hatadyTimelinePeriodLabel({ preset: 'custom', since: '2026-11-01' })).toBe('11月1日〜');
		expect(hatadyTimelineCustomValid('', '')).toBe(false);
		expect(hatadyTimelineCustomValid('2026-11-03', '2026-11-01')).toBe(false);
		expect(hatadyTimelineCustomValid('2026-11-01', '')).toBe(true);
	});

	test('切り替えの向き（並びで後ろへ進むなら 1）と、変わったかどうかの印', () => {
		const before = createHatadyTimelineFilter();
		expect(hatadyTimelineDirection(before, { ...before, scope: 'following' })).toBe(1);
		expect(hatadyTimelineDirection(before, { ...before, scope: 'mine' })).toBe(-1);
		expect(hatadyTimelineDirection(before, { ...before, kind: 'movie' })).toBe(1);
		expect(hatadyTimelineDirection({ ...before, kind: 'cooking' }, { ...before, kind: 'study' })).toBe(-1);
		expect(hatadyTimelineDirection(before, { ...before, period: { preset: 'today' } })).toBe(1);
		const key = hatadyTimelineFilterKey(before);
		updateHatadyTimelineFilter(before, { period: { preset: 'custom', since: '2026-11-01' } });
		expect(hatadyTimelineFilterKey(before)).not.toBe(key);
		expect(before.period).toEqual({ preset: 'custom', since: '2026-11-01' });
	});
});
