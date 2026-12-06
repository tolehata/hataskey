/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 利用者の裁定): Hatady のデータを AI に渡すための書き出し（Markdown 1つ）。
// 含めるもの：記録の本文とタグ・本や作品や作業の一覧・目標と統計のまとめ・自分のみの記録も（すべて利用者が選んだ）。
// 構成：読み方 → まとめ → 目標 → 本 → 映画・ゲーム・作業 → 記録（月ごと・古い順）。AI に貼り付けても、人が読んでも分かる形にする。
// 値はサーバーの記録そのまま（書き換えない）。

import type { HatadyFullArchive } from '@/utility/hatady-export.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';

type AnyRecord = Record<string, unknown>;
export type HatadyAiGoal = { title?: string; termType?: string; targetDate?: string | null; metricType?: string | null; done?: boolean; progress?: { current?: number; target?: number | null; percent?: number | null } };
export type HatadyAiStats = { totalSeconds?: number; recordedDays?: number; streakDays?: number; activityKinds?: { kind: string; count: number; seconds?: number }[] };
export type HatadyAiExtras = { goals: HatadyAiGoal[]; stats: HatadyAiStats | null; since: string; until: string; kindLabel: string };

// 旗鯖fork(2026-12-02): 見出し・ラベルは表示中の言語で書く（文言は locales の _hata._hatady._aiExport）。テストで言語を切り替えられるよう、呼ぶたびに読む。
const copy = () => i18n.ts._hata._hatady._aiExport;
const copyX = () => i18n.tsx._hata._hatady._aiExport;
const label = (table: Record<string, string>, key: string): string | undefined => Object.hasOwn(table, key) ? table[key] : undefined;
const KIND = (key: string) => label(copy()._kinds, key);
const VISIBILITY = (key: string) => label(copy()._visibility, key);
const TAG = (key: string) => label(copy()._tags, key);
const BOOK_STATUS_KEYS = ['want', 'reading', 'finished', 'tsundoku'] as const;
const BOOK_STATUS = (key: string) => label(copy()._bookStatus, key);
const MEDIA_STATUS = (kind: string, key: string) => {
	const table = kind === 'movie' ? copy()._movieStatus : kind === 'game' ? copy()._gameStatus : kind === 'work' ? copy()._workStatus : null;
	return table ? label(table, key) : undefined;
};
const SESSION = (key: string) => label(copy()._session, key);
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const KIND_ORDER = ['study', 'movie', 'game', 'exercise', 'work', 'cooking', 'book'];

const text = (value: unknown) => typeof value === 'string' ? value : value == null ? '' : String(value);
/** 表の中で崩れないように（縦線・改行を逃がす） */
const cell = (value: unknown) => text(value).replace(/\|/gu, '\\|').replace(/\r?\n/gu, ' ').trim() || '—';

/** 秒を「1時間30分」「45分」に */
export function hatadyAiDuration(seconds: number | null | undefined): string {
	if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
	const minutes = Math.round(seconds / 60);
	const hours = Math.floor(minutes / 60), rest = minutes % 60;
	return hours ? rest ? copyX().durationHM({ hours, minutes: rest }) : copyX().durationH({ hours }) : copyX().durationM({ minutes });
}

const zeroDuration = () => copyX().durationM({ minutes: 0 });

function seconds(record: AnyRecord): number | null {
	const direct = Number(record.durationSeconds);
	if (Number.isFinite(direct) && direct > 0) return direct;
	const minutes = Number(record.minutes ?? record.durationMinutes);
	return Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : null;
}

