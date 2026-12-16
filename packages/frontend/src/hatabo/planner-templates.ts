/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { normalizeHataskPlannerTemplates } from '@/utility/hatask-planner-templates.js';
import { generateHataskTodoId } from '@/utility/hatask-todo-completion.js';
import type { HataskPlannerTemplate, HataskPlannerData } from '@/utility/hatask-planner-storage.js';
import { ask, contains, copy, day, digest, duplicates, mutation, named, result, validDay } from './core.js';
import { invalidated, listing, report, changed } from './records.js';
import { planner, readPlanner } from './planner.js';
import type { Intent, Resolution, Resolver } from './types.js';

const text = i18n.ts._hata._hatask._planner;
const labels = { todo: copy.task, event: copy.event, members: text.memberTemplates };
const links = [{ label: copy.task, path: '/hatask?tab=todo' }, { label: copy.event, path: '/hatask?tab=cal' }];
const string = (value: unknown) => typeof value === 'string' && value ? value : undefined;
const fields = (value: unknown) => typeof value === 'object' && value != null && !Array.isArray(value) ? value as Record<string, unknown> : {};
const offsetDay = (date: Date, offset: number) => day(new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset));

function useTemplate(row: HataskPlannerTemplate, d: Intent, data: HataskPlannerData, now: Date): Intent | Resolution {
	const p = row.payload;
	if (row.kind === 'members' || row.kind === 'event' && (p.visibility === 'specified' || p.visibility === 'public')) return result(copy.shared, { links });
	const repeat = fields(p.recurrence);
	const frequency = repeat.frequency === 'daily' || repeat.frequency === 'weekly' || repeat.frequency === 'monthly' || repeat.frequency === 'yearly' ? repeat.frequency : undefined;
	const interval = typeof repeat.interval === 'number' && Number.isInteger(repeat.interval) && repeat.interval >= 1 && repeat.interval <= 999 ? repeat.interval : 1;
	// テンプレートからは作成内容だけを引き継ぐ。IDや完了・アーカイブ状態は新規にする。
	const intent: Intent = { kind: row.kind === 'todo' ? 'task' : 'event', verb: 'create', date: d.date, time: d.time, frequency, interval, separate: d.separate };
	if (row.kind === 'todo') {
		if (!intent.date) {
			if (p.duePreset === 'today' || p.duePreset === 'tomorrow') intent.date = offsetDay(now, p.duePreset === 'today' ? 0 : 1);
			else if (p.duePreset === 'absolute' && typeof p.due === 'string' && validDay(p.due)) intent.date = p.due;
		}
		intent.title = string(p.text);
		intent.time ||= string(p.time);
		intent.priority = string(p.priority);
		intent.folder = data.folders.find(t => t.id === p.folder && !t.archivedAt)?.name;
		intent.description = string(p.comment);
		if (Array.isArray(p.subtasks)) intent.children = p.subtasks.map(t => string(fields(t).text)).filter((v): v is string => !!v);
	} else {
		intent.title = string(p.title);
		intent.allDay = !d.time && p.allDay === true;
		intent.time ||= !intent.allDay ? string(p.timeStart) : undefined;
		intent.end = !intent.allDay ? string(p.timeEnd) : undefined;
		intent.durationDays = typeof p.durationDays === 'number' && p.durationDays > 0 && p.durationDays <= 3650 ? p.durationDays : 0;
		intent.emoji = string(p.emoji);
		intent.color = string(p.color);
		intent.notify = p.notify === true;
		if (Array.isArray(p.notifyTimings)) intent.timings = p.notifyTimings.filter((v): v is string => typeof v === 'string');
	}
	if (!intent.title) return result(copy.invalidValue);
	return intent;
}

function capture(d: Intent, data: HataskPlannerData, now: Date): HataskPlannerTemplate['payload'] | Resolution {
	if (d.type !== 'todo' && d.type !== 'event') return result(copy.openInApp, { links });
	const todo = d.type === 'todo';
	const all = todo ? data.todos.filter(t => !t.archivedAt).map(t => ({ id: t.id, name: t.text, label: [t.text, t.due].filter(Boolean).join(' · ') })) :
		data.events.filter(t => !t.archivedAt).map(t => ({ id: t.id, name: t.title, label: [t.title, t.date].join(' · ') }));
	const target = named(all, d);
	if (typeof target !== 'string') return target;
	if (todo) {
		const t = data.todos.find(t => t.id === target)!;
		return { text: t.text, duePreset: !t.due ? 'none' : t.due === day(now) ? 'today' : t.due === offsetDay(now, 1) ? 'tomorrow' : 'absolute',
			due: t.due, time: t.time, priority: t.priority, comment: t.comment, folder: t.folder, recurrence: t.recurrence,
			subtasks: t.subtasks.map(s => ({ id: generateHataskTodoId(), text: s.text, done: false })) };
	}
	const event = data.events.find(t => t.id === target)!;
	if (event.visibility !== 'private' || event.serverEventId || event.publicSyncState) return result(copy.shared, { links });
	const durationDays = event.dateEnd ? Math.max(0, Math.round((Date.parse(event.dateEnd) - Date.parse(event.date)) / 86400000)) : 0;
	return { title: event.title, durationDays, timeStart: event.timeStart, timeEnd: event.timeEnd, emoji: event.emoji, color: event.color,
		allDay: event.allDay, recurrence: event.recurrence, visibility: 'private', notify: event.notify, notifyTimings: event.notifyTimings };
}

