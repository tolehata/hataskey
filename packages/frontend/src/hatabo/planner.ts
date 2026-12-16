/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import type { HataskPlannerData, HataskPlannerFolder, HataskPlannerEvent, HataskPlannerTodo, HataskRecurrenceFrequency, HataskTodoPriority } from '@/utility/hatask-planner-storage.js';
import { createHataskPlannerMigrationPlan, HATASK_PLANNER_SCOPE, migrateHataskPlannerStorage, readHataskPlannerStorage } from '@/utility/hatask-planner-storage.js';
import { expandHataskEventOccurrences } from '@/utility/hatask-planner-recurrence.js';
import { completeHataskTodos, generateHataskTodoId } from '@/utility/hatask-todo-completion.js';
import { createHataskPlannerApiStoragePort } from '@/utility/hatask-planner-api.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import type { Answer, Intent, Resolution, Resolver } from './types.js';
import { ask, contains, copy, day, digest, duplicates, inRange, mutation, named, result } from './core.js';
import { schedule } from './schedule.js';
import { reminderOffsets } from './ja/intents.js';
import { changed, invalidated, listing, missingDateTime, report } from './records.js';

const main = i18n.ts._hata._hatask._main;
// 値は Hatask の通知処理と共有し、表示名だけを翻訳する。
const timingLabels: Record<string, string> = {
	[reminderOffsets.quarter]: main.notify15MinutesBefore, [reminderOffsets.half]: main.notify30MinutesBefore,
	[reminderOffsets.hour]: main.notify1HourBefore, [reminderOffsets.day]: main.notify1DayBefore,
};

function notification(event?: HataskPlannerEvent) {
	if (!event) return;
	return event.notify ? event.notifyTimings.map(t => timingLabels[t] || t).join(' / ') || copy.on : copy.off;
}

const levels = { none: copy.unset, high: copy.high, medium: copy.medium, low: copy.low };
const frequencies = { none: copy.unset, weekly: copy.weekly, monthly: copy.monthly, daily: copy.daily, yearly: copy.yearly };
const taskLinks = [{ label: 'Hatask · ToDo', path: '/hatask?tab=todo' }];
const eventLinks = [{ label: 'Hatask · ' + copy.event, path: '/hatask?tab=cal' }];
const links = (key: Collection) => key === 'events' ? eventLinks : taskLinks;
type Collection = 'todos' | 'events' | 'folders';
type Rows = HataskPlannerTodo[] | HataskPlannerEvent[] | HataskPlannerFolder[];
type Store = Awaited<ReturnType<typeof readPlanner>>;

export function priority(value?: string): HataskTodoPriority | undefined {
	if (/^(?:高|high)$/i.test(value || '')) return 'high';
	if (/^(?:中|medium|normal)$/i.test(value || '')) return 'medium';
	if (/^(?:低|low)$/i.test(value || '')) return 'low';
	if (value === 'none') return 'none';
	return undefined;
}

export async function readPlanner() {
	const port = createHataskPlannerApiStoragePort((endpoint, params) => misskeyApi(endpoint as never, params as never));
	const reads = await readHataskPlannerStorage(port);
	const plan = createHataskPlannerMigrationPlan(reads);
	const fresh = Object.values(reads.collections).every(c => c.status === 'missing') && reads.shadow.status === 'missing';
	return { port, plan, reads, fresh };
}

// 初回変更時に空の予定表は初期化できる。旧形式は不正な行を本人が修復できる Hatask 本体で移行する。
async function save(store: Store, key: Collection, rows: Rows): Promise<void> {
	let current = store;
	if (store.fresh) {
		const started = await readPlanner();
		if (!started.fresh) throw invalidated();
		const init = await migrateHataskPlannerStorage(started.port);
		if (!['noop', 'migrated'].includes(init.status)) throw invalidated();
		current = await readPlanner();
		if (current.plan.data?.[key].length !== 0) throw invalidated();
	}
	const input = current.reads.collections[key];
	if (current.plan.status !== 'noop' || input.status === 'failed') throw invalidated();
	await current.port.write({ scope: HATASK_PLANNER_SCOPE, key, value: rows, expectedRevision: input.status === 'missing' ? null : input.revision ?? null });
	changed();
}

