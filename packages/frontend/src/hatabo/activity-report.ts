/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { lang } from '@@/js/config.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { copy, day, result } from './core.js';
import { readLogs } from './hatady.js';
import type { Cell, Resolver } from './types.js';

const links = [{ label: 'Hatady', path: '/hatady?tab=home' }];
const labels = { study: copy.study, work: copy.work, exercise: copy.exercise, game: copy.game, movie: copy.movie };
const minutes = (seconds: number) => Math.round(seconds / 6) / 10;
const span = (from?: string, to?: string) => [from, to !== from && to].filter(Boolean).join(' – ');
type Monthly = {
	monthlyTotals: { month: string; seconds: number; count: number }[];
	monthlyFinished: { month: string; books: number; pages: number }[];
};

function present(text: string, columns: string[], rows: Cell[][], extra?: string) {
	const title = [rows.length ? text : copy.noMatch, extra, rows.length > 20 && copy.firstRows].filter(Boolean).join('\n');
	return result(title, { links, table: rows.length ? { columns, rows: rows.slice(0, 20), barColumn: rows.length > 1 ? 2 : undefined } : undefined });
}

export const activityReport: Resolver = async (d, ctx) => {
	const kind = d.type === 'exercise' || d.type === 'work' || d.type === 'game' || d.type === 'movie' ? d.type : 'study';
	const name = labels[kind];
	if (d.field === 'monthly' || d.field === 'books') {
		if (!d.count || d.count > 24) return result(copy.reportMonths);
		const books = d.field === 'books';
		const data = await misskeyApi('hata/hatady/stats-detail', {
			kind: books ? 'all' : kind, months: d.count, tzOffset: ctx.now.getTimezoneOffset(),
		}, undefined, ctx.signal) as unknown as Monthly;
		if (books) {
			const rows = data.monthlyFinished.filter(r => !d.filterDate || r.month === d.filterDate);
			return present('Hatady · ' + copy.finishedBook, [copy.reportMonth, copy.bookCount, copy.reportPages], rows.map(t => [t.month, t.books, t.pages]));
		}
		return present('Hatady · ' + name, [copy.reportMonth, copy.logCount, copy.minutes], data.monthlyTotals.map(t => [t.month, t.count, minutes(t.seconds)]));
	}
	const logs = await readLogs(d, ctx.signal);
	if (d.field === 'subjectCompare' && d.date && d.from && d.to) {
		const totals = new Map<string, [number, number]>();
		for (const log of logs) {
			if (d.subjectFilter && log.subject !== d.subjectFilter) continue;
			const subject = log.subject || copy.unset;
			const pair = totals.get(subject) ?? [0, 0];
			pair[day(new Date(log.studiedAt)) < d.date ? 0 : 1] += log.durationSeconds ?? log.durationMinutes * 60;
			totals.set(subject, pair);
		}
		const boundary = new Date(Date.parse(d.date) - 86400000).toISOString().slice(0, 10);
		const columns = [kind === 'study' ? copy.subject : copy.category, span(d.from, boundary), span(d.date, d.to)];
		const rows = [...totals].sort((a, b) => b[1][1] - a[1][1]).map(([key, [a, b]]) => [key, minutes(a), minutes(b)]);
		return present(['Hatady', name, copy.minutes].join(' · '), columns, rows);
	}
	const groups = new Map<string, { count: number; seconds: number }>();
	const columns = { daily: copy.date, weekdays: copy.reportWeekday, months: copy.reportMonth,
		hours: copy.reportHours, subjects: kind === 'study' ? copy.subject : copy.category, compare: copy.term };
	const field = d.field as keyof typeof columns;
	const weekday = new Intl.DateTimeFormat(lang, { weekday: 'short' });
	const weekdays = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2026, 0, 5 + i)));
	let missingHours = false;
	if (field === 'compare') {
		for (const key of [d.from!, d.date!]) groups.set(key, { count: 0, seconds: 0 });
	}
	for (const t of logs) {
		if (d.subjectFilter && t.subject !== d.subjectFilter) continue;
		const date = new Date(t.studiedAt);
		const key = day(date);
		let group = d.subjectFilter || name;
		switch (field) {
			case 'subjects': group = t.subject || copy.unset; break;
			case 'daily': group = key; break;
			case 'weekdays': group = weekday.format(date); break;
			case 'months': group = key.slice(0, 7); break;
			case 'compare': group = key < d.date! ? d.from! : d.date!; break;
			case 'hours':
				if (!t.startedAt) {
					missingHours = true;
					continue;
				}
				group = t.startedAt.slice(0, 2) + ':00';
				break;
		}
		const total = groups.get(group) ?? { count: 0, seconds: 0 };
		total.count++;
		total.seconds += t.durationSeconds ?? t.durationMinutes * 60;
		groups.set(group, total);
	}
	const entries = [...groups.entries()];
	if (field === 'subjects') entries.sort((a, b) => b[1].seconds - a[1].seconds);
	else if (field === 'weekdays') entries.sort((a, b) => weekdays.indexOf(a[0]) - weekdays.indexOf(b[0]));
	else entries.sort((a, b) => a[0].localeCompare(b[0]));
	const text = ['Hatady', name, d.subjectFilter, field !== 'compare' && span(d.from, d.to)].filter(Boolean).join(' · ');
	const rows = entries.map(([key, value]) => {
		let label = key;
		if (field === 'compare') {
			const previousEnd = new Date(Date.parse(d.date!) - 86400000).toISOString().slice(0, 10);
			label = span(key, key === d.from ? previousEnd : d.to);
		}
		return [label, value.count, minutes(value.seconds)];
	});
	return present(text, [columns[field] || (d.subjectFilter ? copy.subject : copy.recordType), copy.logCount, copy.minutes], rows, missingHours ? copy.reportUnknownTime : undefined);
};