export const templates: Resolver = async (d, ctx) => {
	const source = await readPlanner();
	const data = source.plan.data;
	if (!data || !source.fresh && source.plan.status !== 'noop') return result(copy.openPlanner, { links });
	const saved = await source.port.readTemplates();
	const { templates: all, invalidCount } = normalizeHataskPlannerTemplates(saved.value);
	if (invalidCount) return result(text.templateReadFailure, { links });
	const verb = d.list ? 'list' : d.verb || 'list';
	const pool = all.filter(t => !!t.archivedAt === (verb === 'restore') && (!d.type || t.kind === d.type)).sort((a, b) => a.position - b.position);
	if (verb === 'list') {
		const rows = pool.filter(t => !d.targetId ? contains(t.name, d.match) : d.targetId === t.id);
		return listing(text.templateLibrary, [copy.recordType, copy.name], rows.map(t => [labels[t.kind], t.name]), links);
	}
	const names = pool.map(t => ({ id: t.id, name: t.name, label: [labels[t.kind], t.name].join(' · ') }));
	const target = verb === 'create' ? undefined : named(names, d);
	if (target && typeof target !== 'string') return target;
	const old = pool.find(t => t.id === target);
	if (verb === 'use' && old) {
		const request = useTemplate(old, d, data, ctx.now);
		if (!('kind' in request)) return request;
		const change = await planner(request, ctx);
		if (change.type === 'question') {
			const choices = change.choices?.map(choice => ({ ...choice, patch: { ...request, ...choice.patch } }));
			if (choices?.length) return { ...change, choices };
		}
		return change;
	}
	if (!['create', 'edit', 'duplicate', 'delete', 'restore'].includes(verb)) return result(copy.unsupported);
	const creating = verb === 'create' || verb === 'duplicate';
	const payload = old?.payload ?? capture(d, data, ctx.now);
	if ('type' in payload && 'answer' in payload) return payload as Resolution;
	const rowKind = old?.kind ?? (d.type === 'todo' ? 'todo' : 'event');
	const content = payload as Record<string, unknown>;
	const title = d.title || (verb === 'create' ? string(content.text) ?? string(content.title) : verb === 'delete' || verb === 'restore' ? old?.name : undefined);
	if (!title || title.length > 80) return ask(text.templateNamePrompt, 'title');
	if (creating) {
		const duplicate = duplicates(names, { kind: 'template', verb: 'create', title, separate: d.separate });
		if (duplicate) return duplicate;
	}
	if (verb === 'edit' && old?.name === title) return result(copy.noChanges);
	const now = ctx.now.toISOString();
	const row: HataskPlannerTemplate = creating ? { id: generateHataskTodoId(), kind: rowKind, name: title, position: all.length,
		archivedAt: null, createdAt: now, payload: content } :
		{ ...old!, name: title, updatedAt: now, archivedAt: verb === 'delete' ? now : null };
	const next = creating ? [...all, row] : all.map(t => t.id === row.id ? row : t);
	const view = report(text.templateLibrary, creating ? 'create' : verb, title, [
		[copy.recordType, labels[row.kind], labels[row.kind]], [copy.name, old?.name, title],
		[labels[row.kind], string(row.payload.text) ?? string(row.payload.title), string(row.payload.text) ?? string(row.payload.title)],
	], links);
	const version = await digest(row);
	return mutation('template.' + verb, { id: row.id, version }, view.preview, async () => {
		if (verb === 'create') {
			const current = await readPlanner();
			const key = rowKind === 'todo' ? 'todos' : 'events';
			if (await digest(current.plan.data?.[key]) !== await digest(data[key])) throw invalidated();
		}
		await source.port.writeTemplates(next, saved.revision);
		changed();
		return { id: row.id, version, answer: view.answer };
	}, { danger: verb === 'delete', confirm: true });
};
