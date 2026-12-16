/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { hatadyForm } from './hatady-forms.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { ask, contains, copy, day, digest, inRange, normalized, result } from './core.js';
import { goalLink, libraryChange, candidate, pages, matches, verbOf, recordsLink, subjectLink, stamp, audience, audienceName, snapshot, timestamp, yes } from './library.js';
import type { Audience } from './library.js';
import type { Intent, Resolution, ResolveContext, Resolver } from './types.js';
import { listing, missingDateTime } from './records.js';
import { dateRange } from './ja/bot-filters.js';
import { recordDetails } from './ja/record-requests.js';
import { readInstruction } from './ja/intents.js';

type Log = {
	id: string; userId: string; title: string; subject: string; studiedAt: string; startedAt?: string;
	kind: 'study' | 'exercise' | 'work'; bookId?: string; mediaWorkId?: string;
	durationMinutes: number; durationSeconds?: number; body?: string; visibility: Audience;
	tags: string[]; fileIds: string[]; pageFrom?: number; pageTo?: number; details?: unknown;
};
type Goal = {
	id: string; createdAt: string; title: string; description?: string; targetDate?: string; termType: 'short' | 'long'; done: boolean;
	metricType?: 'minutes' | 'logs' | 'books'; metricTarget?: number; progress: { current: number; target?: number };
};
type Subject = { name: string; color?: string; logCount: number; id: string };

export function activityIntent(raw: string, now: Date): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.trim();
	if (!balanced || /しない|ないで|やめて|やめたい|取消|取り消|タスク|予定|ノート|投稿|設定|絵文字|イシュー|一括|すべて|全て|全部|以外|または|もしくは/.test(s)) return;
	const exercise = s.match(/ランニング|ウォーキング|ジョギング|水泳|散歩|筋トレ|ストレッチ|運動|ヨガ|サイクリング/)?.[0];
	if (!exercise && !/作業(?:記録|ログ|時間)|作業.*(?:分|時間)/.test(s)) return;
	if (!/記録|ログ|見せて|教えて|分|時間/.test(s)) return;
	const verb = /削除|消して/.test(s) ? 'delete' : /変更|修正|編集/.test(s) ? 'edit'
		: /一覧|見せて|表示|確認|教えて|何回/.test(s) ? 'list'
			: /追加|登録|記録して|を記録|(?:分|時間半?)(?:間)?(?:記録|走った|歩いた|した|泳いだ)|(?:分|時間半?)(?:間)?(?:ランニング|ウォーキング|ジョギング|水泳|散歩|筋トレ|ストレッチ|運動|ヨガ|サイクリング)(?:を)?(?:した|しました|やった)/.test(s) ? 'create' : '';
	if (!verb || /[?？]|方法|どうや/.test(s)) return;
	const range = dateRange(s, now);
	const minutes = Number(s.match(/(\d+)時間/)?.[1] || 0) * 60 + Number(s.match(/(\d+)分/)?.[1] || 0) + (/時間半/.test(s) ? 30 : 0);
	const name = exercise && !/^運動$/.test(exercise) ? exercise : undefined;
	const log: Intent = {
		kind: 'log', verb, list: verb === 'list', type: exercise ? 'exercise' : 'work', minutes: minutes || undefined,
		title: verb === 'create' ? words[0] || name : verb === 'edit' ? words[1] : undefined, match: verb !== 'create' ? words[0] || name : undefined,
		subject: verb === 'create' ? exercise || copy.work : undefined,
		...(verb === 'create' ? { date: range.from, invalidDate: range.invalid || range.to !== range.from } : range),
	};
	return verb === 'create' ? recordDetails(log, raw, now) : log;
}

export async function readSubjects(signal?: AbortSignal): Promise<Subject[]> {
	const data = await misskeyApi('hata/hatady/subjects', {}, undefined, signal) as Omit<Subject, 'id'>[];
	return Promise.all(data.map(async t => ({ ...t, id: await digest(t.name) })));
}

