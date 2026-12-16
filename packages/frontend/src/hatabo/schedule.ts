/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expandHataskEventOccurrences } from '@/utility/hatask-planner-recurrence.js';
import type { HataskPlannerData } from '@/utility/hatask-planner-storage.js';
import { copy, result, validDay } from './core.js';
import type { Cell, Intent, Resolution } from './types.js';

type Interval = { start: string; end: string; title: string; uncertain: boolean };
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const later = (a: string, b: string) => a > b ? a : b;
const earlier = (a: string, b: string) => a < b ? a : b;

function gaps(date: string, intervals: Interval[], from: string, to: string, min: number, rows: Cell[][]) {
	let cursor = from;
	for (const item of intervals) {
		if (minutes(item.start) - minutes(cursor) >= min) rows.push([date, cursor, item.start, minutes(item.start) - minutes(cursor)]);
		cursor = later(cursor, item.end);
	}
	if (minutes(to) - minutes(cursor) >= min) rows.push([date, cursor, to, minutes(to) - minutes(cursor)]);
}

function overlaps(date: string, intervals: Interval[], rows: Cell[][]) {
	const known = intervals.filter(t => !t.uncertain);
	for (let i = 0; i < known.length && rows.length <= 20; i++) {
		const a = known[i];
		for (let j = i + 1; j < known.length && rows.length <= 20; j++) {
			const b = known[j];
			if (b.start >= a.end) break;
			rows.push([date, b.start + ' – ' + earlier(a.end, b.end), a.title, b.title]);
		}
	}
}

export function schedule(data: HataskPlannerData, d: Intent): Resolution {
	const from = d.date || d.from || '';
	const to = d.date || d.to || from;
	if (!validDay(from) || !validDay(to) || from > to || d.invalid) return result(copy.invalidValue);
	const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
	if (count > 31) return result(copy.scheduleRange);
	const start = d.time || '00:00';
	const end = d.end || '24:00';
	const events = expandHataskEventOccurrences(data.events, from, to);
	const rows: Cell[][] = [];
	const overview = d.field === 'overview';
	const free = d.field === 'gaps';
	let uncertain = false;
	for (let i = 0; i < count && rows.length <= 20; i++) {
		const date = new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10);
		const intervals: Interval[] = [];
		const items: { time: string; label: string; type: string; title: string }[] = [];
		for (const event of events) {
			const last = event.dateEnd || event.date;
			if (event.date > date || last < date) continue;
			const begin = event.allDay || event.date < date ? '00:00' : event.timeStart || '00:00';
			const finish = event.allDay || last > date ? '24:00' : event.timeEnd;
			if (overview) {
				const label = event.allDay ? copy.allDay : [begin, finish].filter(Boolean).join(' – ');
				items.push({ time: begin, label, type: copy.event, title: event.title });
			} else {
				// 終了未定の予定は空き枠から除外するが、他の予定との重複も断定しない。
				const left = later(start, begin);
				const right = earlier(end, finish || '24:00');
				if (left >= right) continue;
				uncertain ||= !finish;
				intervals.push({ start: left, end: right, title: event.title, uncertain: !finish });
			}
		}
		if (overview) {
			for (const t of data.todos) {
				if (t.archivedAt || t.done || t.due !== date) continue;
				items.push({ time: t.time || '24:00', label: t.time || '—', type: copy.task, title: t.text });
			}
			items.sort((a, b) => a.time.localeCompare(b.time));
			for (const t of items) rows.push([date, t.label, t.type, t.title]);
		} else {
			intervals.sort((a, b) => a.start.localeCompare(b.start));
			if (free) gaps(date, intervals, start, end, d.minutes ?? 1, rows);
			else overlaps(date, intervals, rows);
		}
	}
	const columns = overview ? [copy.date, copy.time, copy.recordType, copy.name] :
		free ? [copy.date, copy.start, copy.end, copy.minutes] : [copy.date, copy.time, copy.event + ' 1', copy.event + ' 2'];
	const title = overview ? copy.scheduleSummary : free ? copy.scheduleGaps : copy.scheduleClashes;
	const none = overview ? copy.noMatch : free ? copy.scheduleBusy : copy.scheduleClear;
	const text = [rows.length || uncertain ? title : none, uncertain && copy.scheduleUnknownEnd, rows.length > 20 && copy.firstRows].filter(Boolean).join('\n');
	const links = [{ label: 'Hatask · ' + copy.event, path: '/hatask?tab=cal' }];
	if (overview) links.push({ label: 'Hatask · ToDo', path: '/hatask?tab=todo' });
	return result(text, { links, table: rows.length ? { columns, rows: rows.slice(0, 20), barColumn: free && rows.length > 1 ? 3 : undefined } : undefined });
}