function local(at: string, timeZone: string) {
	const instant = new Date(at);
	if (!Number.isFinite(instant.getTime())) return null;
	const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(instant).map(part => [part.type, part.value]));
	const day = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`).getUTCDay();
	const date = `${parts.year}-${parts.month}-${parts.day}`;
	const month = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', year: 'numeric', month: 'long' }).format(new Date(`${parts.year}-${parts.month}-01T00:00:00Z`));
	return { month, monthKey: `${parts.year}-${parts.month}`, date, day: copyX().dayWithWeekday({ date, weekday: copy()._weekdayShort[WEEK[day]] }), time: `${parts.hour}:${parts.minute}` };
}

type Row = { at: string; kind: string; title: string; body: string; spoiler: boolean; seconds: number | null; tags: string[]; visibility: string; facts: string[] };

function rows(archive: HatadyFullArchive): Row[] {
	const books = new Map(archive.books.map(book => [text(book.id), book]));
	const works = new Map(archive.works.map(raw => [text((raw as AnyRecord).id), raw as AnyRecord]));
	const logs = archive.logs.map((log): Row => {
		const details = (log.details ?? {}) as AnyRecord;
		const book = books.get(text(log.bookId));
		const work = works.get(text(log.mediaWorkId));
		return {
			at: text(log.studiedAt), kind: text(log.kind) || 'study', title: text(log.title), body: text(log.body), spoiler: details.spoiler === true, seconds: seconds(log),
			tags: Array.isArray(log.tags) ? log.tags.map(text) : log.tag ? [text(log.tag)] : [], visibility: text(log.visibility),
			facts: [log.subject ? copyX().subjectFact({ v: text(log.subject) }) : '', book ? copyX().bookFact({ v: copyX().bookTitle({ title: text(book.title) }) }) : '', work ? copyX().workFact({ v: copyX().quoted({ title: text(work.title) }) }) : '', details.calories != null ? `${text(details.calories)} kcal` : '', details.nextStep ? copyX().nextStepFact({ v: text(details.nextStep) }) : ''].filter(Boolean),
		};
	});
	const sessions = archive.sessions.map((raw): Row => {
		const session = raw as AnyRecord;
		const work = works.get(text(session.workId)) ?? (session.workSnapshot as AnyRecord | undefined);
		const kind = session.kind === 'movie_viewing' ? 'movie' : 'game';
		const sessionLabel = SESSION(text(session.kind));
		return {
			at: text(session.occurredAt), kind, title: text(work?.title), body: text(session.note), spoiler: session.noteSpoiler === true, seconds: seconds(session),
			tags: Array.isArray(session.tags) ? session.tags.map(text) : [], visibility: text(session.visibility),
			facts: [sessionLabel ? copyX().sessionKindFact({ v: sessionLabel }) : '', session.result ? copyX().resultFact({ v: text(session.result) }) : '', session.weapon ? copyX().weaponFact({ v: text(session.weapon) }) : '', session.rank ? copyX().rankFact({ v: text(session.rank) }) : '', session.route ? copyX().routeFact({ v: text(session.route) }) : ''].filter(Boolean),
		};
	});
	return [...logs, ...sessions].filter(row => Number.isFinite(Date.parse(row.at))).sort((a, b) => a.at.localeCompare(b.at));
}

function goalLine(goal: HatadyAiGoal): string {
	const term = goal.termType === 'long' ? copy().termLong : copy().termShort;
	const unit = (value: number) => goal.metricType === 'minutes' ? hatadyAiDuration(value * 60) || zeroDuration() : goal.metricType === 'books' ? copyX().booksUnit({ value }) : goal.metricType === 'logs' ? copyX().logsUnit({ value }) : String(value);
	const progress = goal.done ? copy().achieved : goal.metricType && goal.progress?.target != null ? `${unit(goal.progress.current ?? 0)} / ${unit(goal.progress.target)}${copyX().paren({ text: `${goal.progress.percent ?? 0}%` })}` : copy().notAchieved;
	const due = goal.targetDate ? copyX().due({ date: goal.targetDate.slice(0, 10) }) : copy().noDue;
	return `- [${term}] ${text(goal.title)} — ${progress}${due}`;
}

/** AI に渡す Markdown を組み立てる（archive は readAllHatadyArchive の結果。自分のみの記録も含む） */
export function buildHatadyAiMarkdown(archive: HatadyFullArchive, extras: HatadyAiExtras): string {
	const timeZone = archive.timezone || 'UTC';
	const exported = local(archive.exportedAt, timeZone);
	const records = rows(archive);
	const total = records.reduce((sum, row) => sum + (row.seconds ?? 0), 0);
	const byKind = Object.entries(records.reduce<Record<string, number>>((map, row) => ({ ...map, [row.kind]: (map[row.kind] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1] || KIND_ORDER.indexOf(a[0]) - KIND_ORDER.indexOf(b[0]));
	const c = copy(), cx = copyX();
	const list = (items: string[]) => items.join(c.listSep);
	const days = new Set(records.map(row => local(row.at, timeZone)?.day)).size;
	const period = extras.since || extras.until ? cx.periodRange({ since: extras.since || c.periodFrom, until: extras.until || c.periodTo }) : c.allPeriods;
	const lines: string[] = [
		c.title,
		'',
		c.intro,
		cx.exportedLine({ exportedAt: exported ? `${exported.date} ${exported.time}` : archive.exportedAt, timeZone, period, kinds: extras.kindLabel }),
		c.privateNote,
		c.structureNote,
		'',
		c.summaryHeading,
		'',
		cx.periodRecords({ count: records.length, breakdown: byKind.length ? cx.paren({ text: list(byKind.map(([kind, count]) => `${KIND(kind) ?? kind} ${count}`)) }) : '' }),
		cx.periodTotal({ total: hatadyAiDuration(total) || zeroDuration(), days }),
	];
	if (extras.stats) {
		lines.push(cx.overall({ days: extras.stats.recordedDays ?? 0, total: hatadyAiDuration(extras.stats.totalSeconds) || zeroDuration(), streak: extras.stats.streakDays ?? 0 }));
		const kinds = (extras.stats.activityKinds ?? []).filter(row => row.count > 0);
		if (kinds.length) lines.push(cx.overallKinds({ list: list(kinds.map(row => `${cx.kindCount({ kind: KIND(row.kind) ?? row.kind, count: row.count })}${row.seconds ? cx.paren({ text: hatadyAiDuration(row.seconds) }) : ''}`)) }));
	}
	const bookCount = (status: string) => archive.books.filter(book => book.status === status).length;
	lines.push(cx.books({ count: archive.books.length, breakdown: list(BOOK_STATUS_KEYS.map(status => `${BOOK_STATUS(status)} ${bookCount(status)}`)) }));
	const workKinds = ['movie', 'game', 'work'].map(kind => [kind, archive.works.filter(raw => (raw as AnyRecord).kind === kind).length] as const);
	lines.push(cx.works({ list: list(workKinds.map(([kind, count]) => `${KIND(kind)} ${count}`)) }), '');

	lines.push(c.goalsHeading, '');
	lines.push(...(extras.goals.length ? extras.goals.map(goalLine) : [c.noGoals]), '');

	lines.push(c.booksHeading, '');
	if (archive.books.length) {
		lines.push(c.booksTable, '| --- | --- | --- | --- | --- |');
		for (const book of archive.books) lines.push(`| ${cell(book.title)} | ${cell(book.author)} | ${cell(BOOK_STATUS(text(book.status)) ?? book.status)} | ${book.totalPages ? `${text(book.currentPage ?? 0)} / ${text(book.totalPages)}` : cell(book.currentPage)} | ${book.isFavorite ? '★' : '—'} |`);
		const memos = archive.bookMemos.filter(memo => text(memo.body ?? memo.text).trim());
		if (memos.length) {
			lines.push('', c.memosHeading);
			const titles = new Map(archive.books.map(book => [text(book.id), text(book.title)]));
			for (const memo of memos) lines.push(cx.memoLine({ title: cx.bookTitle({ title: titles.get(text(memo.bookId)) ?? '' }), page: memo.page != null ? ` p.${text(memo.page)}` : '', body: text(memo.body ?? memo.text).replace(/\r?\n/gu, ' ') }));
		}
	} else lines.push(c.noBooks);
	lines.push('');

	lines.push(c.worksHeading, '');
	if (archive.works.length) {
		lines.push(c.worksTable, '| --- | --- | --- | --- | --- | --- |');
		for (const raw of archive.works) {
			const work = raw as AnyRecord;
			const kind = text(work.kind);
			const rating = work.recommendationRating != null && Number.isFinite(Number(work.recommendationRating)) ? `${(Number(work.recommendationRating) / 2).toFixed(1)} / 5` : '—';
			const maker = [Array.isArray(work.genres) ? list(work.genres.map(text)) : '', text(work.creator ?? work.developer)].filter(Boolean).join(' / ');
			lines.push(`| ${cell(work.title)} | ${cell(KIND(kind) ?? kind)} | ${cell(MEDIA_STATUS(kind, text(work.status)) ?? work.status)} | ${rating} | ${cell(maker)} | ${work.reviewSpoiler ? c.spoilerOmitted : cell(work.review)} |`);
		}
	} else lines.push(c.noWorks);
	lines.push('');

	lines.push(c.recordsHeading, '');
	if (!records.length) lines.push(c.noRecords);
	let month = '';
	for (const row of records) {
		const at = local(row.at, timeZone)!;
		if (at.monthKey !== month) { month = at.monthKey; lines.push(`### ${at.month}`, ''); }
		const head = list([KIND(row.kind) ?? row.kind, hatadyAiDuration(row.seconds)].filter(Boolean));
		lines.push(`#### ${at.day} ${at.time} ${head}${row.title ? cx.headTitle({ title: row.title }) : ''}`);
		const meta = [...row.facts, cx.visibilityFact({ v: VISIBILITY(row.visibility) ?? (row.visibility || '—') })];
		lines.push(`- ${meta.join(c.metaSep)}`);
		if (row.tags.length) lines.push(cx.tagsLine({ tags: row.tags.map(tag => TAG(tag) ?? tag).join(c.tagSep) }));
		if (row.body.trim()) lines.push('', `${row.spoiler ? c.spoilerPrefix : ''}${row.body.trim()}`);
		lines.push('');
	}
	return `${lines.join('\n').trimEnd()}\n`;
}