export async function readGoals(signal?: AbortSignal) {
	return await misskeyApi('hata/hatady/goals', {}, undefined, signal) as Goal[];
}

const metricLabels = { minutes: copy.minutes, logs: copy.logCount, books: copy.bookCount };

async function goals(d: Intent, ctx: ResolveContext): Promise<Resolution> {
	const all = await readGoals(ctx.signal);
	const verb = verbOf(d);
	if (verb === 'list') {
		const rows = all.filter(t => matches(d, t, t.title) && (d.onlyDone == null || t.done === d.onlyDone));
		return listing(copy.goal, [copy.name, copy.term, copy.goalValue, copy.due, copy.status], rows.map(t => [
			t.title, t.termType === 'long' ? copy.longTerm : copy.shortTerm,
			t.metricType ? [metricLabels[t.metricType], t.progress.current + '/' + t.metricTarget].join(' ') : '—',
			t.targetDate ? day(new Date(t.targetDate)) : '—', t.done ? copy.complete : copy.pending,
		]), goalLink);
	}
	if (!['create', 'edit', 'delete', 'complete', 'reopen'].includes(verb)) return result(copy.unsupported);
	const old = candidate(all, d, t => t.title);
	if (old && 'type' in old) return old;
	const title = d.title || old?.title;
	if (!title) return ask(copy.whichTitle, 'title');
	if (title.length > 256 || (d.description?.length ?? 0) > 2048) return result(copy.invalidValue);
	const termType: Goal['termType'] = /^(?:長期|long)$/.test(d.term ?? '') ? 'long' : /^(?:短期|short)$/.test(d.term ?? '') ? 'short' : old?.termType ?? 'short';
	const metricType: Goal['metricType'] = /^(?:分|minutes)$/.test(d.unit ?? '') ? 'minutes' : /^(?:回|logs)$/.test(d.unit ?? '') ? 'logs' : /^(?:冊|books)$/.test(d.unit ?? '') ? 'books' : old?.metricType;
	const targetDate = d.date ? new Date(d.date + 'T12:00:00').getTime() : undefined;
	const done = verb === 'complete' ? true : verb === 'reopen' ? false : old?.done;
	const payload = { title, description: d.description, termType, targetDate, metricType: metricType ?? undefined, metricTarget: d.amount };
	if (!old) return hatadyForm({ type: 'goal' }, payload, [[copy.goal, title], [copy.due, d.date], [copy.memo, d.description]]);

	return libraryChange(d, ctx, {
		name: copy.goal, title, links: goalLink, old, payload: { ...payload, done },
		version: t => snapshot(t, ['title', 'description', 'metricType', 'metricTarget', 'termType', 'done', 'targetDate']),
		fields: [
			[copy.name, old?.title, title], [copy.memo, old?.description, d.description ?? old?.description],
			[copy.term, old && (old.termType === 'long' ? copy.longTerm : copy.shortTerm), termType === 'long' ? copy.longTerm : copy.shortTerm],
			[copy.due, old?.targetDate && day(new Date(old.targetDate)), d.date ?? (old?.targetDate && day(new Date(old.targetDate)))],
			[copy.goalValue, old?.metricType && metricLabels[old.metricType] + ' · ' + old.metricTarget, metricType && metricLabels[metricType] + ' · ' + (d.amount ?? old?.metricTarget)],
			[copy.complete, yes(old?.done), yes(done)],
		],
		reload: async id => (await readGoals()).find(t => t.id === id),
		save: async () => {
			await misskeyApi('hata/hatady/goals/update', { goalId: old.id, ...payload, done });
			return old.id;
		},
		remove: goalId => misskeyApi('hata/hatady/goals/delete', { goalId }),
	});
}

