/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataskPlannerTodo } from '@/utility/hatask-planner-storage.js';
import { createNextRecurringTodo, skipRecurringTodo } from '@/utility/hatask-planner-recurrence.js';

/** 完了の取り消しに使う、完了前後と繰り返しで生成した次回分の記録。 */
export type HataskTodoCompletionUndo = { before: HataskPlannerTodo; after: HataskPlannerTodo; generated?: HataskPlannerTodo };

/** スキップの取り消しに使う、スキップ前後と元の位置の記録。 */
export type HataskTodoSkipUndo = { before: HataskPlannerTodo; after?: HataskPlannerTodo; index: number };

export function clonePlannerTodo(todo: HataskPlannerTodo): HataskPlannerTodo {
	return { ...todo, subtasks: (todo.subtasks || []).map(subtask => ({ ...subtask })), recurrence: { ...(todo.recurrence || { frequency: 'none', interval: 1 }) } };
}

export function generateHataskTodoId(): string {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/**
 * ToDoを完了にした次の一覧を作る。Hatask本体と Hataskey UI 3 の右ペインで共有する。
 * 「今日終わった分」を数えるため完了時刻を残し、繰り返しToDoは次回分をまだ作っていなければ先頭に加える。
 * ⚠️過去に完了した分には doneAt が無い(遡って埋められない)。その分は今日の件数に入らない。
 */
export function completeHataskTodos(
	source: readonly HataskPlannerTodo[],
	ids: readonly string[],
	options: { generateId?: () => string; now?: Date } = {},
): { next: HataskPlannerTodo[]; undo: HataskTodoCompletionUndo[] } {
	const generateId = options.generateId ?? generateHataskTodoId;
	const completedAt = options.now ?? new Date();
	const next = source.map(clonePlannerTodo);
	const undo: HataskTodoCompletionUndo[] = [];
	for (const id of ids) {
		const index = next.findIndex(item => item.id === id);
		if (index < 0 || next[index].done || next[index].archivedAt != null) continue;
		const before = clonePlannerTodo(next[index]);
		const after = clonePlannerTodo(next[index]);
		after.done = true;
		after.doneAt = completedAt.toISOString();
		let generated: HataskPlannerTodo | undefined;
		if (after.recurrence?.frequency !== 'none' && !next.some(item => item.recurrenceParentId === after.id)) {
			const recurrence = createNextRecurringTodo(after, generateId(), completedAt);
			if (recurrence) {
				generated = recurrence;
				next.unshift(generated);
			}
		}
		const completedIndex = next.findIndex(item => item.id === id);
		next.splice(completedIndex, 1, after);
		undo.push({ before, after: clonePlannerTodo(after), ...(generated ? { generated: clonePlannerTodo(generated) } : {}) });
	}
	return { next, undo };
}

/**
 * 繰り返しToDoをスキップした次の一覧を作る。
 * 完了にはせず（完了数・花の水やり報酬に影響しない）、履歴も残さず次回の期限へ差し替える。
 */
export function skipHataskTodos(
	source: readonly HataskPlannerTodo[],
	ids: readonly string[],
	options: { now?: Date } = {},
): { next: HataskPlannerTodo[]; undo: HataskTodoSkipUndo[] } {
	const now = options.now ?? new Date();
	const next = source.map(clonePlannerTodo);
	const undo: HataskTodoSkipUndo[] = [];
	for (const id of ids) {
		const index = next.findIndex(item => item.id === id);
		if (index < 0 || next[index].done || next[index].archivedAt != null) continue;
		if (!next[index].recurrence || next[index].recurrence.frequency === 'none') continue;
		const before = clonePlannerTodo(next[index]);
		const skipped = skipRecurringTodo(before, now);
		if (skipped) {
			next.splice(index, 1, skipped);
			undo.push({ before, after: clonePlannerTodo(skipped), index });
		} else {
			next.splice(index, 1);
			undo.push({ before, index });
		}
	}
	return { next, undo };
}

/** スキップ直後の取り消しを適用する。他の操作で変更された項目は上書きしない。 */
export function undoSkippedHataskTodos(
	source: readonly HataskPlannerTodo[],
	entries: readonly HataskTodoSkipUndo[],
): { next: HataskPlannerTodo[]; restored: number } {
	const next = source.map(clonePlannerTodo);
	let restored = 0;
	for (const entry of [...entries].reverse()) {
		if (entry.after) {
			const currentIndex = next.findIndex(item => item.id === entry.after!.id);
			if (currentIndex >= 0 && JSON.stringify(next[currentIndex]) === JSON.stringify(entry.after)) {
				next.splice(currentIndex, 1, clonePlannerTodo(entry.before));
				restored++;
			}
		} else if (!next.some(item => item.id === entry.before.id)) {
			next.splice(Math.min(entry.index, next.length), 0, clonePlannerTodo(entry.before));
			restored++;
		}
	}
	return { next, restored };
}
