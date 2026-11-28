/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	collectHataskEventReminders,
	collectHataskRsvpReminders,
	collectHataskTodoReminders,
	getHataskLocalInstant,
	getHataskReminderTimeZone,
	getNextHataskEventReminderAt,
	getNextHataskRsvpReminderAt,
	getNextHataskTodoReminderAt,
	isHataskRsvpReminderEnabled,
	isHataskTodoReminderEnabled,
	listHataskOccurrenceDates,
	planHataskReminderDeliveries,
} from '@/misc/hatask-reminder.js';

type RecurrenceCase = { name: string; date: string; recurrence: unknown; from: string; to: string; expected: string[] };
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), 'test/fixtures/hatask-recurrence.json'), 'utf8')) as { cases: RecurrenceCase[] };

const TOKYO = 'Asia/Tokyo';
const NEW_YORK = 'America/New_York';
const at = (iso: string) => Date.parse(iso);
const iso = (time: number | null) => time == null ? null : new Date(time).toISOString();

const event = {
	id: 'event-a', title: '定例', emoji: '💼', date: '2026-11-25', dateEnd: '2026-11-25', timeStart: '14:00', timeEnd: '15:00',
	allDay: false, notify: true, notifyTimings: ['15分前', '30分前'], recurrence: { frequency: 'none', interval: 1 }, archivedAt: null,
};
const todo = { id: 'todo-a', text: '提出', done: false, due: '2026-11-25', time: '18:00', archivedAt: null };
const dayStart = at('2026-11-24T00:00:00Z');

/** 24時間の切り捨てに掛からないよう、短く区切って集める */
function collectFired(events: unknown, timeZone: string, from: string, to: string): string[] {
	const fired: string[] = [];
	for (let time = at(from); time < at(to); time += 3_600_000) {
		for (const reminder of collectHataskEventReminders(events, timeZone, time, Math.min(time + 3_600_000, at(to)))) {
			fired.push(`${iso(reminder.fireAt)} ${reminder.timing}`);
		}
	}
	return fired;
}

describe('繰り返し（frontend と共通の期待値）', () => {
	test('期待値が読み込めている', () => {
		expect(fixture.cases).toHaveLength(22);
		expect(fixture.cases.filter(item => item.expected.length > 1).length).toBeGreaterThanOrEqual(15);
	});

	test.each(fixture.cases)('$name', ({ date, recurrence, from, to, expected }) => {
		expect(listHataskOccurrenceDates(date, recurrence, from, to)).toEqual(expected);
	});

	test('不正な項目は、その項目だけ無視する', () => {
		const list = (recurrence: unknown) => listHataskOccurrenceDates('2026-11-24', recurrence, '2026-11-24', '2026-11-26');
		const daily = ['2026-11-24', '2026-11-25', '2026-11-26'];
		expect(list({ frequency: 'daily', interval: 0 })).toEqual(daily);
		expect(list({ frequency: 'daily', interval: 1, until: 'soon' })).toEqual(daily);
		expect(list({ frequency: 'daily', interval: 1, count: -1 })).toEqual(daily);
		for (const recurrence of [undefined, null, 'daily', [], { frequency: 'hourly', interval: 1 }]) expect(list(recurrence)).toEqual(['2026-11-24']);
		// 重複・範囲外の曜日は曜日の指定ごと無視され、開始日の曜日になる
		for (const weekdays of [[2, 2, 4], [2, 4, 7], ['2', 4], 2]) {
			expect(listHataskOccurrenceDates('2026-11-24', { frequency: 'weekly', interval: 1, weekdays }, '2026-11-24', '2026-12-01')).toEqual(['2026-11-24', '2026-12-01']);
		}
	});

	test('極端な間隔でも止まる', () => {
		for (const frequency of ['daily', 'weekly', 'monthly', 'yearly']) {
			expect(listHataskOccurrenceDates('2026-11-24', { frequency, interval: Number.MAX_SAFE_INTEGER }, '2026-11-24', '9999-12-31')).toEqual(['2026-11-24']);
		}
		expect(listHataskOccurrenceDates('2026-11-24', { frequency: 'daily', interval: 1 }, '2026-11-24', '9999-12-31').length).toBe(2000);
	});
});