async function subjects(d: Intent, ctx: ResolveContext): Promise<Resolution> {
	const all = await readSubjects(ctx.signal);
	const verb = verbOf(d);
	if (verb === 'list') return listing(copy.subject, [copy.name, copy.logCount, copy.color], all.filter(t => matches(d, t, t.name)).map(t => [t.name, t.logCount, t.color || '—']), subjectLink);
	if (!['create', 'edit', 'delete'].includes(verb)) return result(copy.unsupported);
	const old = candidate(all, d, t => t.name);
	if (old && 'type' in old) return old;
	const name = (d.title || old?.name || '').trim();
	if (!name) return ask(copy.whichTitle, 'title');
	if (name.length > 128) return result(copy.invalidValue);
	if (all.some(t => t.id !== old?.id && normalized(t.name) === normalized(name))) return result(copy.already, { links: subjectLink });
	const color = d.color || readInstruction(ctx.raw).plain.match(/#(?:[a-f0-9]{6}|[a-f0-9]{3})\b/i)?.[0];
	const payload = { name, originalName: old?.name, color };
	if (!old) return hatadyForm({ type: 'subject' }, { name, color }, [[copy.subject, name], [copy.color, color]]);

	if (old && verb === 'delete' && old.logCount && !d.reference) {
		return ask(copy.reassignSubject, 'reference', all.filter(t => t.id !== old.id).map(t => ({ label: t.name, patch: { reference: t.name } })));
	}
	if (d.reference && (d.reference === old?.name || d.reference.length > 128)) return result(copy.invalidValue);
	return libraryChange(d, ctx, {
		name: copy.subject, title: name, old, links: subjectLink, payload, confirm: !!old && old.logCount > 0, allowUndo: false,
		version: t => [t.name, t.color, t.logCount],
		fields: [
			[copy.name, old?.name, name], [copy.color, old?.color, color || old?.color], [copy.logCount, old?.logCount, old?.logCount],
			[copy.reassignTo, d.reference, d.reference],
		],
		reload: async id => (await readSubjects()).find(t => t.id === id),
		save: async () => {
			await misskeyApi('hata/hatady/subjects/save', payload);
			return digest(name);
		},
		remove: () => misskeyApi('hata/hatady/subjects/delete', { name, reassignTo: d.reference }),
	});
}

export async function readLogs(d: Intent, signal?: AbortSignal) {
	const since = d.filterDate || d.from;
	const until = d.filterDate || d.to;
	const rows = await pages(async untilId => await misskeyApi('hata/hatady/logs', {
		subject: d.subjectFilter, sinceDate: since ? Date.parse(since + 'T00:00:00') : undefined,
		untilDate: until ? Date.parse(until + 'T23:59:59.999') : undefined, limit: 100, untilId,
	}, undefined, signal) as Log[], signal);
	return rows.filter(t => t.userId === $i?.id && (!d.type || d.type === t.kind) && inRange(day(new Date(t.studiedAt)), d));
}

export async function logs(d: Intent, ctx: ResolveContext): Promise<Resolution> {
	const verb = verbOf(d);
	const all = await readLogs(verb === 'create' ? { ...d, filterDate: d.date || day(ctx.now) } : d, ctx.signal);
	const types = { study: copy.study, exercise: copy.exercise, work: copy.work };
	const name = d.type === 'exercise' || d.type === 'work' ? types[d.type] : d.type === 'study' ? copy.study : copy.records;
	if (verb === 'list') {
		const rows = all.filter(t => matches(d, t, t.title + ' ' + t.subject) && contains(t.subject, d.subject));
		return listing(name, [copy.name, copy.subject, copy.date, copy.minutes, copy.audience],
			rows.map(t => [t.title, t.subject, stamp(t.studiedAt), t.durationMinutes, audienceName(t.visibility)]), recordsLink);
	}
	if (!['create', 'edit', 'delete'].includes(verb)) return result(copy.unsupported);
	const matched = !d.match && !d.targetId && d.subjectFilter && d.filterDate && all.length === 1 ? { ...d, targetId: all[0].id } : d;
	const old = candidate(all, matched, t => t.title, t => [t.title, stamp(t.studiedAt), t.durationMinutes + copy.minuteUnit].join(' · '));
	if (old && 'type' in old) return old;
	const kind = old?.kind ?? (d.type === 'exercise' || d.type === 'work' ? d.type : 'study');
	const subject = d.subject || old?.subject;
	if (old && !subject) {
		const options = await readSubjects(ctx.signal);
		return ask(copy.whichSubject, 'subject', options.slice(0, 10).map(t => ({ label: t.name, patch: { subject: t.name } })));
	}
	const title = d.title || old?.title || subject || '';
	if (title.length > 512 || (subject?.length ?? 0) > 128 || (d.description?.length ?? 0) > 4096 || (d.minutes ?? 0) > 100000) return result(copy.invalidValue);
	const visibility = audience(d.visibility) || old?.visibility || 'private';
	const studiedAt = timestamp(d, ctx.now, old?.studiedAt);
	const tags = d.tag?.split(/[\s,、]+/u).filter(Boolean);
	const body = d.description || d.memo || undefined;
	if (!old) return hatadyForm({ type: 'log', kind, bookId: d.reference === 'book' ? d.parentId : undefined }, {
		title, subject, body, tags, visibility, date: day(new Date(studiedAt)), startedAt: d.time,
		durationSeconds: d.minutes == null ? undefined : d.minutes * 60, mediaWorkId: d.reference === 'work' ? d.parentId : undefined,
	}, [[types[kind], title], [copy.subject, subject !== title ? subject : undefined], [copy.minutes, d.minutes], [copy.memo, body], [copy.date, d.date]]);

	const payload = {
		title, subject, kind, body, visibility, durationMinutes: d.minutes, studiedAt, tags, startedAt: d.time || undefined,
		bookId: d.reference === 'book' ? d.parentId : undefined, mediaWorkId: d.reference === 'work' ? d.parentId : undefined,
	};
	return libraryChange(d, ctx, {
		name: types[kind], title, old, links: recordsLink, payload, confirm: visibility !== 'private' || old?.visibility != null && old.visibility !== visibility,
		version: t => snapshot(t, ['title', 'subject', 'studiedAt', 'durationSeconds', 'startedAt', 'kind', 'body', 'visibility', 'tags', 'fileIds', 'bookId', 'mediaWorkId', 'details']),
		fields: [
			[copy.name, old?.title, title], [copy.subject, old?.subject, subject], [copy.date, old && stamp(old.studiedAt), stamp(studiedAt)],
			[copy.minutes, old?.durationMinutes, d.minutes ?? old?.durationMinutes], [copy.memo, old?.body, body ?? old?.body],
			[copy.tag, old?.tags.join(', '), (tags || old?.tags)?.join(', ')], [copy.audience, old && audienceName(old.visibility), audienceName(visibility)],
		],
		reload: async logId => {
			const t = await misskeyApi('hata/hatady/logs/show', { logId }) as Log;
			return t.userId === $i?.id ? t : undefined;
		},
		save: async () => {
			await misskeyApi('hata/hatady/logs/update', { logId: old.id, ...payload });
			return old.id;
		},
		remove: logId => misskeyApi('hata/hatady/logs/delete', { logId }),
	});
}

export const hatady: Resolver = async (d, ctx) => {
	const missing = missingDateTime(d);
	if (missing) return missing;
	switch (d.kind) {
		case 'subject': return subjects(d, ctx);
		case 'goal': return goals(d, ctx);
		case 'log': case 'study': return logs({ type: 'study', ...d }, ctx);
		case 'memo': case 'bookmark': case 'book': return (await import('./books.js')).books(d, ctx);
		case 'session': case 'media': return (await import('./collection.js')).collection(d, ctx);
		default: return result(copy.unsupported);
	}
};
