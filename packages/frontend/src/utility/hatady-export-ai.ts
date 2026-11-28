/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 利用者の裁定): Hatady のデータを AI に渡すための書き出し（Markdown 1つ）。
// 含めるもの：記録の本文とタグ・本や作品や作業の一覧・目標と統計のまとめ・自分のみの記録も（すべて利用者が選んだ）。
// 構成：読み方 → まとめ → 目標 → 本 → 映画・ゲーム・作業 → 記録（月ごと・古い順）。AI に貼り付けても、人が読んでも分かる形にする。
// 文言は日本語で持つ（Hatady の新しいデザインと同じ）。値はサーバーの記録そのまま（書き換えない）。

import type { HatadyFullArchive } from '@/utility/hatady-export.js';

type AnyRecord = Record<string, unknown>;
export type HatadyAiGoal = { title?: string; termType?: string; targetDate?: string | null; metricType?: string | null; done?: boolean; progress?: { current?: number; target?: number | null; percent?: number | null } };
export type HatadyAiStats = { totalSeconds?: number; recordedDays?: number; streakDays?: number; activityKinds?: { kind: string; count: number; seconds?: number }[] };
export type HatadyAiExtras = { goals: HatadyAiGoal[]; stats: HatadyAiStats | null; since: string; until: string; kindLabel: string };

const KIND: Record<string, string> = { study: '学習', movie: '映画', game: 'ゲーム', exercise: '運動', work: '作業', cooking: '料理', book: '本' };
const VISIBILITY: Record<string, string> = { public: '公開', followers: 'フォロワー', private: '自分のみ' };
const TAG: Record<string, string> = { strength: '得意', weak: '苦手', interest: '興味', effort: 'がんばった', recommend: 'おすすめ', progress: '進捗', smooth: '順調', blocked: '躓いている', review: '見てほしい', doneDay: '今日の完了', doneAll: '全体の完了', movie: '映画', game: 'ゲーム' };
const BOOK_STATUS: Record<string, string> = { want: '読みたい', reading: '読書中', finished: '読了', tsundoku: '積読' };
const MEDIA_STATUS: Record<string, Record<string, string>> = {
	movie: { planned: 'これから', in_progress: '鑑賞中', completed: '鑑賞済み', on_hold: '一時休止', dropped: '中断' },
	game: { planned: 'これから', in_progress: 'プレイ中', completed: 'クリア済み', mastered: '完全達成', on_hold: '一時休止', dropped: '中断' },
	work: { in_progress: '進行中', completed: '完了', on_hold: '保留' },
};
const SESSION: Record<string, string> = { movie_viewing: '鑑賞', game_play: '通常プレイ', game_match: '対戦', game_pve: '協力プレイ', game_roguelike: 'ローグライク' };
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

const text = (value: unknown) => typeof value === 'string' ? value : value == null ? '' : String(value);
/** 表の中で崩れないように（縦線・改行を逃がす） */
const cell = (value: unknown) => text(value).replace(/\|/gu, '\\|').replace(/\r?\n/gu, ' ').trim() || '—';

/** 秒を「1時間30分」「45分」に */
export function hatadyAiDuration(seconds: number | null | undefined): string {
	if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
	const minutes = Math.round(seconds / 60);
	const hours = Math.floor(minutes / 60), rest = minutes % 60;
	return hours ? rest ? `${hours}時間${rest}分` : `${hours}時間` : `${minutes}分`;
}

function seconds(record: AnyRecord): number | null {
	const direct = Number(record.durationSeconds);
	if (Number.isFinite(direct) && direct > 0) return direct;
	const minutes = Number(record.minutes ?? record.durationMinutes);
	return Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : null;
}

