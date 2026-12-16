/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { getHataskFlowerState } from '@/utility/hatask-flower-v2.js';
import { isJournalEntry } from '@/utility/hatask-journal.js';
import { readAllHatadyArchive, prepareHatadyExport, downloadPreparedHatadyExport } from '@/utility/hatady-export.js';
import { copy, day, detail, inRange, mutation, result } from './core.js';
import { readInstruction } from './ja/intents.js';
import { downloadFile, saveHistory } from './export.js';
import { readPlanner } from './planner.js';
import { readMeals } from './meals.js';
import { readSubjects, readGoals, readLogs } from './hatady.js';
import { bookDetail, readBooks } from './books.js';
import { mediaKind, readSessions, readWorks } from './collection.js';
import { invalidated } from './records.js';
import type { Intent, Resolver } from './types.js';

const names: Record<string, string> = {
	hatabo: copy.export, hatady: 'Hatady', planner: 'Hatask', event: copy.event, task: copy.task, meal: copy.meal, flower: copy.catalog,
	issue: 'HataFeed', book: copy.book, memo: copy.readingMemo, bookmark: copy.bookmark, subject: copy.subject, goal: copy.goal,
	log: copy.study, exercise: copy.exercise, work: copy.work, media: copy.collection, session: copy.session,
};

export function transferIntent(raw: string, d: Intent) {
	const { plain } = readInstruction(raw);
	if (/お花|花図鑑|育てた花/.test(plain)) return { ...d, target: 'flower' };
	if (/運動記録|ランニング|ウォーキング/.test(plain)) return { ...d, target: 'exercise' };
	if (/作業記録|作業ログ/.test(plain)) return { ...d, target: 'work' };
	if (d.target === 'log') return { ...d, subjectFilter: plain.match(/英語|数学|国語|理科|社会|歴史|科学|物理|読書|地理|プログラミング|日本語|情報|生物|化学/)?.[0] };
	return d;
}

async function read(target: string, d: Intent) {
	switch (target) {
		case 'task': case 'event': case 'planner': {
			const store = await readPlanner();
			const data = store.plan.data;
			if (!data || !store.fresh && store.plan.status !== 'noop') throw invalidated();
			const tasks = data.todos.filter(t => !t.archivedAt && (!(d.from || d.to) || !!t.due && inRange(t.due, d)));
			const events = data.events.filter(t => !t.archivedAt && inRange(t.date, d));
			if (target === 'task') return tasks;
			if (target === 'event') return events;
			const [meals, flowers] = await Promise.all([readMeals(), getHataskFlowerState()]);
			return {
				tasks, events,
				meals: meals.raw.filter(t => isJournalEntry(t, 'meal') && inRange(t.date, d)),
				flowers: flowers.zukan.entries.filter(t => inRange(day(new Date(t.harvestedAt)), d)),
			};
		}
		case 'meal': return (await readMeals()).raw.filter(t => isJournalEntry(t, 'meal') && inRange(t.date, d));
		case 'flower': return (await getHataskFlowerState()).zukan.entries.filter(t => inRange(day(new Date(t.harvestedAt)), d));
		case 'subject': return (await readSubjects()).map(t => ({ name: t.name, color: t.color, logCount: t.logCount }));
		case 'goal': return (await readGoals()).filter(t => inRange(day(new Date(t.createdAt)), d));
		case 'log': case 'exercise': case 'work':
			return (await readLogs({ ...d, type: target === 'log' ? 'study' : target })).map(t => ({
				title: t.title, kind: t.kind, studiedAt: t.studiedAt, subject: t.subject, body: t.body, startedAt: t.startedAt,
				minutes: t.durationMinutes, seconds: t.durationSeconds, tags: t.tags, visibility: t.visibility, details: t.details,
			}));
		case 'media': return (await readWorks(mediaKind(d))).filter(t => inRange(day(new Date(t.createdAt)), d));
		case 'session': {
			const medium = mediaKind(d);
			return (await readSessions()).filter(t => (!medium || (medium === 'movie') === (t.kind === 'movie_viewing')) && inRange(day(new Date(t.occurredAt)), d));
		}
		case 'book': return (await readBooks()).filter(t => inRange(day(new Date(t.createdAt)), d));
		case 'bookmark': case 'memo': {
			const rows: Record<string, unknown>[] = [];
			for (const book of await readBooks()) {
				const info = await bookDetail(book.id);
				for (const row of (target === 'memo' ? info.memos : info.bookmarks)) {
					if (inRange(day(new Date(row.createdAt)), d)) rows.push({ ...row, book: book.title });
				}
			}
			return rows;
		}
		case 'issue':
			return misskeyApi('hata/feedback/issues/export', {
				projectId: d.projectId, includeAuthors: false, includeCode: false,
				createdFrom: d.from ? new Date(d.from + 'T00:00:00').toISOString() : undefined,
				createdTo: d.to ? new Date(d.to + 'T23:59:59.999').toISOString() : undefined,
			});
		default: throw invalidated();
	}
}

function plainText(data: unknown): string {
	if (Array.isArray(data)) return data.map(plainText).join('\n\n');
	if (data && typeof data === 'object') return Object.entries(data).filter(([, v]) => v != null).map(([k, v]) => k + '\t' + plainText(v)).join('\n');
	return String(data ?? '');
}

export const transfer: Resolver = async (d, ctx) => {
	const target = d.target || '';
	const name = names[target];
	const owner = $i?.id;
	if (!owner || !name) return result(copy.unsupported);
	if (target === 'subject' && (d.from || d.to)) return result(copy.unsupported);
	if (target === 'issue' && !(await misskeyApi('hata/feedback/available', {}, undefined, ctx.signal)).available) return result(copy.notAllowed);
	const format = d.format === 'txt' ? 'txt' : 'json';
	const table = detail([
		[copy.field, name], [copy.start, d.from], [copy.end, d.to], [copy.subject, d.subjectFilter],
		[copy.recordType, format.toUpperCase()], [copy.value, target === 'planner' ? copy.plannerScope : target === 'issue' ? copy.issueScope : undefined],
	]);
	const answer = { text: i18n.tsx._hata._hatabo.downloaded({ name }), table };
	return mutation('export.download', { target, format, from: d.from, to: d.to, subject: d.subjectFilter }, { text: copy.toDownload, table }, async () => {
		if (target === 'hatabo') {
			const ok = await saveHistory(format, d);
			return { answer: ok ? answer : { text: copy.noMatch } };
		}
		if (target === 'hatady') {
			const archive = await readAllHatadyArchive({ kinds: [], since: d.from ? Date.parse(d.from + 'T00:00:00') : null, until: d.to ? Date.parse(d.to + 'T23:59:59.999') : null });
			if ($i?.id !== owner) throw invalidated();
			downloadPreparedHatadyExport(prepareHatadyExport(archive, format));
		} else {
			const data = await read(target, d);
			if ($i?.id !== owner) throw invalidated();
			if (Array.isArray(data) && !data.length) return { answer: { text: copy.noMatch } };
			const filename = 'Hataskey-' + target + '-' + day(ctx.now) + '.' + format;
			if (format === 'txt') downloadFile(filename, plainText(data), 'text/plain');
			else downloadFile(filename, JSON.stringify({ exportedAt: ctx.now.toISOString(), data }, null, 2));
		}
		return { answer };
	}, { confirm: true });
};
