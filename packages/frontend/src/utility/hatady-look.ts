/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 段階8): Hatady の新しいデザイン（キャンバス HatadyPC / HatadyMobile）で共用する小物。
// 種類の名前とアイコン・記録の数え方・相対時刻・ホームの「記録状況」と「軌跡」の組み立て。文言はボードのまま日本語で持つ。

import type { HatadyActivity, HatadyLogKind, HatadyMediaWork } from '@/utility/hatady-media.js';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import { activityData, activityKind } from '@/utility/hatady-home.js';
import { hatadyDuration } from '@/utility/hatady-ui.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
const lookCopy = () => i18n.ts._hata._hatady._look;
const lookCopyX = () => i18n.tsx._hata._hatady._look;
const GRASS_MONTH = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', month: 'short' });
const GRASS_DAY = new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', month: 'long', day: 'numeric' });

/** 活動の種類（ボードの KIND・TL_KINDS と同じ並び・名前・アイコン） */
export const HATADY_LOOK_KINDS: readonly { id: HatadyLogKind; label: string; icon: HatadyIconName }[] = [
	{ id: 'study', get label() { return lookCopy().study; }, icon: 'study' },
	{ id: 'movie', get label() { return lookCopy().movie; }, icon: 'movie' },
	{ id: 'game', get label() { return lookCopy().game; }, icon: 'game' },
	{ id: 'exercise', get label() { return lookCopy().exercise; }, icon: 'exercise' },
	{ id: 'work', get label() { return lookCopy().work; }, icon: 'work' },
	{ id: 'cooking', get label() { return lookCopy().cooking; }, icon: 'cooking' },
];

export function hatadyLookKind(kind: HatadyLogKind): { id: HatadyLogKind; label: string; icon: HatadyIconName } {
	return HATADY_LOOK_KINDS.find(item => item.id === kind) ?? HATADY_LOOK_KINDS[0];
}

/** 記録の公開範囲（ボードの TL_VIS） */
export const HATADY_LOOK_VISIBILITY: Record<string, { label: string; icon: HatadyIconName }> = {
	public: { get label() { return lookCopy().public; }, icon: 'world' },
	followers: { get label() { return lookCopy().followers; }, icon: 'users' },
	private: { get label() { return lookCopy().onlyMe; }, icon: 'lock' },
};

