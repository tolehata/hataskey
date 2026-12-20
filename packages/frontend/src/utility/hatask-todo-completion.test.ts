/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import type { HataskPlannerTodo } from '@/utility/hatask-planner-storage.js';
import { completeHataskTodos, skipHataskTodos, undoSkippedHataskTodos } from '@/utility/hatask-todo-completion.js';

function makeTodo(overrides: Partial<HataskPlannerTodo> = {}): HataskPlannerTodo {
	return {
		id: 'todo-1',
		text: '毎日の習慣',
		done: false,
		due: '2026-12-01',
		priority: 'none',
		subtasks: [{ id: 'sub-1', text: '準備', done: true }],
		recurrence: { frequency: 'daily', interval: 1, anchorDate: '2026-12-01' },
		position: 1,
		archivedAt: null,
		...overrides,
	};
}

describe('Hatask todo skip and completion flow', () => {
	test('skipping 12/1 on 12/2 replaces due with 12/2 without leaving completed history, then completing 12/2 creates 12/3', () => {
		const source = [makeTodo()];
		const skipped = skipHataskTodos(source, ['todo-1'], { now: new Date('2026-12-02T09:00:00+09:00') });

		expect(skipped.undo).toHaveLength(1);
		expect(skipped.next).toHaveLength(1);
		expect(skipped.next[0]).toMatchObject({
			id: 'todo-1',
			done: false,
			due: '2026-12-02',
			archivedAt: null,
			subtasks: [{ id: 'sub-1', text: '準備', done: false }],
		});
		expect(skipped.next[0].doneAt).toBeUndefined();

		const completed = completeHataskTodos(skipped.next, ['todo-1'], {
			now: new Date('2026-12-02T10:00:00+09:00'),
			generateId: () => 'todo-2',
		});
		expect(completed.next).toHaveLength(2);
		expect(completed.next[0]).toMatchObject({ id: 'todo-2', done: false, due: '2026-12-03', recurrenceParentId: 'todo-1' });
		expect(completed.next[1]).toMatchObject({ id: 'todo-1', done: true, due: '2026-12-02' });
	});

	test('ignores non-recurring, done, and archived todos when skipping', () => {
		const source = [
			makeTodo({ id: 'once', recurrence: { frequency: 'none', interval: 1 } }),
			makeTodo({ id: 'done', done: true }),
			makeTodo({ id: 'archived', archivedAt: '2026-12-01T00:00:00.000Z' }),
		];
		const skipped = skipHataskTodos(source, ['once', 'done', 'archived'], { now: new Date('2026-12-02T09:00:00+09:00') });
		expect(skipped.undo).toEqual([]);
		expect(skipped.next).toEqual(source);
	});

	test('undo restores single, chained, and final-occurrence skips without overwriting later edits', () => {
		const initial = [
			makeTodo({ id: 'daily', due: '2026-12-01' }),
			makeTodo({ id: 'final', due: '2026-12-01', recurrence: { frequency: 'daily', interval: 1, count: 1, anchorDate: '2026-12-01' } }),
		];

		const firstSkip = skipHataskTodos(initial, ['daily'], { now: new Date('2026-12-02T09:00:00+09:00') });
		const secondSkip = skipHataskTodos(firstSkip.next, ['daily'], { now: new Date('2026-12-02T09:00:00+09:00') });
		expect(secondSkip.next[0].due).toBe('2026-12-03');

		const restoredChained = undoSkippedHataskTodos(secondSkip.next, [...firstSkip.undo, ...secondSkip.undo]);
		expect(restoredChained.restored).toBe(2);
		expect(restoredChained.next[0].due).toBe('2026-12-01');
		expect(restoredChained.next[0].subtasks[0].done).toBe(true);

		const editedAfterSkip = firstSkip.next.map(todo => todo.id === 'daily' ? { ...todo, text: '変更済み' } : todo);
		const skippedUndoOnEdited = undoSkippedHataskTodos(editedAfterSkip, firstSkip.undo);
		expect(skippedUndoOnEdited.restored).toBe(0);
		expect(skippedUndoOnEdited.next[0].text).toBe('変更済み');

		const finalSkip = skipHataskTodos(initial, ['final'], { now: new Date('2026-12-02T09:00:00+09:00') });
		expect(finalSkip.next.map(todo => todo.id)).toEqual(['daily']);
		const restoredFinal = undoSkippedHataskTodos(finalSkip.next, finalSkip.undo);
		expect(restoredFinal.restored).toBe(1);
		expect(restoredFinal.next.map(todo => todo.id)).toEqual(['daily', 'final']);
	});
});
