/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: サーバーの通知（backend の misc/hatask-reminder）と同じ期待値で、画面側の繰り返しを確かめる。
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { HataskPlannerEvent, HataskRecurrence } from '@/utility/hatask-planner-storage.js';
import { expandHataskEventOccurrences } from '@/utility/hatask-planner-recurrence.js';

type RecurrenceCase = { name: string; date: string; recurrence: HataskRecurrence; from: string; to: string; expected: string[] };
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), '../backend/test/fixtures/hatask-recurrence.json'), 'utf8')) as { cases: RecurrenceCase[] };

describe('Hatask の繰り返し（backend と共通の期待値）', () => {
	test('期待値が読み込めている', () => {
		expect(fixture.cases).toHaveLength(22);
	});

	test.each(fixture.cases)('$name', ({ date, recurrence, from, to, expected }) => {
		const event: HataskPlannerEvent = {
			id: 'event-a', title: '定例', date, dateEnd: date, visibility: 'private',
			rsvp: false, notify: false, notifyTimings: [], allDay: true, archivedAt: null, recurrence,
		};
		expect(expandHataskEventOccurrences([event], from, to).map(item => item.date)).toEqual(expected);
	});
});