describe('現地時刻', () => {
	test('日本時間と、夏時間のある地域', () => {
		expect(iso(getHataskLocalInstant('2026-11-25', '14:00', TOKYO))).toBe('2026-11-25T05:00:00.000Z');
		expect(iso(getHataskLocalInstant('2026-03-07', '12:00', NEW_YORK))).toBe('2026-03-07T17:00:00.000Z');
		expect(iso(getHataskLocalInstant('2026-03-08', '12:00', NEW_YORK))).toBe('2026-03-08T16:00:00.000Z');
	});

	test('存在しない時刻は飛ばされた分だけ後ろ、2回ある時刻は先のほう', () => {
		expect(iso(getHataskLocalInstant('2026-03-08', '02:30', NEW_YORK))).toBe('2026-03-08T07:30:00.000Z');
		expect(iso(getHataskLocalInstant('2026-11-01', '01:30', NEW_YORK))).toBe('2026-11-01T05:30:00.000Z');
		// 30分だけずれる地域
		expect(iso(getHataskLocalInstant('2026-10-04', '02:15', 'Australia/Lord_Howe'))).toBe('2026-10-03T15:45:00.000Z');
	});

	test('読めない日付・時刻は null', () => {
		for (const [date, time] of [['2026-02-30', '09:00'], ['2026-2-3', '09:00'], ['2026-11-25', '24:00'], ['2026-11-25', '9:00'], ['2026-11-25', '']]) {
			expect(getHataskLocalInstant(date, time, TOKYO)).toBeNull();
		}
	});

	test('タイムゾーンはきもちリマインダーと共用し、未設定・不正なら日本時間', () => {
		expect(getHataskReminderTimeZone({ moodRemindTimeZone: NEW_YORK })).toBe(NEW_YORK);
		for (const settings of [undefined, null, [], {}, { moodRemindTimeZone: '' }, { moodRemindTimeZone: '+09:00' }, { moodRemindTimeZone: 'Mars/Base' }, { moodRemindTimeZone: 9 }]) {
			expect(getHataskReminderTimeZone(settings)).toBe(TOKYO);
		}
	});
});