function update(store: Store, key: Collection, id: string, rows: Rows, d: Intent, views: { preview: Answer; answer: Answer }): Resolution {
	const verb = d.verb || 'create';
	const before = new Map<string, Rows[number]>();
	for (const record of store.plan.data![key]) before.set(record.id, record);
	const edits = new Map<string, Rows[number] | undefined>();
	for (const record of rows) {
		// 繰り返しのタスクは次回分も作るため、両方を取り消しの対象に含める。
		if (before.get(record.id) !== record) edits.set(record.id, before.get(record.id));
	}
	const applied = rows.filter(t => edits.has(t.id));
	const row = rows.find(t => t.id === id);
	const payload = { ...d, targetId: verb === 'create' ? undefined : id };
	return mutation(d.kind + '.' + verb, payload, views.preview, async () => {
		await save(store, key, rows);
		const version = await digest(row);
		return {
			answer: views.answer, id, version,
			undo: async () => {
				const latest = await readPlanner();
				if (!latest.plan.data || latest.plan.status !== 'noop') return result(copy.stale);
				const live = latest.plan.data[key];
				const byId = new Map<string, Rows[number]>();
				for (const item of live) byId.set(item.id, item);
				if (await digest(applied.map(t => byId.get(t.id))) !== await digest(applied)) return result(copy.stale);
				// ほかの追加・編集と現在の並びを保持する。
				const restored = live.flatMap(item => edits.has(item.id) ? (edits.get(item.id) ?? []) : item) as Rows;
				const label = key === 'folders' ? copy.folder : d.kind === 'subtask' ? copy.subtask : key === 'todos' ? copy.task : copy.event;
				const reverse = report(label, 'undo', d.title || d.match || String(row?.name ?? row?.text ?? row?.title ?? ''), [], links(key));
				return mutation(d.kind + '.undo', { id, version }, { ...reverse.preview, table: views.preview.table }, async () => {
					await save(latest, key, restored);
					return { answer: reverse.answer, id };
				}, { confirm: true });
			},
		};
	}, { confirm: verb === 'delete', danger: verb === 'delete' });
}

function filtered<T extends { id: string; archivedAt: string | null }>(items: T[], d: Intent) {
	const restore = d.verb === 'restore';
	return items.filter(t => (t.archivedAt != null) === restore && (!d.targetId || t.id === d.targetId));
}

function recurrence(d: Intent, previous?: HataskPlannerTodo | HataskPlannerEvent) {
	const old = previous?.recurrence ?? { frequency: 'none' as const, interval: 1 };
	return d.frequency ? { ...old, frequency: d.frequency, interval: d.interval ?? 1 } : old;
}

export function plannerExtras(text: string): Pick<Intent, 'frequency' | 'allDay'> {
	const frequency: HataskRecurrenceFrequency | undefined = /繰り返し(?:を)?(?:なし|解除)/.test(text) ? 'none'
		: /毎日|日ごと/.test(text) ? 'daily' : /毎週|週ごと/.test(text) ? 'weekly' : /毎月|月ごと/.test(text) ? 'monthly' : /毎年|年ごと/.test(text) ? 'yearly' : undefined;
	return { frequency, allDay: /終日|一日中/.test(text) || undefined };
}

