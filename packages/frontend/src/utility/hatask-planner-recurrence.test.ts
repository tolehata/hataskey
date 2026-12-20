/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import type { HataskPlannerEvent, HataskPlannerTodo } from '@/utility/hatask-planner-storage.js';
import { createNextRecurringTodo, expandHataskEventOccurrences, nextRecurrenceDate, skipRecurringTodo } from '@/utility/hatask-planner-recurrence.js';

const baseEvent: HataskPlannerEvent = {
	id: 'event-a', title: '定例', date: '2026-01-31', dateEnd: '2026-02-01', visibility: 'private',
	rsvp: false, notify: false, notifyTimings: [], allDay: true, archivedAt: null,
	recurrence: { frequency: 'monthly', interval: 1 },
};

const baseTodo: HataskPlannerTodo = {
	id: 'todo-a', text: '週次', done: true, due: '2026-08-30', priority: 'medium', subtasks: [{ id: 'sub-a', text: '確認', done: true }],
	recurrence: { frequency: 'weekly', interval: 1 }, position: 2, archivedAt: null,
};

describe('Hatask planner recurrence', () => {
	test('monthly and yearly recurrences clamp end-of-month dates', () => {
		expect(nextRecurrenceDate('2026-01-31', { frequency: 'monthly', interval: 1 })).toBe('2026-02-28');
		expect(nextRecurrenceDate('2024-02-29', { frequency: 'yearly', interval: 1 })).toBe('2025-02-28');
	});

	test('weekly recurrence supports selected weekdays and until', () => {
		expect(nextRecurrenceDate('2026-08-31', { frequency: 'weekly', interval: 1, weekdays: [1, 3] })).toBe('2026-09-02');
		expect(nextRecurrenceDate('2026-08-31', { frequency: 'weekly', interval: 1, until: '2026-09-01' })).toBeNull();
	});

	test('event occurrences retain duration and stable source identity', () => {
		const occurrences = expandHataskEventOccurrences([baseEvent], '2026-01-01', '2026-04-30');
		expect(occurrences.map(event => [event.id, event.date, event.dateEnd])).toEqual([
			['event-a', '2026-01-31', '2026-02-01'],
			['event-a::2026-02-28', '2026-02-28', '2026-03-01'],
			['event-a::2026-03-31', '2026-03-31', '2026-04-01'],
			['event-a::2026-04-30', '2026-04-30', '2026-05-01'],
		]);
		expect(occurrences.every(event => event.sourceEventId === 'event-a')).toBe(true);
	});

	test('old daily recurrence fast-forwards into a distant visible range', () => {
		const event = { ...baseEvent, id: 'daily-old', date: '2020-01-01', dateEnd: '2020-01-01', recurrence: { frequency: 'daily' as const, interval: 1 } };
		const occurrences = expandHataskEventOccurrences([event], '2026-08-30', '2026-09-01', 10);
		expect(occurrences.map(item => item.date)).toEqual(['2026-08-30', '2026-08-31', '2026-09-01']);
	});

	test('old weekly recurrence with weekdays reaches a distant range without scanning from its start', () => {
		const event = { ...baseEvent, id: 'weekly-old', date: '1900-01-01', dateEnd: '1900-01-01', recurrence: { frequency: 'weekly' as const, interval: 2, weekdays: [1, 3] } };
		const occurrences = expandHataskEventOccurrences([event], '2026-08-30', '2026-09-30', 10);
		expect(occurrences.map(item => item.date)).toEqual(['2026-09-07', '2026-09-09', '2026-09-21', '2026-09-23']);
	});

	test('event recurrence count is an absolute limit even when the visible range is distant', () => {
		const event = { ...baseEvent, id: 'counted', date: '2026-01-01', dateEnd: '2026-01-01', recurrence: { frequency: 'daily' as const, interval: 1, count: 3 } };
		expect(expandHataskEventOccurrences([event], '2026-01-01', '2026-01-31').map(item => item.date)).toEqual([
			'2026-01-01',
			'2026-01-02',
			'2026-01-03',
		]);
		expect(expandHataskEventOccurrences([event], '2026-08-30', '2026-09-01')).toEqual([]);
	});

	test('completing a recurring todo creates a linked fresh occurrence', () => {
		const next = createNextRecurringTodo(baseTodo, 'todo-b', new Date('2026-08-30T12:00:00+09:00'));
		expect(next).toMatchObject({ id: 'todo-b', done: false, due: '2026-09-06', recurrenceParentId: 'todo-a', archivedAt: null });
		expect(next?.subtasks).toEqual([{ id: 'sub-a', text: '確認', done: false }]);
	});

	test('recurring todo stops after its count limit', () => {
		const first = createNextRecurringTodo({ ...baseTodo, recurrence: { ...baseTodo.recurrence, count: 2 } }, 'todo-b', new Date('2026-08-30T12:00:00+09:00'));
		expect(first).toMatchObject({ due: '2026-09-06', recurrence: { occurrenceIndex: 1, count: 2 } });
		if (first == null) throw new Error('first recurring Todo was not created');
		expect(createNextRecurringTodo(first, 'todo-c', new Date('2026-09-06T12:00:00+09:00'))).toBeNull();
		expect(createNextRecurringTodo({ ...baseTodo, recurrence: { ...baseTodo.recurrence, count: 1 } }, 'todo-b', new Date('2026-08-30T12:00:00+09:00'))).toBeNull();
	});

	test('skipping an overdue daily todo advances directly to today or later and preserves recurrence chain', () => {
		const daily: HataskPlannerTodo = {
			...baseTodo,
			id: 'daily-1',
			done: false,
			due: '2026-12-01',
			recurrence: { frequency: 'daily', interval: 1, anchorDate: '2026-12-01' },
		};
		const skippedNextDay = skipRecurringTodo(daily, new Date('2026-12-02T09:00:00+09:00'));
		expect(skippedNextDay).toMatchObject({
			id: 'daily-1',
			done: false,
			due: '2026-12-02',
			archivedAt: null,
			recurrence: { frequency: 'daily', interval: 1, anchorDate: '2026-12-01', occurrenceIndex: 1 },
		});
		expect(skippedNextDay?.subtasks).toEqual([{ id: 'sub-a', text: '確認', done: false }]);

		const completedAfterSkip = createNextRecurringTodo(
			{ ...skippedNextDay!, done: true },
			'daily-2',
			new Date('2026-12-02T10:00:00+09:00'),
		);
		expect(completedAfterSkip).toMatchObject({ id: 'daily-2', due: '2026-12-03', recurrence: { occurrenceIndex: 2 } });

		const skippedMultipleDays = skipRecurringTodo(daily, new Date('2026-12-05T09:00:00+09:00'));
		expect(skippedMultipleDays).toMatchObject({
			id: 'daily-1',
			due: '2026-12-05',
			recurrence: { anchorDate: '2026-12-01', occurrenceIndex: 4 },
		});
	});

	test('skipping a today or upcoming recurring todo advances by one occurrence', () => {
		const dailyToday: HataskPlannerTodo = {
			...baseTodo,
			id: 'daily-today',
			done: false,
			due: '2026-12-02',
			recurrence: { frequency: 'daily', interval: 1, anchorDate: '2026-12-01', occurrenceIndex: 1 },
		};
		expect(skipRecurringTodo(dailyToday, new Date('2026-12-02T09:00:00+09:00'))).toMatchObject({
			due: '2026-12-03',
			recurrence: { anchorDate: '2026-12-01', occurrenceIndex: 2 },
		});

		const dailyFuture: HataskPlannerTodo = {
			...baseTodo,
			id: 'daily-future',
			done: false,
			due: '2026-12-05',
			recurrence: { frequency: 'daily', interval: 1, anchorDate: '2026-12-05' },
		};
		expect(skipRecurringTodo(dailyFuture, new Date('2026-12-02T09:00:00+09:00'))).toMatchObject({
			due: '2026-12-06',
			recurrence: { anchorDate: '2026-12-05', occurrenceIndex: 1 },
		});
	});

	test('skipping overdue weekly, monthly, distant, and bounded recurring todos respects rules', () => {
		const weekly: HataskPlannerTodo = {
			...baseTodo,
			done: false,
			due: '2026-12-07',
			recurrence: { frequency: 'weekly', interval: 1, weekdays: [1, 3, 5], anchorDate: '2026-12-07' },
		};
		expect(skipRecurringTodo(weekly, new Date('2026-12-10T09:00:00+09:00'))).toMatchObject({
			due: '2026-12-11',
			recurrence: { occurrenceIndex: 2 },
		});

		const monthly: HataskPlannerTodo = {
			...baseTodo,
			done: false,
			due: '2026-01-31',
			recurrence: { frequency: 'monthly', interval: 1, anchorDate: '2026-01-31' },
		};
		expect(skipRecurringTodo(monthly, new Date('2026-03-15T09:00:00+09:00'))).toMatchObject({
			due: '2026-03-31',
			recurrence: { occurrenceIndex: 2 },
		});

		const distant: HataskPlannerTodo = {
			...baseTodo,
			done: false,
			due: '2020-01-01',
			recurrence: { frequency: 'daily', interval: 1, anchorDate: '2020-01-01' },
		};
		expect(skipRecurringTodo(distant, new Date('2026-12-08T09:00:00+09:00'))).toMatchObject({
			due: '2026-12-08',
		});

		expect(skipRecurringTodo({
			...baseTodo,
			done: false,
			due: '2026-12-01',
			recurrence: { frequency: 'daily', interval: 1, until: '2026-12-03', anchorDate: '2026-12-01' },
		}, new Date('2026-12-05T09:00:00+09:00'))).toBeNull();

		expect(skipRecurringTodo({
			...baseTodo,
			done: false,
			due: '2026-12-01',
			recurrence: { frequency: 'daily', interval: 1, count: 2, anchorDate: '2026-12-01' },
		}, new Date('2026-12-05T09:00:00+09:00'))).toBeNull();

		expect(skipRecurringTodo({
			...baseTodo,
			done: false,
			recurrence: { frequency: 'none', interval: 1 },
		}, new Date('2026-12-05T09:00:00+09:00'))).toBeNull();
	});
});