describe('予定の通知時刻', () => {
	test('4つのタイミング', () => {
		const all = { ...event, notifyTimings: ['15分前', '30分前', '1時間前', '1日前'] };
		expect(collectFired([all], TOKYO, '2026-11-24T00:00:00Z', '2026-11-26T00:00:00Z')).toEqual([
			'2026-11-24T05:00:00.000Z 1日前',
			'2026-11-25T04:00:00.000Z 1時間前',
			'2026-11-25T04:30:00.000Z 30分前',
			'2026-11-25T04:45:00.000Z 15分前',
		]);
	});

	test('終日・時刻なしは 9:00 を基準にする', () => {
		for (const patch of [{ allDay: true }, { timeStart: '' }, { timeStart: undefined }]) {
			expect(collectFired([{ ...event, ...patch, notifyTimings: ['15分前'] }], TOKYO, '2026-11-24T00:00:00Z', '2026-11-26T00:00:00Z')).toEqual(['2026-11-24T23:45:00.000Z 15分前']);
		}
	});

	test('通知の内容と、時刻を含む鍵', () => {
		expect(collectHataskEventReminders([event], TOKYO, at('2026-11-25T04:44:00Z'), at('2026-11-25T04:45:00Z'))).toEqual([{
			kind: 'event', source: 'event', key: 'hatask-event:event-a:2026-11-25T14:00:15分前', fireAt: at('2026-11-25T04:45:00Z'), startAt: at('2026-11-25T05:00:00Z'),
			eventId: 'event-a', title: '定例', emoji: '💼', timing: '15分前', date: '2026-11-25', timeStart: '14:00', timeEnd: '15:00',
		}]);
		// 時刻を動かした予定は別の通知になる
		const moved = collectHataskEventReminders([{ ...event, timeStart: '16:00' }], TOKYO, at('2026-11-25T06:44:00Z'), at('2026-11-25T06:45:00Z'));
		expect(moved.map(item => item.key)).toEqual(['hatask-event:event-a:2026-11-25T16:00:15分前']);
	});

	test('範囲は「より後」から「以前」まで', () => {
		const fire = at('2026-11-25T04:45:00Z');
		const collect = (after: number, until: number) => collectHataskEventReminders([{ ...event, notifyTimings: ['15分前'] }], TOKYO, after, until).length;
		expect(collect(fire - 1, fire)).toBe(1);
		expect(collect(fire, fire + 60_000)).toBe(0);
		expect(collect(fire - 60_000, fire - 1)).toBe(0);
	});

	test('通知しない予定・壊れた予定は、その1件だけ飛ばす', () => {
		const collect = (value: unknown) => collectHataskEventReminders(value, TOKYO, at('2026-11-25T04:00:00Z'), at('2026-11-25T05:00:00Z')).map(item => item.eventId);
		const bad = [
			null, 'event', [], {},
			{ ...event, id: 'off', notify: false }, { ...event, id: 'no-timing', notifyTimings: [] }, { ...event, id: 'unknown-timing', notifyTimings: ['3分前'] },
			{ ...event, id: 'timing-type', notifyTimings: '15分前' }, { ...event, id: 'archived', archivedAt: '2026-11-01T00:00:00Z' },
			{ ...event, id: 'deleting', publicSyncState: 'deleting-local' }, { ...event, id: '' }, { ...event, id: 'no-title', title: 1 },
			{ ...event, id: 'bad-date', date: '2026-13-01' }, { ...event, id: 'bad-time', timeStart: '25:00' }, { ...event, id: 'year', date: '99999-01-01' },
		];
		expect(collect(bad)).toEqual([]);
		// 陽性対照: 同じ並びに正しい予定を混ぜると、それだけが拾われる
		expect(collect([...bad, event])).toEqual(['event-a', 'event-a']);
		// 共有をやめる途中の予定は、自分の予定として残る
		expect(collect([{ ...event, publicSyncState: 'deleting' }])).toEqual(['event-a', 'event-a']);
		for (const value of [undefined, null, {}, 'events']) expect(collect(value)).toEqual([]);
	});

	test('同じタイミングが重複していても1件', () => {
		expect(collectHataskEventReminders([{ ...event, notifyTimings: ['15分前', '15分前'] }], TOKYO, dayStart, at('2026-11-25T04:45:00Z'))).toHaveLength(1);
	});

	test('繰り返しは回ごとに届き、夏時間をまたいでも現地の時刻を保つ', () => {
		const daily = { ...event, date: '2026-03-06', timeStart: '12:00', notifyTimings: ['15分前'], recurrence: { frequency: 'daily', interval: 1 } };
		expect(collectFired([daily], NEW_YORK, '2026-03-07T00:00:00Z', '2026-03-10T00:00:00Z')).toEqual([
			'2026-03-07T16:45:00.000Z 15分前', '2026-03-08T15:45:00.000Z 15分前', '2026-03-09T15:45:00.000Z 15分前',
		]);
		expect(collectFired([{ ...daily, recurrence: { ...daily.recurrence, until: '2026-03-08' } }], NEW_YORK, '2026-03-07T00:00:00Z', '2026-03-10T00:00:00Z')).toHaveLength(2);
	});
});