async function folders(store: Store, data: HataskPlannerData, d: Intent, now: Date, previousVersion?: string): Promise<Resolution> {
	const verb = d.verb ?? 'list';
	const active = filtered(data.folders, { ...d, targetId: undefined }).sort((a, b) => a.position - b.position);
	if (verb === 'list') {
		const counts = new Map<string, number>();
		for (const t of data.todos) if (!t.done && t.folder && !t.archivedAt) counts.set(t.folder, (counts.get(t.folder) ?? 0) + 1);
		const rows = active.filter(f => (!d.targetId || f.id === d.targetId) && contains(f.name, d.match));
		return listing(copy.folder, [copy.folder, copy.pending, copy.color], rows.map(f => [f.name, counts.get(f.id) ?? 0, f.color || '—']), taskLinks);
	}
	if (!['create', 'edit', 'restore', 'delete'].includes(verb)) return result(copy.unsupported);
	const names = active.map(f => ({ name: f.name, id: f.id }));
	const id = verb === 'create' ? generateHataskTodoId() : named(names, d);
	if (typeof id !== 'string') return id;
	const old = active.find(f => f.id === id);
	if (old && previousVersion && await digest(old) !== previousVersion) return result(copy.stale);
	const name = d.title || old?.name;
	if (!name) return ask(copy.whichTitle, 'title');
	if (name.length > 128) return result(copy.invalidValue);
	if (verb === 'create') {
		const similar = duplicates(names, d);
		if (similar) return similar;
	}
	if (d.field === 'color' && !/^#[a-fA-F\d]{6}$/.test(d.color ?? '')) return ask(copy.folderColor, 'color');
	if (verb === 'edit' && !d.title && !d.color && !d.step) return ask(copy.whichChange, 'title');
	const position = data.folders.reduce((max, f) => Math.max(max, f.position), -1) + 1;
	const next: HataskPlannerFolder = { id, position, archivedAt: null, ...old, name };
	if (d.color) next.color = d.color;
	if (verb === 'delete') next.archivedAt = now.toISOString();
	if (verb === 'restore') next.archivedAt = null;
	let rows = old ? data.folders.map(f => f.id === id ? next : f) : [...data.folders, next];
	let from: number | undefined;
	if (old && d.step) {
		const index = active.indexOf(old);
		const at = index + d.step;
		if (!active[at]) return result(copy.noChanges);
		from = index + 1;
		active.splice(index, 1);
		active.splice(at, 0, next);
		const positions = new Map(active.map((f, i) => [f.id, i]));
		rows = rows.map(f => positions.has(f.id) && positions.get(f.id) !== f.position ? { ...f, position: positions.get(f.id)! } : f);
	}
	if (await digest(rows) === await digest(data.folders)) return result(copy.noChanges);
	return update(store, 'folders', id, rows, d, report(copy.folder, verb, name, [
		[copy.folder, old?.name, name], [copy.color, old?.color, next.color], [copy.orderNumber, from, from != null ? from + d.step! : null],
		[copy.status, old?.archivedAt ? copy.archived : null, next.archivedAt ? copy.archived : null],
	], taskLinks));
}

function pickFolder(data: HataskPlannerData, name: string, chosen: string | undefined, field: 'parentId' | 'filterFolderId') {
	const candidates = data.folders.filter(t => !t.archivedAt && t.name === name && (!chosen || t.id === chosen));
	if (!candidates.length) return result(copy.noMatch, { links: taskLinks });
	if (candidates.length === 1) return candidates[0].id;
	return ask(copy.chooseTarget, undefined, candidates.map(f => ({
		label: [f.name, f.color || f.position + 1].join(' · '), patch: { [field]: f.id },
	})));
}

function matchesTask(t: HataskPlannerTodo, d: Intent, source?: string) {
	return (!source || source === t.folder) && (!d.filterTime || d.filterTime === t.time) && inRange(t.due ?? '', d);
}

async function subtasks(store: Store, data: HataskPlannerData, d: Intent, now: Date): Promise<Resolution> {
	const verb = d.verb || 'list';
	const source = d.filterFolder && pickFolder(data, d.filterFolder, d.filterFolderId, 'filterFolderId');
	if (source && typeof source !== 'string') return source;
	const active = data.todos.filter(t => !t.archivedAt && matchesTask(t, d, source) && (!d.parentId || d.parentId === t.id) && contains(t.text, d.parentTitle));
	if (verb === 'list') {
		const rows = active.flatMap(t => t.subtasks.filter(s => (!d.targetId || s.id === d.targetId) && contains(s.text, d.match))
			.map(s => [t.text, s.text, s.done ? copy.complete : copy.pending]));
		return listing(copy.subtask, [copy.task, copy.subtask, copy.status], rows, taskLinks);
	}
	if (!['create', 'edit', 'delete', 'complete', 'reopen'].includes(verb)) return result(copy.unsupported);
	const selectable = active.filter(t => verb === 'create' || t.subtasks.some(s => contains(s.text, d.match)));
	const parentId = named(selectable.map(t => ({ name: t.text, id: t.id, label: [t.text, t.due, t.time].filter(Boolean).join(' · ') })), { kind: 'task', targetId: d.parentId, match: d.parentTitle });
	if (typeof parentId !== 'string') {
		if (parentId.type === 'question') return ask(copy.whichTask, 'parentTitle', parentId.choices?.map(c => ({ label: c.label, patch: { parentId: c.patch.targetId } })));
		return parentId;
	}
	const task = active.find(t => t.id === parentId)!;
	const names = task.subtasks.map(s => ({ id: s.id, name: s.text }));
	const id = verb === 'create' ? generateHataskTodoId() : named(names, d);
	if (typeof id !== 'string') return id;
	const old = task.subtasks.find(s => s.id === id);
	if (verb === 'create') {
		const similar = duplicates(names, d);
		if (similar) return similar;
	}
	if (verb === 'edit' && !d.title) return ask(copy.whichChange, 'title');
	const text = d.title || old?.text;
	if (!text) return ask(copy.whichTitle, 'title');
	if (text.length > 512) return result(copy.invalidValue);
	const next = { id, createdAt: now.toISOString(), ...old, text, done: verb === 'complete' || verb !== 'reopen' && !!old?.done };
	const items = verb === 'delete' ? task.subtasks.filter(s => s.id !== id)
		: old ? task.subtasks.map(s => s.id === id ? next : s) : [...task.subtasks, next];
	if (await digest(items) === await digest(task.subtasks)) return result(copy.noChanges);
	const rows = data.todos.map(t => t.id === task.id ? { ...t, subtasks: items } : t);
	return update(store, 'todos', task.id, rows, d, report(copy.subtask, verb, task.text + ' · ' + text, [
		[copy.subtask, old?.text, next.text], [copy.status, old && (old.done ? copy.complete : copy.pending), next.done ? copy.complete : copy.pending],
	], taskLinks));
}

async function tasks(store: Store, data: HataskPlannerData, d: Intent, now: Date, previousVersion?: string): Promise<Resolution> {
	const verb = d.list ? 'list' : d.verb ?? 'create';
	const source = d.filterFolder && pickFolder(data, d.filterFolder, d.filterFolderId, 'filterFolderId');
	if (source && typeof source !== 'string') return source;
	const destination = d.folder && pickFolder(data, d.folder, d.parentId, 'parentId');
	if (destination && typeof destination !== 'string') return destination;
	const active = filtered(data.todos, d).filter(t => matchesTask(t, d, source));
	const names = active.map(t => ({ id: t.id, name: t.text, label: [t.text, t.due, t.time].filter(Boolean).join(' · ') }));
	if (verb === 'list') {
		const today = day(now);
		const clock = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
		const rows = active.filter(t => {
			if (d.priority && t.priority !== priority(d.priority)) return false;
			if (d.field === 'overdue' && (t.done || !t.due || t.due > today || (t.due === today && (!t.time || t.time >= clock)))) return false;
			if (d.field === 'undated' && t.due) return false;
			return contains(t.text, d.match) && (!d.date || t.due === d.date) && (d.onlyDone == null || d.onlyDone === t.done);
		});
		return listing(copy.task, [copy.task, copy.due, copy.priority, copy.status], rows.map(t => [t.text, [t.due, t.time].filter(Boolean).join(' ') || '—', levels[t.priority], t.done ? copy.complete : copy.pending]), taskLinks);
	}
	if (!['create', 'edit', 'complete', 'reopen', 'delete', 'restore'].includes(verb)) return result(copy.openInApp, { links: taskLinks });
	const id = verb === 'create' ? generateHataskTodoId() : named(names, d);
	if (typeof id !== 'string') return id;
	const old = active.find(t => t.id === id);
	if (old && previousVersion && await digest(old) !== previousVersion) return result(copy.stale);
	if (verb === 'create') {
		if (!d.title) return ask(copy.whichTitle, 'title');
		const similar = duplicates(names, d);
		if (similar) return similar;
	}
	const text = d.title || old?.text;
	if (!text) return ask(copy.whichTitle, 'title');
	const next: HataskPlannerTodo = {
		id, done: false, subtasks: (d.children ?? []).map(text => ({ id: generateHataskTodoId(), text, done: false })), createdAt: now.toISOString(), position: 0, archivedAt: null,
		...old, text, recurrence: recurrence(d, old), priority: priority(d.priority) ?? old?.priority ?? 'none',
	};
	if (d.date) next.due = d.date;
	if (d.field === 'due') {
		delete next.due;
		delete next.time;
	}
	if (d.time) next.time = d.time;
	if (destination && (verb === 'create' || verb === 'edit')) next.folder = destination;
	if (d.description != null) next.comment = d.description;
	if (verb === 'delete') next.archivedAt = now.toISOString();
	if (verb === 'restore') next.archivedAt = null;
	if (verb === 'reopen') {
		next.done = false;
		delete next.doneAt;
	}
	let rows = old ? data.todos.map(t => t.id === id ? next : t) : [next, ...data.todos];
	if (verb === 'complete') rows = completeHataskTodos(data.todos, [id], { now }).next;
	const after = rows.find(t => t.id === id)!;
	if (old && await digest(old) === await digest(after)) {
		if (verb === 'edit' && !d.title && !d.priority && !d.date && !d.time && !d.folder && d.description == null && !d.field && !d.frequency) return ask(copy.whichChange, 'title');
		return result(copy.noChanges);
	}
	const status = (t: HataskPlannerTodo) => t.archivedAt ? copy.archived : t.done ? copy.complete : copy.pending;
	const folderName = (value?: string) => data.folders.find(t => t.id === value)?.name;
	return update(store, 'todos', id, rows, d, report(copy.task, verb, text, [
		[copy.name, old?.text, text], [copy.due, old?.due, next.due], [copy.time, old?.time, next.time],
		[copy.folder, folderName(old?.folder), folderName(next.folder)],
		[copy.priority, old && levels[old.priority], levels[next.priority]], [copy.status, old && status(old), status(after)],
		[copy.repeat, old && frequencies[old.recurrence.frequency], frequencies[next.recurrence.frequency]],
		[copy.interval, old && old.recurrence.interval !== 1 ? old.recurrence.interval : null, next.recurrence.interval === 1 ? null : next.recurrence.interval],
		[copy.memo, old?.comment, next.comment],
	], taskLinks));
}

async function events(store: Store, data: HataskPlannerData, d: Intent, now: Date, previousVersion?: string): Promise<Resolution> {
	const verb = d.list ? 'list' : d.verb ?? 'create';
	const active = filtered(data.events, d).filter(t => inRange(t.date, d) && (!d.filterTime || d.filterTime === t.timeStart));
	const names = active.map(t => ({ id: t.id, name: t.title, label: [t.date, t.timeStart, t.title].filter(Boolean).join(' · ') }));
	if (verb === 'list') {
		const from = d.date || d.from;
		const to = d.date || d.to;
		const list = from && to ? expandHataskEventOccurrences(filtered(data.events, d), from, to) : active;
		const rows = list.filter(t => contains(t.title, d.match) && (!d.filterTime || t.timeStart === d.filterTime)).sort((a, b) => (a.date + a.timeStart).localeCompare(b.date + b.timeStart));
		if (d.field === 'notify') return listing(copy.event, [copy.date, copy.event, main.notificationTiming, copy.color],
			rows.map(t => [t.date, t.title, notification(t) ?? '—', t.color || '—']), eventLinks);
		return listing(copy.event, [copy.date, copy.start, copy.end, copy.event], rows.map(t => [t.date, t.timeStart || copy.allDay, t.timeEnd || '', t.title]), eventLinks);
	}
	if (!['create', 'edit', 'delete', 'restore'].includes(verb)) return result(copy.openInApp, { links: eventLinks });
	const id = verb === 'create' ? generateHataskTodoId() : named(names, d);
	if (typeof id !== 'string') return id;
	const old = active.find(t => t.id === id);
	if (old && previousVersion && await digest(old) !== previousVersion) return result(copy.stale);
	if (old && (old.visibility !== 'private' || old.serverEventId || old.publicSyncState || old.importedServerEventId) || d.visibility && d.visibility !== 'private') return result(copy.shared, { links: eventLinks });
	const title = d.title || old?.title;
	const date = d.date || old?.date;
	if (!title) return ask(copy.whichTitle, 'title');
	if (!date) return ask(copy.whichDate, 'date', undefined, 'date');
	if (verb === 'create') {
		const similar = duplicates(names, d);
		if (similar) return similar;
	}
	const start = d.allDay ? undefined : d.time || old?.timeStart;
	const end = d.allDay ? undefined : d.end || old?.timeEnd;
	if (!start && end) return ask(copy.whichTime, 'time', undefined, 'time');
	if (start && end && start >= end && (!old?.dateEnd || old.dateEnd === old.date)) return ask(copy.whichEnd, 'end', undefined, 'time');
	const next: HataskPlannerEvent = {
		id, visibility: 'private', rsvp: false, notify: false, notifyTimings: [], archivedAt: null, createdAt: now.toISOString(),
		...old, title, date, allDay: !start, recurrence: recurrence(d, old),
	};
	if (d.field === 'color' && !d.color || d.color && !/^#[a-f0-9]{6}$/i.test(d.color)) return ask(copy.folderColor, 'color');
	if (d.field === 'emoji' && !d.emoji || d.emoji && d.emoji.length > 32) return ask(copy.eventIcon, 'emoji');
	if (d.color) next.color = d.color;
	if (d.emoji) next.emoji = d.emoji;
	if (d.notify != null) {
		if (d.notify && (!d.timings?.length || d.timings.some(t => !Object.hasOwn(timingLabels, t)))) {
			return ask(main.notificationTiming, undefined, Object.entries(timingLabels).map(([value, label]) => ({ label, patch: { timings: [value] } })));
		}
		next.notify = d.notify;
		next.notifyTimings = d.notify ? [...new Set(d.timings)] : [];
	}
	if (!old && d.durationDays && d.durationDays > 0) next.dateEnd = new Date(Date.parse(date) + d.durationDays * 86400000).toISOString().slice(0, 10);
	if (date !== old?.date && old?.dateEnd) {
		const shift = Date.parse(date) - Date.parse(old.date);
		next.dateEnd = new Date(Date.parse(old.dateEnd) + shift).toISOString().slice(0, 10);
	}
	if (start) next.timeStart = start;
	else delete next.timeStart;
	if (end) next.timeEnd = end;
	else delete next.timeEnd;
	if (!old || d.time || d.end || d.allDay) next.timeLabel = start ? [start, end].filter(Boolean).join('–') : copy.allDay;
	if (d.description != null) next.description = d.description;
	if (verb === 'delete') next.archivedAt = now.toISOString();
	if (verb === 'restore') next.archivedAt = null;
	if (old && await digest(old) === await digest(next)) {
		if (verb === 'edit' && !d.title && !d.date && !d.time && !d.end && !d.allDay && !d.description && !d.frequency && !d.field) return ask(copy.whichChange, 'title');
		return result(copy.noChanges);
	}
	next.updatedAt = now.toISOString();
	const rows = old ? data.events.map(t => t.id === id ? next : t) : [next, ...data.events];
	return update(store, 'events', id, rows, d, report(copy.event, verb, title, [
		[copy.name, old?.title, title], [copy.date, old?.date, date],
		[main.notificationTiming, notification(old), next.notify || old?.notify ? notification(next) : undefined],
		[copy.color, old?.color, next.color], [i18n.ts.emoji, old?.emoji, next.emoji], [copy.end, old?.dateEnd, next.dateEnd],
		[copy.start, old && (old.timeStart || copy.allDay), start || copy.allDay], [copy.end, old?.timeEnd, end],
		[copy.repeat, old && frequencies[old.recurrence.frequency], frequencies[next.recurrence.frequency]],
		[copy.interval, old && old.recurrence.interval !== 1 ? old.recurrence.interval : null, next.recurrence.interval === 1 ? null : next.recurrence.interval],
		[copy.memo, String(old?.description || ''), String(next.description || '')],
	], eventLinks));
}

export const planner: Resolver = async (d, ctx) => {
	const missing = missingDateTime(d.kind === 'schedule' && d.end === '24:00' ? { ...d, end: undefined } : d);
	if (missing) return missing;
	const store = await readPlanner();
	const data = store.plan.data;
	if (!data || store.plan.status !== 'noop' && !store.fresh) return result(copy.openPlanner, { links: d.kind === 'event' || d.kind === 'schedule' ? eventLinks : taskLinks });
	if (d.kind === 'schedule') return schedule(data, d);
	const version = ctx.previous?.target === d.targetId ? ctx.previous?.version : undefined;
	if (d.kind === 'folder') return folders(store, data, d, ctx.now, version);
	if (d.kind === 'subtask') return subtasks(store, data, d, ctx.now);
	if (d.kind === 'task') return tasks(store, data, d, ctx.now, version);
	return events(store, data, d, ctx.now, version);
};