function local(at: string, timeZone: string) {
	const date = new Date(at);
	if (!Number.isFinite(date.getTime())) return null;
	const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(date).map(part => [part.type, part.value]));
	const day = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`).getUTCDay();
	return { month: `${parts.year}年${Number(parts.month)}月`, monthKey: `${parts.year}-${parts.month}`, day: `${parts.year}-${parts.month}-${parts.day}（${WEEK[day]}）`, time: `${parts.hour}:${parts.minute}` };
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
			facts: [log.subject ? `分野：${text(log.subject)}` : '', book ? `本：『${text(book.title)}』` : '', work ? `作業：「${text(work.title)}」` : '', details.calories != null ? `${text(details.calories)} kcal` : '', details.nextStep ? `次にやること：${text(details.nextStep)}` : ''].filter(Boolean),
		};
	});
	const sessions = archive.sessions.map((raw): Row => {
		const session = raw as AnyRecord;
		const work = works.get(text(session.workId)) ?? (session.workSnapshot as AnyRecord | undefined);
		const kind = session.kind === 'movie_viewing' ? 'movie' : 'game';
		return {
			at: text(session.occurredAt), kind, title: text(work?.title), body: text(session.note), spoiler: session.noteSpoiler === true, seconds: seconds(session),
			tags: Array.isArray(session.tags) ? session.tags.map(text) : [], visibility: text(session.visibility),
			facts: [SESSION[text(session.kind)] ? `記録の種類：${SESSION[text(session.kind)]}` : '', session.result ? `結果：${text(session.result)}` : '', session.weapon ? `武器・装備：${text(session.weapon)}` : '', session.rank ? `ランク：${text(session.rank)}` : '', session.route ? `ルート：${text(session.route)}` : ''].filter(Boolean),
		};
	});
	return [...logs, ...sessions].filter(row => Number.isFinite(Date.parse(row.at))).sort((a, b) => a.at.localeCompare(b.at));
}

function goalLine(goal: HatadyAiGoal): string {
	const term = goal.termType === 'long' ? '長期' : '短期';
	const unit = (value: number) => goal.metricType === 'minutes' ? hatadyAiDuration(value * 60) || '0分' : goal.metricType === 'books' ? `${value}冊` : goal.metricType === 'logs' ? `${value}件` : String(value);
	const progress = goal.done ? '達成' : goal.metricType && goal.progress?.target != null ? `${unit(goal.progress.current ?? 0)} / ${unit(goal.progress.target)}（${goal.progress.percent ?? 0}%）` : '未達成';
	const due = goal.targetDate ? `・期限 ${goal.targetDate.slice(0, 10)}` : '・期限なし';
	return `- [${term}] ${text(goal.title)} — ${progress}${due}`;
}

/** AI に渡す Markdown を組み立てる（archive は readAllHatadyArchive の結果。自分のみの記録も含む） */
export function buildHatadyAiMarkdown(archive: HatadyFullArchive, extras: HatadyAiExtras): string {
	const timeZone = archive.timezone || 'UTC';
	const exported = local(archive.exportedAt, timeZone);
	const records = rows(archive);
	const total = records.reduce((sum, row) => sum + (row.seconds ?? 0), 0);
	const byKind = Object.entries(records.reduce<Record<string, number>>((map, row) => ({ ...map, [row.kind]: (map[row.kind] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1] || Object.keys(KIND).indexOf(a[0]) - Object.keys(KIND).indexOf(b[0]));
	const days = new Set(records.map(row => local(row.at, timeZone)?.day)).size;
	const period = extras.since || extras.until ? `${extras.since || '最初'} 〜 ${extras.until || '今日'}` : 'すべての期間';
	const lines: string[] = [
		'# Hatady の記録',
		'',
		'> このファイルは Hatady（学習・読書・映画・ゲーム・運動・作業・料理の記録）から書き出したものです。AI に読ませるときは、そのまま貼り付けてください。',
		`> 書き出した日時：${exported ? `${exported.day.replace(/（.）/u, '')} ${exported.time}` : archive.exportedAt}（${timeZone}）／記録の期間：${period}／活動の種類：${extras.kindLabel}`,
		'> 公開範囲が「自分のみ」の記録も含みます。時刻は書き出した人の時間帯。「目標」と「統計」は期間に関係なく、書き出した時点の全体の値です。',
		'> 構成：まとめ → 目標 → 本 → 映画・ゲーム・作業 → 記録（月ごと・古い順）。記録の「タグ」は本人がつけた札です。',
		'',
		'## まとめ',
		'',
		`- この期間の記録：${records.length}件${byKind.length ? `（${byKind.map(([kind, count]) => `${KIND[kind] ?? kind} ${count}`).join('・')}）` : ''}`,
		`- この期間の合計時間：${hatadyAiDuration(total) || '0分'}／記録した日：${days}日`,
	];
	if (extras.stats) {
		lines.push(`- 全体：記録した日 ${extras.stats.recordedDays ?? 0}日・合計 ${hatadyAiDuration(extras.stats.totalSeconds) || '0分'}・今の連続 ${extras.stats.streakDays ?? 0}日`);
		const kinds = (extras.stats.activityKinds ?? []).filter(row => row.count > 0);
		if (kinds.length) lines.push(`- 全体の種類ごと：${kinds.map(row => `${KIND[row.kind] ?? row.kind} ${row.count}件${row.seconds ? `（${hatadyAiDuration(row.seconds)}）` : ''}`).join('・')}`);
	}
	const bookCount = (status: string) => archive.books.filter(book => book.status === status).length;
	lines.push(`- 本：${archive.books.length}冊（${Object.entries(BOOK_STATUS).map(([status, label]) => `${label} ${bookCount(status)}`).join('・')}）`);
	const workKinds = ['movie', 'game', 'work'].map(kind => [kind, archive.works.filter(raw => (raw as AnyRecord).kind === kind).length] as const);
	lines.push(`- 作品・作業：${workKinds.map(([kind, count]) => `${KIND[kind]} ${count}`).join('・')}`, '');

	lines.push('## 目標', '');
	lines.push(...(extras.goals.length ? extras.goals.map(goalLine) : ['- まだ目標がありません']), '');

	lines.push('## 本', '');
	if (archive.books.length) {
		lines.push('| 題 | 著者 | 状態 | 読んだページ | お気に入り |', '| --- | --- | --- | --- | --- |');
		for (const book of archive.books) lines.push(`| ${cell(book.title)} | ${cell(book.author)} | ${cell(BOOK_STATUS[text(book.status)] ?? book.status)} | ${book.totalPages ? `${text(book.currentPage ?? 0)} / ${text(book.totalPages)}` : cell(book.currentPage)} | ${book.isFavorite ? '★' : '—'} |`);
		const memos = archive.bookMemos.filter(memo => text(memo.body ?? memo.text).trim());
		if (memos.length) {
			lines.push('', '### 内容メモ');
			const titles = new Map(archive.books.map(book => [text(book.id), text(book.title)]));
			for (const memo of memos) lines.push(`- 『${titles.get(text(memo.bookId)) ?? ''}』${memo.page != null ? ` p.${text(memo.page)}` : ''}：${text(memo.body ?? memo.text).replace(/\r?\n/gu, ' ')}`);
		}
	} else lines.push('- まだ本がありません');
	lines.push('');

	lines.push('## 映画・ゲーム・作業', '');
	if (archive.works.length) {
		lines.push('| 題 | 種類 | 状態 | おすすめ度 | ジャンル・制作 | 感想 |', '| --- | --- | --- | --- | --- | --- |');
		for (const raw of archive.works) {
			const work = raw as AnyRecord;
			const kind = text(work.kind);
			const rating = work.recommendationRating != null && Number.isFinite(Number(work.recommendationRating)) ? `${(Number(work.recommendationRating) / 2).toFixed(1)} / 5` : '—';
			const maker = [Array.isArray(work.genres) ? work.genres.join('・') : '', text(work.creator ?? work.developer)].filter(Boolean).join(' / ');
			lines.push(`| ${cell(work.title)} | ${cell(KIND[kind] ?? kind)} | ${cell(MEDIA_STATUS[kind]?.[text(work.status)] ?? work.status)} | ${rating} | ${cell(maker)} | ${work.reviewSpoiler ? '[ネタバレのため省略]' : cell(work.review)} |`);
		}
	} else lines.push('- まだ作品・作業がありません');
	lines.push('');

	lines.push('## 記録', '');
	if (!records.length) lines.push('- この期間の記録はありません');
	let month = '';
	for (const row of records) {
		const at = local(row.at, timeZone)!;
		if (at.monthKey !== month) { month = at.monthKey; lines.push(`### ${at.month}`, ''); }
		const head = [KIND[row.kind] ?? row.kind, hatadyAiDuration(row.seconds)].filter(Boolean).join('・');
		lines.push(`#### ${at.day} ${at.time} ${head}${row.title ? `「${row.title}」` : ''}`);
		const meta = [...row.facts, `公開範囲：${VISIBILITY[row.visibility] ?? (row.visibility || '—')}`];
		lines.push(`- ${meta.join(' ／ ')}`);
		if (row.tags.length) lines.push(`- タグ：${row.tags.map(tag => TAG[tag] ?? tag).join('、')}`);
		if (row.body.trim()) lines.push('', `${row.spoiler ? '[ネタバレ] ' : ''}${row.body.trim()}`);
		lines.push('');
	}
	return `${lines.join('\n').trimEnd()}\n`;
}