/** 「5分前」「2時間前」「昨日」「3日前」、それより前は日付（ボードの ago の書き方） */
export function hatadyAgo(value: string | number | Date, now = new Date()): string {
	const at = new Date(value);
	const time = at.getTime();
	if (!Number.isFinite(time)) return '';
	const minutes = Math.floor((now.getTime() - time) / 60000);
	if (minutes < 1) return lookCopy().justNow;
	if (minutes < 60) return lookCopyX().minutesAgo({ minutes });
	const hours = Math.floor(minutes / 60);
	const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	const days = Math.round((day(now) - day(at)) / 86400000);
	if (days <= 0) return lookCopyX().hoursAgo({ hours });
	if (days === 1) return lookCopy().yesterday;
	if (days < 7) return lookCopyX().daysAgo({ days });
	return new Intl.DateTimeFormat(versatileLang, at.getFullYear() === now.getFullYear() ? { month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' }).format(at);
}

/** 記録のリアクションの合計と返信の数（カード・やったことの右の数字） */
export function hatadyActivityCounts(activity: HatadyActivity): { comments: number; reactions: number } {
	const source = (activity.study ?? activity.media?.session ?? activity) as { commentsCount?: number; reactions?: unknown };
	const reactions = source.reactions;
	const total = Array.isArray(reactions)
		? reactions.reduce((sum: number, item: { count?: number }) => sum + (Number(item?.count) || 0), 0)
		: reactions && typeof reactions === 'object' ? Object.values(reactions as Record<string, number>).reduce((sum, count) => sum + (Number(count) || 0), 0) : 0;
	return { comments: Number(source.commentsCount) || 0, reactions: total };
}

/** やったことの1行（種類・題・「45分 ・ 2時間前」） */
export function hatadyDoneRow(activity: HatadyActivity, now = new Date()) {
	const data = activityData(activity);
	const kind = hatadyLookKind(activityKind(activity));
	const meta = [data.seconds ? hatadyDuration(data.seconds) : '', hatadyAgo(activity.occurredAt, now)].filter(Boolean).join(' ・ ');
	return { id: activity.id, kind, title: data.title || kind.label, meta, ...hatadyActivityCounts(activity) };
}

export type HatadyLookBook = { id: string; title: string; status?: string; currentPage?: number | null; totalPages?: number | null; updatedAt?: string | null; createdAt?: string | null };
export type HatadyLookTodo =
	| { key: string; type: 'today'; icon: HatadyIconName; title: string; sub: string; action: string }
	| { key: string; type: 'first' | 'add'; icon: HatadyIconName; title: string; sub: string; action: string }
	| { key: string; type: 'book'; icon: HatadyIconName; title: string; sub: string; action: string; bookId: string }
	| { key: string; type: 'work' | 'media'; icon: HatadyIconName; title: string; sub: string; action: string; work: HatadyMediaWork };

function daysSince(value: string | null | undefined, now: Date): number | null {
	if (!value) return null;
	const time = Date.parse(value);
	if (!Number.isFinite(time)) return null;
	const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	return Math.max(0, Math.round((day(now) - day(new Date(time))) / 86400000));
}

/**
 * 記録状況（キャンバス HatadyPC の HD_TODO）。せかす言い方はしない。
 * 今日の記録がまだ（今日もう記録していれば出さない）→ 読書中の本 → 止まっている作業（最後の記録が「躓いている」・一時休止）→ 次に観たい・遊びたい（これからの作品のうち最新の1つずつ）。
 * はじめて使う人（記録も本も作品もまだ無い）は「最初の記録」と「本や作品の追加」。
 */
const shortActions = (): Record<string, string> => ({
	[lookCopy().actionRecord]: lookCopy().shortRecord,
	[lookCopy().actionContinue]: lookCopy().shortContinue,
	[lookCopy().actionProgress]: lookCopy().shortProgress,
	[lookCopy().actionWatched]: lookCopy().shortRecord,
	[lookCopy().actionPlayed]: lookCopy().shortRecord,
	[lookCopy().actionAdd]: lookCopy().shortAdd,
});

/** 旗鯖fork(2026-11-27 段階8g): スマホの記録状況のボタンの短い名前（キャンバス HatadyMobile の HD_TODO）。読み上げは元の名前を使う */
export function hatadyLookShortAction(action: string): string {
	return shortActions()[action] ?? action;
}

export function hatadyLookTodos(input: { fresh: boolean; recordedToday: boolean; streakDays: number; books: HatadyLookBook[]; works: HatadyMediaWork[] }, now = new Date()): HatadyLookTodo[] {
	if (input.fresh) {
		return [
			{ key: 'first', type: 'first', icon: 'pencil', title: lookCopy().tryMakingFirstRecord, sub: lookCopy().shortCounts, action: lookCopy().actionRecord },
			{ key: 'add', type: 'add', icon: 'bookPlus', title: lookCopy().addBookTitleYoure, sub: lookCopy().onceAddedWhatsNext, action: lookCopy().actionAdd },
		];
	}
	const items: HatadyLookTodo[] = [];
	if (!input.recordedToday) {
		items.push({ key: 'today', type: 'today', icon: 'pencil', title: lookCopy().noRecordYetToday, sub: input.streakDays > 0 ? lookCopyX().streak({ streakDays: input.streakDays }) : lookCopy().shortCounts, action: lookCopy().actionRecord });
	}
	const recent = (value: { updatedAt?: string | null; createdAt?: string | null }) => Date.parse(value.updatedAt ?? value.createdAt ?? '') || 0;
	for (const book of input.books.filter(item => item.status === 'reading').sort((a, b) => recent(b) - recent(a))) {
		const pages = book.totalPages ? lookCopyX().pagesOf({ p: book.currentPage ?? 0, totalPages: book.totalPages }) : book.currentPage ? lookCopyX().upToPage({ currentPage: book.currentPage }) : lookCopy().reading;
		items.push({ key: `book:${book.id}`, type: 'book', icon: 'study', title: lookCopyX().readingTitle({ title: book.title }), sub: pages, action: lookCopy().actionContinue, bookId: book.id });
	}
	const ownWorks = input.works.filter(work => work.kind === 'work');
	for (const work of ownWorks) {
		const activity = (work as HatadyMediaWork & { activity?: { tags?: string[]; latest?: { studiedAt?: string | null } | null } | null }).activity;
		const tags = activity?.tags ?? [];
		if (work.status === 'completed' || tags.includes('doneAll')) continue;
		const blocked = tags.includes('blocked');
		if (!blocked && work.status !== 'on_hold') continue;
		const days = daysSince(activity?.latest?.studiedAt, now);
		const since = days == null ? '' : days === 0 ? lookCopy().sinceToday : lookCopyX().sinceDays({ days });
		items.push({ key: `work:${work.id}`, type: 'work', icon: 'work', title: lookCopyX().quotedTitle({ title: work.title }), sub: lookCopyX().workSub({ p: blocked ? lookCopy().stuck : lookCopy().hold, since }), action: lookCopy().actionProgress, work });
	}
	for (const kind of ['movie', 'game'] as const) {
		const next = input.works.filter(work => work.kind === kind && work.status === 'planned').sort((a, b) => recent(b) - recent(a))[0];
		if (!next) continue;
		items.push({ key: `media:${next.id}`, type: 'media', icon: kind, title: (kind === 'movie' ? lookCopyX().nextWatch : lookCopyX().nextPlay)({ title: next.title }), sub: lookCopyX().fromCollection({ p: kind === 'movie' ? lookCopy().movie : lookCopy().game }), action: kind === 'movie' ? lookCopy().actionWatched : lookCopy().actionPlayed, work: next });
	}
	return items;
}

/** 軌跡の帯の1区切り。色の段はボードの並び（アクセント・sub・muted・line2） */
export type HatadyLookSegment = { width: number; tone: 'accent' | 'sub' | 'muted' | 'line' };
const TONES: HatadyLookSegment['tone'][] = ['accent', 'sub', 'muted', 'line'];

/** 軌跡の「記録」：今月の記録日・連続・合計時間と、種類ごとの記録の数の内訳（多い順に4つまで帯にする） */
export function hatadyLookRecordTrail(stats: { streakDays?: number; totalSeconds?: number; daily?: { date: string; count: number }[]; activityKinds?: { kind: string; count: number }[] } | null, now = new Date()) {
	const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-`;
	const days = (stats?.daily ?? []).filter(row => row.date.startsWith(month) && row.count > 0).length;
	const kinds = (stats?.activityKinds ?? []).filter(row => row.count > 0).sort((a, b) => b.count - a.count);
	const total = kinds.reduce((sum, row) => sum + row.count, 0);
	const percent = (count: number) => total ? Math.round(count / total * 100) : 0;
	return {
		stats: [
			{ label: lookCopy().daysRecordedMonth, n: days, unit: lookCopy().daysUnit },
			{ label: lookCopy().streak2, n: stats?.streakDays ?? 0, unit: lookCopy().daysUnit },
			{ label: lookCopy().total, n: Math.floor((stats?.totalSeconds ?? 0) / 3600), unit: lookCopy().hoursUnit },
		],
		segments: kinds.slice(0, 4).map((row, index): HatadyLookSegment => ({ width: total ? row.count / total * 100 : 0, tone: TONES[index] })),
		barLabel: total ? lookCopyX().breakdown({ p: kinds.map(row => `${hatadyLookKind(row.kind as HatadyLogKind).label} ${percent(row.count)}%`).join(lookCopy().listSep) }) : lookCopy().noRecordsYet,
	};
}

/** 軌跡の「本」：読書中・読了・積読と、その割合の帯（読みたいは数えない） */
export function hatadyLookBookTrail(books: HatadyLookBook[]) {
	const count = (status: string) => books.filter(book => book.status === status).length;
	const reading = count('reading'), finished = count('finished'), tsundoku = count('tsundoku');
	const total = reading + finished + tsundoku;
	return {
		stats: [
			{ label: lookCopy().reading, n: reading, unit: lookCopy().booksUnit },
			{ label: lookCopy().finished, n: finished, unit: lookCopy().booksUnit },
			{ label: lookCopy().backlog, n: tsundoku, unit: lookCopy().booksUnit },
		],
		segments: total ? [reading, finished, tsundoku].map((n, index): HatadyLookSegment => ({ width: n / total * 100, tone: TONES[index] })) : [],
		barLabel: total ? lookCopyX().bookBar({ total, reading, finished, tsundoku }) : lookCopy().noBooksYet,
	};
}

/** 記録の草の1マス。null は今週の今日より後（まだ来ていない日） */
export type HatadyLookGrassCell = { date: string; count: number; level: 0 | 1 | 2 | 3 | 4; label: string } | null;
export type HatadyLookGrass = { weeks: { cells: HatadyLookGrassCell[]; month: string | null }[]; recordedDays: number; label: string };
/** 記録の草が見せる週の数の上限（1年） */
export const HATADY_LOOK_GRASS_WEEKS = 53;
const DAY_MS = 86400000;
type GrassDay = { date: string; count: number };

/**
 * 旗鯖fork(2026-11-28 利用者の指示): 軌跡の「記録の草」。日曜始まりの週の列に並べる（新しい週が右）。
 * 数は stats の daily（全期間・その人のタイムゾーンの日ごと。「今月の記録日」と同じ数え方）、無いときは heatmap（140日）。
 * 今日は heatmap の最後の日（その人の今日）、無いときは端末の今日。濃さはその日の記録の数で 0・1・2・3・4件以上 の5段階。
 * 日付は文字列のまま UTC の暦として数える（端末のタイムゾーンで1日ずれないように）
 */
export function hatadyLookGrass(stats: { daily?: GrassDay[]; heatmap?: GrassDay[] } | null | undefined, weeks: number, now = new Date()): HatadyLookGrass {
	const columns = Math.max(1, Math.min(HATADY_LOOK_GRASS_WEEKS, Math.floor(weeks) || 0));
	const heatmap = stats?.heatmap ?? [];
	const counts = new Map((stats?.daily ?? heatmap).map(row => [row.date, row.count]));
	const lastDate = heatmap.length ? heatmap[heatmap.length - 1].date : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
	const todayMs = Date.parse(`${lastDate}T00:00:00Z`);
	const firstMs = todayMs - (new Date(todayMs).getUTCDay() + (columns - 1) * 7) * DAY_MS;
	let recordedDays = 0;
	const result = Array.from({ length: columns }, (_, column) => {
		let month: string | null = null;
		const cells = Array.from({ length: 7 }, (_day, row): HatadyLookGrassCell => {
			const at = new Date(firstMs + (column * 7 + row) * DAY_MS);
			if (at.getTime() > todayMs) return null;
			const date = at.toISOString().slice(0, 10);
			const count = Math.max(0, counts.get(date) ?? 0);
			if (count > 0) recordedDays++;
			if (at.getUTCDate() === 1) month = GRASS_MONTH.format(at);
			const name = GRASS_DAY.format(at);
			return { date, count, level: Math.min(4, count) as 0 | 1 | 2 | 3 | 4, label: count ? lookCopyX().grassCount({ name, count }) : lookCopyX().grassNone({ name }) };
		});
		return { cells, month };
	});
	return { weeks: result, recordedDays, label: lookCopyX().grassLabel({ columns, recordedDays }) };
}

/** コレクションの作品の種類（ボードの CL_KINDS） */
export const HATADY_LOOK_COLLECTION_KINDS: readonly { id: string; label: string; icon: HatadyIconName }[] = [
	{ id: 'all', get label() { return i18n.ts._hata._hatady._collectionNav.all; }, icon: 'grid' },
	{ id: 'book', get label() { return i18n.ts._hata._hatady._collectionNav.books; }, icon: 'book' },
	{ id: 'movie', get label() { return i18n.ts._hata._hatady._collectionNav.movies; }, icon: 'movie' },
	{ id: 'game', get label() { return i18n.ts._hata._hatady._collectionNav.games; }, icon: 'game' },
	{ id: 'work', get label() { return i18n.ts._hata._hatady._collectionNav.work; }, icon: 'briefcase' },
];

/** コレクションの状態（ボードの CL_STATUS。名前は今の Hatady と同じ） */
export const HATADY_LOOK_COLLECTION_STATUS: Record<string, readonly { value: string; label: string }[]> = {
	book: [{ value: 'want', get label() { return lookCopy().wantRead; } }, { value: 'reading', get label() { return lookCopy().reading; } }, { value: 'finished', get label() { return lookCopy().finished; } }, { value: 'tsundoku', get label() { return lookCopy().backlog; } }],
	movie: [{ value: 'planned', get label() { return lookCopy().planned; } }, { value: 'in_progress', get label() { return lookCopy().watching; } }, { value: 'completed', get label() { return lookCopy().watched; } }, { value: 'on_hold', get label() { return lookCopy().hold; } }, { value: 'dropped', get label() { return lookCopy().dropped; } }],
	game: [{ value: 'planned', get label() { return lookCopy().planned; } }, { value: 'in_progress', get label() { return lookCopy().playing; } }, { value: 'completed', get label() { return lookCopy().cleared; } }, { value: 'mastered', get label() { return lookCopy().mastered; } }, { value: 'on_hold', get label() { return lookCopy().hold; } }, { value: 'dropped', get label() { return lookCopy().dropped; } }],
	work: [{ value: 'in_progress', get label() { return lookCopy().progress; } }, { value: 'completed', get label() { return lookCopy().done; } }, { value: 'on_hold', get label() { return lookCopy().holdStatus; } }],
};

export function hatadyLookStatusName(kind: string, status: string): string {
	return HATADY_LOOK_COLLECTION_STATUS[kind]?.find(item => item.value === status)?.label ?? status;
}
