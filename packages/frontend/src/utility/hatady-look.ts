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

/** 活動の種類（ボードの KIND・TL_KINDS と同じ並び・名前・アイコン） */
export const HATADY_LOOK_KINDS: readonly { id: HatadyLogKind; label: string; icon: HatadyIconName }[] = [
	{ id: 'study', label: '学習', icon: 'study' },
	{ id: 'movie', label: '映画', icon: 'movie' },
	{ id: 'game', label: 'ゲーム', icon: 'game' },
	{ id: 'exercise', label: '運動', icon: 'exercise' },
	{ id: 'work', label: '作業', icon: 'work' },
	{ id: 'cooking', label: '料理', icon: 'cooking' },
];

export function hatadyLookKind(kind: HatadyLogKind): { id: HatadyLogKind; label: string; icon: HatadyIconName } {
	return HATADY_LOOK_KINDS.find(item => item.id === kind) ?? HATADY_LOOK_KINDS[0];
}

/** 記録の公開範囲（ボードの TL_VIS） */
export const HATADY_LOOK_VISIBILITY: Record<string, { label: string; icon: HatadyIconName }> = {
	public: { label: '公開', icon: 'world' },
	followers: { label: 'フォロワー', icon: 'users' },
	private: { label: '自分のみ', icon: 'lock' },
};

/** 「5分前」「2時間前」「昨日」「3日前」、それより前は日付（ボードの ago の書き方） */
export function hatadyAgo(value: string | number | Date, now = new Date()): string {
	const at = new Date(value);
	const time = at.getTime();
	if (!Number.isFinite(time)) return '';
	const minutes = Math.floor((now.getTime() - time) / 60000);
	if (minutes < 1) return 'たった今';
	if (minutes < 60) return `${minutes}分前`;
	const hours = Math.floor(minutes / 60);
	const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	const days = Math.round((day(now) - day(at)) / 86400000);
	if (days <= 0) return `${hours}時間前`;
	if (days === 1) return '昨日';
	if (days < 7) return `${days}日前`;
	return at.getFullYear() === now.getFullYear() ? `${at.getMonth() + 1}月${at.getDate()}日` : `${at.getFullYear()}年${at.getMonth() + 1}月${at.getDate()}日`;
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
const SHORT_ACTIONS: Record<string, string> = { '記録する': '記録', '続きを記録': '続き', '進みを記録': '進み', '観たら記録': '記録', '遊んだら記録': '記録', '追加する': '追加' };

/** 旗鯖fork(2026-11-27 段階8g): スマホの記録状況のボタンの短い名前（キャンバス HatadyMobile の HD_TODO）。読み上げは元の名前を使う */
export function hatadyLookShortAction(action: string): string {
	return SHORT_ACTIONS[action] ?? action;
}

export function hatadyLookTodos(input: { fresh: boolean; recordedToday: boolean; streakDays: number; books: HatadyLookBook[]; works: HatadyMediaWork[] }, now = new Date()): HatadyLookTodo[] {
	if (input.fresh) {
		return [
			{ key: 'first', type: 'first', icon: 'pencil', title: '最初の記録をつけてみよう', sub: '短い記録も、今日のひとつに', action: '記録する' },
			{ key: 'add', type: 'add', icon: 'bookPlus', title: '読んでいる本や作品を追加', sub: '追加すると、続きがここに出ます', action: '追加する' },
		];
	}
	const items: HatadyLookTodo[] = [];
	if (!input.recordedToday) {
		items.push({ key: 'today', type: 'today', icon: 'pencil', title: '今日の記録はまだです', sub: input.streakDays > 0 ? `${input.streakDays}日、記録が続いているよ` : '短い記録も、今日のひとつに', action: '記録する' });
	}
	const recent = (value: { updatedAt?: string | null; createdAt?: string | null }) => Date.parse(value.updatedAt ?? value.createdAt ?? '') || 0;
	for (const book of input.books.filter(item => item.status === 'reading').sort((a, b) => recent(b) - recent(a))) {
		const pages = book.totalPages ? `${book.currentPage ?? 0} / ${book.totalPages}ページ` : book.currentPage ? `${book.currentPage}ページまで` : '読書中';
		items.push({ key: `book:${book.id}`, type: 'book', icon: 'study', title: `『${book.title}』を読書中`, sub: pages, action: '続きを記録', bookId: book.id });
	}
	const ownWorks = input.works.filter(work => work.kind === 'work');
	for (const work of ownWorks) {
		const activity = (work as HatadyMediaWork & { activity?: { tags?: string[]; latest?: { studiedAt?: string | null } | null } | null }).activity;
		const tags = activity?.tags ?? [];
		if (work.status === 'completed' || tags.includes('doneAll')) continue;
		const blocked = tags.includes('blocked');
		if (!blocked && work.status !== 'on_hold') continue;
		const days = daysSince(activity?.latest?.studiedAt, now);
		const since = days == null ? '' : days === 0 ? ' ・ 今日から' : ` ・ ${days}日前から`;
		items.push({ key: `work:${work.id}`, type: 'work', icon: 'work', title: `「${work.title}」`, sub: `作業 ・ ${blocked ? '躓いている' : '一時休止'}${since}`, action: '進みを記録', work });
	}
	for (const kind of ['movie', 'game'] as const) {
		const next = input.works.filter(work => work.kind === kind && work.status === 'planned').sort((a, b) => recent(b) - recent(a))[0];
		if (!next) continue;
		items.push({ key: `media:${next.id}`, type: 'media', icon: kind, title: `${kind === 'movie' ? '次に観たい' : '次に遊びたい'}「${next.title}」`, sub: `${kind === 'movie' ? '映画' : 'ゲーム'} ・ コレクションから`, action: kind === 'movie' ? '観たら記録' : '遊んだら記録', work: next });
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
			{ label: '今月の記録日', n: days, unit: '日' },
			{ label: '連続', n: stats?.streakDays ?? 0, unit: '日' },
			{ label: '合計', n: Math.floor((stats?.totalSeconds ?? 0) / 3600), unit: '時間' },
		],
		segments: kinds.slice(0, 4).map((row, index): HatadyLookSegment => ({ width: total ? row.count / total * 100 : 0, tone: TONES[index] })),
		barLabel: total ? `記録の内訳：${kinds.map(row => `${hatadyLookKind(row.kind as HatadyLogKind).label} ${percent(row.count)}%`).join('・')}` : '記録はまだありません',
	};
}