describe('予定の次の通知', () => {
	test('残っているタイミングのうち最も早いもの', () => {
		const all = [{ ...event, notifyTimings: ['15分前', '1日前'] }];
		expect(iso(getNextHataskEventReminderAt(all, TOKYO, dayStart))).toBe('2026-11-24T05:00:00.000Z');
		expect(iso(getNextHataskEventReminderAt(all, TOKYO, at('2026-11-24T05:00:00Z')))).toBe('2026-11-25T04:45:00.000Z');
		expect(getNextHataskEventReminderAt(all, TOKYO, at('2026-11-25T04:45:00Z'))).toBeNull();
	});

	test('何年も先の予定・遠い過去からの繰り返し', () => {
		expect(iso(getNextHataskEventReminderAt([{ ...event, date: '2036-01-01' }], TOKYO, dayStart))).toBe('2036-01-01T04:30:00.000Z');
		expect(iso(getNextHataskEventReminderAt([{ ...event, date: '1990-11-25', recurrence: { frequency: 'yearly', interval: 1 } }], TOKYO, dayStart))).toBe('2026-11-25T04:30:00.000Z');
		expect(iso(getNextHataskEventReminderAt([{ ...event, date: '2024-02-29', recurrence: { frequency: 'yearly', interval: 4 } }], TOKYO, dayStart))).toBe('2028-02-29T04:30:00.000Z');
	});

	test('夏時間で1日が23時間になる日も、次の回の「1日前」を見落とさない', () => {
		const near = { ...event, id: 'near', date: '2026-03-07', timeStart: '11:45', notifyTimings: ['15分前'] };
		const daily = { ...event, id: 'daily', date: '2026-03-01', timeStart: '12:00', notifyTimings: ['1日前'], recurrence: { frequency: 'daily', interval: 1 } };
		expect(iso(getNextHataskEventReminderAt([near], NEW_YORK, at('2026-03-07T15:00:00Z')))).toBe('2026-03-07T16:30:00.000Z');
		expect(iso(getNextHataskEventReminderAt([near, daily], NEW_YORK, at('2026-03-07T15:00:00Z')))).toBe('2026-03-07T16:00:00.000Z');
	});

	test('次の通知をたどった結果が、集めた結果と一致する', () => {
		const events = [
			{ ...event, id: 'a', date: '2026-10-25', timeStart: '00:10', notifyTimings: ['15分前', '1時間前', '1日前'], recurrence: { frequency: 'daily', interval: 2 } },
			{ ...event, id: 'b', date: '2026-01-31', timeStart: '23:50', notifyTimings: ['30分前'], recurrence: { frequency: 'monthly', interval: 1 } },
			{ ...event, id: 'c', date: '2026-10-07', timeStart: '01:30', notifyTimings: ['15分前', '1日前'], recurrence: { frequency: 'weekly', interval: 2, weekdays: [0, 3] } },
			{ ...event, id: 'd', date: '2026-11-05', allDay: true, notifyTimings: ['1時間前'] },
		];
		for (const timeZone of [TOKYO, NEW_YORK, 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
			const from = '2026-10-25T00:00:00Z';
			const to = '2026-12-05T00:00:00Z';
			const collected = [...new Set(collectFired(events, timeZone, from, to).map(item => item.slice(0, 24)))];
			const walked: string[] = [];
			let next = getNextHataskEventReminderAt(events, timeZone, at(from));
			// 同じ時刻を返し続ける不具合でテストが終わらなくなるのを防ぐ
			while (next != null && next <= at(to) && walked.length <= collected.length) {
				walked.push(new Date(next).toISOString());
				next = getNextHataskEventReminderAt(events, timeZone, next);
			}
			expect(collected.length).toBeGreaterThan(50);
			expect(walked).toEqual(collected);
		}
	});

	test('予定が5万件あっても、次の時刻をすぐに求められる', () => {
		const events = Array.from({ length: 50_000 }, (_, i) => ({
			...event, id: `event-${i}`, date: '2000-01-01', timeStart: `${String(i % 24).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`,
			notifyTimings: ['15分前', '30分前', '1時間前', '1日前'], recurrence: { frequency: 'daily', interval: 1 },
		}));
		const started = performance.now();
		expect(getNextHataskEventReminderAt(events, TOKYO, dayStart)).not.toBeNull();
		expect(performance.now() - started).toBeLessThan(5000);
	});
});

describe('参加する共有予定の通知', () => {
	const shared = { id: 'event-a', ownerId: 'owner', title: '花見', emoji: '🌸', date: '2026-11-25', timeStart: '14:00', timeEnd: '15:00', allDay: false, deliverable: true };
	const zones = (zone: string) => new Map([['owner', zone]]);
	const collect = (events: typeof shared[], timeZones: Map<string, string>, from: string, to: string) => {
		const fired: string[] = [];
		for (let time = at(from); time < at(to); time += 3_600_000) {
			for (const reminder of collectHataskRsvpReminders(events, timeZones, time, time + 3_600_000)) fired.push(`${iso(reminder.fireAt)} ${reminder.timing}`);
		}
		return fired;
	};

	test('初期オン。明示的にオフにしたときだけ届かない', () => {
		for (const settings of [undefined, null, {}, { rsvpRemind: true }, { rsvpRemind: 'false' }]) expect(isHataskRsvpReminderEnabled(settings)).toBe(true);
		expect(isHataskRsvpReminderEnabled({ rsvpRemind: false })).toBe(false);
	});

	test('1日前と30分前に、主催者の地域の時刻で届く', () => {
		expect(collect([shared], zones(TOKYO), '2026-11-24T00:00:00Z', '2026-11-26T00:00:00Z')).toEqual(['2026-11-24T05:00:00.000Z 1日前', '2026-11-25T04:30:00.000Z 30分前']);
		expect(collect([shared], zones(NEW_YORK), '2026-11-24T00:00:00Z', '2026-11-26T00:00:00Z')).toEqual(['2026-11-24T19:00:00.000Z 1日前', '2026-11-25T18:30:00.000Z 30分前']);
		// 主催者の設定がなければ日本時間
		expect(collect([shared], new Map(), '2026-11-24T00:00:00Z', '2026-11-26T00:00:00Z')).toHaveLength(2);
		expect(collect([{ ...shared, allDay: true }], zones(TOKYO), '2026-11-23T23:00:00Z', '2026-11-26T00:00:00Z')).toEqual(['2026-11-24T00:00:00.000Z 1日前', '2026-11-24T23:30:00.000Z 30分前']);
	});

	test('主催者の地域が混ざっていても、次の通知は最も早いもの', () => {
		const events = [{ ...shared, id: 'ny', ownerId: 'ny' }, shared];
		const timeZones = new Map([['ny', NEW_YORK], ['owner', TOKYO]]);
		expect(iso(getNextHataskRsvpReminderAt(events, timeZones, dayStart))).toBe('2026-11-24T05:00:00.000Z');
		expect(iso(getNextHataskRsvpReminderAt(events, timeZones, at('2026-11-25T04:30:00Z')))).toBe('2026-11-25T18:30:00.000Z');
		expect(getNextHataskRsvpReminderAt(events, timeZones, at('2026-11-25T18:30:00Z'))).toBeNull();
		expect(getNextHataskRsvpReminderAt([], timeZones, dayStart)).toBeNull();
	});

	test('届けられない予定は集めないが、次に調べる時刻には残す', () => {
		const hidden = [{ ...shared, deliverable: false }];
		expect(collect(hidden, zones(TOKYO), '2026-11-24T00:00:00Z', '2026-11-26T00:00:00Z')).toEqual([]);
		expect(iso(getNextHataskRsvpReminderAt(hidden, zones(TOKYO), dayStart))).toBe('2026-11-24T05:00:00.000Z');
	});

	test('自分の予定と鍵・まとめ・重複の判定を分ける', () => {
		const now = at('2026-11-25T04:30:00Z');
		const own = Array.from({ length: 6 }, (_, i) => ({ ...event, id: `event-${i}`, notifyTimings: ['30分前'] }));
		const joined = Array.from({ length: 6 }, (_, i) => ({ ...shared, id: `event-${i}` }));
		const plan = (count: number) => planHataskReminderDeliveries([
			...collectHataskEventReminders(own.slice(0, count), TOKYO, now - 1, now),
			...collectHataskRsvpReminders(joined.slice(0, count), zones(TOKYO), now - 1, now),
		], now);
		expect(plan(1).map(item => item.key).sort()).toEqual(['hatask-event:event-0:2026-11-25T14:00:30分前', 'hatask-rsvp:event-0:2026-11-25T14:00:30分前']);
		expect(plan(5).map(item => item.type)).toEqual(Array(10).fill('single'));
		expect(plan(6).map(item => [item.type, item.key]).sort()).toEqual([['batch', `hatask-batch:event:${now / 60_000}`], ['batch', `hatask-batch:rsvp:${now / 60_000}`]]);
	});
});

describe('ToDo の通知', () => {
	test('設定は初期オフ', () => {
		expect(isHataskTodoReminderEnabled({ todoRemind: true })).toBe(true);
		for (const settings of [undefined, null, {}, { todoRemind: false }, { todoRemind: 'true' }]) expect(isHataskTodoReminderEnabled(settings)).toBe(false);
	});

	test('時刻ありはその時刻に1件', () => {
		expect(collectHataskTodoReminders([todo], TOKYO, at('2026-11-25T08:59:00Z'), at('2026-11-25T09:00:00Z'))).toEqual([
			{ kind: 'todo', key: 'hatask-todo:todo-a:2026-11-25T18:00', fireAt: at('2026-11-25T09:00:00Z'), todoId: 'todo-a', text: '提出', date: '2026-11-25', time: '18:00' },
		]);
	});

	test('時刻なしは当日 9:00 にまとめて1件。時刻ありは含めない', () => {
		const todos = [todo, ...['一', '二', '三', '四'].map(text => ({ ...todo, id: text, text, time: '' }))];
		expect(collectHataskTodoReminders(todos, TOKYO, at('2026-11-24T23:59:00Z'), at('2026-11-25T00:00:00Z'))).toEqual([
			{ kind: 'todo-day', key: 'hatask-todo-day:2026-11-25', fireAt: at('2026-11-25T00:00:00Z'), date: '2026-11-25', count: 4, texts: ['一', '二', '三'] },
		]);
	});

	test('完了・アーカイブ・期日なし・壊れた ToDo は飛ばす', () => {
		const collect = (value: unknown) => collectHataskTodoReminders(value, TOKYO, at('2026-11-25T08:00:00Z'), at('2026-11-25T09:00:00Z')).length;
		const bad = [
			null, {}, { ...todo, done: true }, { ...todo, archivedAt: '2026-11-01T00:00:00Z' }, { ...todo, due: undefined }, { ...todo, due: '' },
			{ ...todo, due: '2026-02-30' }, { ...todo, time: '18時' }, { ...todo, id: '' }, { ...todo, text: null },
		];
		expect(collect(bad)).toBe(0);
		expect(collect([...bad, todo])).toBe(1);
	});

	test('次の通知。期日を過ぎた ToDo は待たない', () => {
		const todos = [{ ...todo, id: 'old', due: '2026-11-01' }, todo, { ...todo, id: 'day', time: undefined }];
		expect(iso(getNextHataskTodoReminderAt(todos, TOKYO, dayStart))).toBe('2026-11-25T00:00:00.000Z');
		expect(iso(getNextHataskTodoReminderAt(todos, TOKYO, at('2026-11-25T00:00:00Z')))).toBe('2026-11-25T09:00:00.000Z');
		expect(getNextHataskTodoReminderAt(todos, TOKYO, at('2026-11-25T09:00:00Z'))).toBeNull();
	});
});

describe('届けるものを決める', () => {
	const fire = at('2026-11-25T04:45:00Z');
	const plan = (events: unknown, after: number, now: number) => planHataskReminderDeliveries(collectHataskEventReminders(events, TOKYO, after, now), now);

	test('開始前なら遅れても届け、開始後は捨てる', () => {
		const one = [{ ...event, notifyTimings: ['15分前'] }];
		expect(plan(one, fire - 60_000, fire)).toMatchObject([{ type: 'single', late: false }]);
		expect(plan(one, fire - 60_000, fire + 119_999)).toMatchObject([{ late: false }]);
		expect(plan(one, fire - 60_000, fire + 120_000)).toMatchObject([{ late: true }]);
		expect(plan(one, fire - 60_000, fire + 15 * 60_000 - 1)).toHaveLength(1);
		expect(plan(one, fire - 60_000, fire + 15 * 60_000)).toEqual([]);
	});

	test('同じ予定の複数のタイミングは、最も新しい1件だけ', () => {
		const result = plan([event], fire - 3_600_000, fire);
		expect(result.map(item => item.key)).toEqual(['hatask-event:event-a:2026-11-25T14:00:15分前']);
		// 別の予定はまとめない
		expect(plan([event, { ...event, id: 'event-b' }], fire - 3_600_000, fire)).toHaveLength(2);
	});

	test('繰り返しの別の回はまとめない', () => {
		const daily = { ...event, notifyTimings: ['15分前', '1日前'], timeStart: '14:00', recurrence: { frequency: 'daily', interval: 1 } };
		// 14:00 の1日前の通知（翌日の回）と、15分前の通知（当日の回）
		expect(plan([daily], at('2026-11-25T04:30:00Z'), at('2026-11-25T04:59:00Z')).map(item => item.key)).toEqual(['hatask-event:event-a:2026-11-25T14:00:15分前']);
		const both = planHataskReminderDeliveries([
			...collectHataskEventReminders([daily], TOKYO, fire - 1, fire),
			...collectHataskEventReminders([daily], TOKYO, at('2026-11-25T04:59:00Z'), at('2026-11-25T05:00:00Z')),
		], fire);
		expect(both.map(item => item.key)).toEqual(['hatask-event:event-a:2026-11-25T14:00:15分前', 'hatask-event:event-a:2026-11-26T14:00:1日前']);
	});

	test('同じ分・同じ種類で6件以上なら1件にまとめ、5件まではそのまま', () => {
		const many = (count: number) => Array.from({ length: count }, (_, i) => ({ ...event, id: `event-${i}`, notifyTimings: ['15分前'] }));
		expect(plan(many(5), fire - 60_000, fire).map(item => item.type)).toEqual(Array(5).fill('single'));
		const batch = [{ type: 'batch', key: `hatask-batch:event:${fire / 60_000}`, kind: 'event', count: 6 }];
		expect(plan(many(6), fire - 60_000, fire)).toEqual(batch);
		// 遅れて再実行しても鍵が変わらない
		expect(plan(many(6), fire - 60_000, fire + 5 * 60_000)).toEqual(batch);
	});

	test('再実行までに一部が古くなっても、個別の通知に戻らない', () => {
		const events = [
			...Array.from({ length: 5 }, (_, i) => ({ ...event, id: `short-${i}`, notifyTimings: ['15分前'] })),
			{ ...event, id: 'long', timeStart: '14:15', notifyTimings: ['30分前'] },
		];
		const first = plan(events, fire - 60_000, fire);
		expect(first).toMatchObject([{ type: 'batch', count: 6 }]);
		expect(plan(events, fire - 60_000, fire + 20 * 60_000)).toEqual([{ ...first[0], count: 1 }]);
		expect(plan(events, fire - 60_000, fire + 30 * 60_000)).toEqual([]);
	});

	test('予定と ToDo は別々に数える', () => {
		const events = Array.from({ length: 3 }, (_, i) => ({ ...event, id: `event-${i}`, timeStart: '18:15', notifyTimings: ['15分前'] }));
		const todos = Array.from({ length: 3 }, (_, i) => ({ ...todo, id: `todo-${i}` }));
		const now = at('2026-11-25T09:00:00Z');
		const reminders = [...collectHataskEventReminders(events, TOKYO, now - 60_000, now), ...collectHataskTodoReminders(todos, TOKYO, now - 60_000, now)];
		expect(planHataskReminderDeliveries(reminders, now).map(item => item.type)).toEqual(Array(6).fill('single'));
	});

	test('ToDo は120分まで遅れて届ける', () => {
		const fireAt = at('2026-11-25T09:00:00Z');
		const reminders = collectHataskTodoReminders([todo], TOKYO, fireAt - 1, fireAt);
		expect(planHataskReminderDeliveries(reminders, fireAt + 120 * 60_000 - 1)).toMatchObject([{ type: 'single', late: false }]);
		expect(planHataskReminderDeliveries(reminders, fireAt + 120 * 60_000)).toEqual([]);
	});
});