/** 軌跡の「本」：読書中・読了・積読と、その割合の帯（読みたいは数えない） */
export function hatadyLookBookTrail(books: HatadyLookBook[]) {
	const count = (status: string) => books.filter(book => book.status === status).length;
	const reading = count('reading'), finished = count('finished'), tsundoku = count('tsundoku');
	const total = reading + finished + tsundoku;
	return {
		stats: [
			{ label: '読書中', n: reading, unit: '冊' },
			{ label: '読了', n: finished, unit: '冊' },
			{ label: '積読', n: tsundoku, unit: '冊' },
		],
		segments: total ? [reading, finished, tsundoku].map((n, index): HatadyLookSegment => ({ width: n / total * 100, tone: TONES[index] })) : [],
		barLabel: total ? `本 ${total}冊のうち、読書中 ${reading}冊・読了 ${finished}冊・積読 ${tsundoku}冊` : '本はまだありません',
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
			if (at.getUTCDate() === 1) month = `${at.getUTCMonth() + 1}月`;
			const name = `${at.getUTCMonth() + 1}月${at.getUTCDate()}日`;
			return { date, count, level: Math.min(4, count) as 0 | 1 | 2 | 3 | 4, label: count ? `${name} 記録${count}件` : `${name} 記録なし` };
		});
		return { cells, month };
	});
	return { weeks: result, recordedDays, label: `直近${columns}週で記録した日 ${recordedDays}日` };
}

/** コレクションの状態（ボードの CL_STATUS。名前は今の Hatady と同じ） */
export const HATADY_LOOK_COLLECTION_STATUS: Record<string, readonly { value: string; label: string }[]> = {
	book: [{ value: 'want', label: '読みたい' }, { value: 'reading', label: '読書中' }, { value: 'finished', label: '読了' }, { value: 'tsundoku', label: '積読' }],
	movie: [{ value: 'planned', label: 'これから' }, { value: 'in_progress', label: '鑑賞中' }, { value: 'completed', label: '鑑賞済み' }, { value: 'on_hold', label: '一時休止' }, { value: 'dropped', label: '中断' }],
	game: [{ value: 'planned', label: 'これから' }, { value: 'in_progress', label: 'プレイ中' }, { value: 'completed', label: 'クリア済み' }, { value: 'mastered', label: '完全達成' }, { value: 'on_hold', label: '一時休止' }, { value: 'dropped', label: '中断' }],
	work: [{ value: 'in_progress', label: '進行中' }, { value: 'completed', label: '完了' }, { value: 'on_hold', label: '保留' }],
};

export function hatadyLookStatusName(kind: string, status: string): string {
	return HATADY_LOOK_COLLECTION_STATUS[kind]?.find(item => item.value === status)?.label ?? status;
}
