/*
 * SPDX-FileCopyrightText: hataskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本に渡す、Hatady・HataFeed の見本の記録。
// 本物の部品（HatadyLookHome・HatadyLookFeedColumn・HataFeedLookHome）の preview にこれを渡して描く。
// ログイン前の画面なので、本人の記録は読まず、通信も保存もしない。日付は開いた日を基準にする。人名は あおい・なぎさ・こはる。
import type { HatadyActivity, HatadyMediaWork } from '@/utility/hatady-media.js';
import type { HatadyLookBook } from '@/utility/hatady-look.js';
import type { HatadyLookHomePreview } from '@/components/hatady/HatadyLookHome.vue';
import type { HataFeedLookHomePreview } from '@/components/hatafeed/HataFeedLookHome.vue';
import type { HataFeedEmojiRequest, HataFeedNotif } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import { emojiTrail, issueTrail } from '@/utility/hatafeed-home-data.js';

function pad(value: number): string { return String(value).padStart(2, '0'); }

function dateKey(date: Date): string { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }

function ago(now: Date, minutes: number): string { return new Date(now.getTime() - minutes * 60_000).toISOString(); }

function daysAgo(now: Date, days: number, hour = 12): string {
	const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hour);
	return date.toISOString();
}

// ---- Hatady ----

function work(now: Date, id: string, kind: HatadyMediaWork['kind'], title: string, status: HatadyMediaWork['status'], updatedDays: number): HatadyMediaWork {
	return { id, kind, title, status, visibility: 'public', userId: 'welcome', createdAt: daysAgo(now, updatedDays + 3), updatedAt: daysAgo(now, updatedDays) };
}

function study(now: Date, id: string, kind: string, title: string, subject: string, minutes: number, minutesAgo: number, extra: { body?: string; tags?: string[]; reactions?: number; comments?: number } = {}): HatadyActivity {
	return {
		id, type: kind === 'exercise' ? 'exercise' : 'study', occurredAt: ago(now, minutesAgo), visibility: 'public', isMine: true,
		study: {
			id, kind, title, subject, body: extra.body ?? '', tags: extra.tags ?? [], durationSeconds: minutes * 60,
			commentsCount: extra.comments ?? 0, reactions: extra.reactions ? [{ reaction: '👍', count: extra.reactions }] : [], myReaction: null,
		},
	};
}

function movie(now: Date, id: string, title: string, minutes: number, minutesAgo: number, note: string): HatadyActivity {
	const target = work(now, `${id}-work`, 'movie', title, 'completed', 1);
	return {
		id, type: 'movie_viewing', occurredAt: ago(now, minutesAgo), visibility: 'public', isMine: true,
		media: { work: target, session: { id: `${id}-session`, workId: target.id, kind: 'movie_viewing', occurredAt: ago(now, minutesAgo), createdAt: ago(now, minutesAgo), updatedAt: ago(now, minutesAgo), durationMinutes: minutes, note, visibility: 'public', tags: [] } },
	};
}

/** Hatady のホーム（記録状況・やれること・軌跡・やったこと）と、右の列のタイムライン */
export function welcomeHatady(now = new Date()): { home: HatadyLookHomePreview; timeline: HatadyActivity[] } {
	// 今月の記録日は、ここ30日のうち飛び飛びに。旗鯖fork(2026-11-28): 軌跡の記録の草のために1年ぶん（それより前は日曜と飛び飛びの日が休み）
	const daily = Array.from({ length: 365 }, (_, index) => {
		const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - index);
		const count = index < 30
			? index === 0 ? 0 : index % 4 === 3 ? 0 : 1 + (index % 3)
			: (index * 7 + date.getDay() * 3) % 5 === 0 || date.getDay() === 0 ? 0 : 1 + (index * 5 + date.getDay()) % 4;
		return { date: dateKey(date), count };
	});
	// stats の heatmap と同じ140日・古い順・最後が今日
	const heatmap = daily.slice(0, 140).reverse();
	const books: HatadyLookBook[] = [
		{ id: 'book-hibi', title: '日々を編む', status: 'reading', currentPage: 84, totalPages: 240, updatedAt: daysAgo(now, 1) },
		{ id: 'book-kaze', title: '風の便り', status: 'finished', updatedAt: daysAgo(now, 9) },
		{ id: 'book-yohaku', title: '余白のつくり方', status: 'finished', updatedAt: daysAgo(now, 20) },
		{ id: 'book-tabi', title: '小さな旅の手帖', status: 'tsundoku', updatedAt: daysAgo(now, 30) },
	];
	const works = [
		work(now, 'movie-ame', 'movie', '雨あがりの街', 'planned', 2),
		work(now, 'game-hoshi', 'game', '星めぐりの庭', 'planned', 4),
	];
	const activities: HatadyActivity[] = [
		study(now, 'log-reading', 'study', '日々を編む', '読書', 30, 60 * 15, { body: '第4章まで。朝の習慣の話がよかった。', reactions: 3, comments: 1 }),
		study(now, 'log-walk', 'exercise', '川沿いを散歩', '散歩', 25, 60 * 26, { reactions: 2 }),
		study(now, 'log-words', 'study', 'ことばのノート', '英語', 20, 60 * 40, { tags: ['progress'] }),
		movie(now, 'log-movie', '雨あがりの街', 112, 60 * 50, '雨の止んだ一日を追う、静かな群像劇。'),
		study(now, 'log-sketch', 'study', '日々のスケッチ', '絵', 40, 60 * 74, { reactions: 1 }),
		study(now, 'log-stretch', 'exercise', 'ストレッチ', '運動', 10, 60 * 98),
	];
	return {
		home: {
			stats: { streakDays: 6, recordedToday: false, totalSeconds: 3600 * 38 + 60 * 20, totalLogs: 64, totalBooks: books.length, daily, heatmap, activityKinds: [{ kind: 'study', count: 30 }, { kind: 'exercise', count: 16 }, { kind: 'movie', count: 11 }, { kind: 'game', count: 7 }] },
			books, works,
			goals: [
				{ id: 'goal-words', title: '英単語を毎日', termType: 'short', targetDate: daysAgo(now, -12), metricType: 'logs', done: false, progress: { current: 18, target: 30, percent: 60 } },
				{ id: 'goal-books', title: '冬のあいだに3冊', termType: 'long', targetDate: null, metricType: 'books', done: false, progress: { current: 2, target: 3, percent: 67 } },
			],
			activities: activities.slice(0, 5),
		},
		timeline: activities,
	};
}

// ---- HataFeed ----

const actor = (id: string, name: string, username: string) => ({ id, name, username, host: null, avatarUrl: null, emojis: {} });

function notif(now: Date, id: string, type: string, minutesAgo: number, rest: Partial<HataFeedNotif> = {}): HataFeedNotif {
	return { id, createdAt: ago(now, minutesAgo), type, message: '', isRead: true, actor: null, feedbackId: null, emojiRequestId: null, ...rest };
}

function issue(now: Date, number: number, title: string, status: HataFeedHomeIssue['status'], category: HataFeedHomeIssue['category'], days: number, comments: number, agreements: number): HataFeedHomeIssue {
	return { id: `issue-${number}`, number, title, status, category, createdAt: daysAgo(now, days), commentsCount: comments, agreementsCount: agreements };
}

function emoji(now: Date, id: string, name: string, status: HataFeedEmojiRequest['status'], comment: string | null = null): HataFeedEmojiRequest {
	return {
		id, name, status, createdAt: daysAgo(now, 5), requestedBy: null, category: null, aliases: [], license: null, localOnly: false, isSensitive: false,
		sourceType: 'upload', originalUrl: null, remoteHost: null, imageUrl: null, resolvedComment: comment, resolvedById: null, resolvedAt: null, resolvedEmojiId: null,
	};
}

/** HataFeed のホーム（対応が必要・やれること・軌跡・イシュー・アクティビティ）。見る人はモデレーターではない一般の利用者 */
export function welcomeHataFeed(now = new Date()): { home: HataFeedLookHomePreview; ownEmojiRequests: HataFeedEmojiRequest[] } {
	const ownEmojiRequests = [
		emoji(now, 'emoji-wave', 'hatakyu_wave', 'approved'),
		emoji(now, 'emoji-heart', 'hatakyu_heart', 'held', '輪郭をもう少し太くすると、小さく表示したときも見やすくなります'),
		emoji(now, 'emoji-tea', 'ocha_break', 'approved'),
		emoji(now, 'emoji-moon', 'tsukimi', 'pending'),
	];
	const issues = [
		issue(now, 36, '記録を一覧で振り返りたい', 'planned', 'featureRequest', 3, 4, 7),
		issue(now, 35, '予定をもっと見つけやすくしたい', 'inProgress', 'improvement', 6, 6, 12),
		issue(now, 34, '小さい画面でメニューが重なる', 'resolved', 'bug', 9, 3, 9),
		issue(now, 33, 'ご意見・不具合報告はこちらへ', 'open', 'other', 30, 12, 5),
	];
	const nagisa = actor('nagisa', 'なぎさ', 'nagisa');
	const koharu = actor('koharu', 'こはる', 'koharu');
	const notifications: HataFeedNotif[] = [
		notif(now, 'n-question', 'commentQuestion', 40, { isRead: false, actor: nagisa, feedbackId: 'issue-36', issue: { number: 36, title: '記録を一覧で振り返りたい' }, commentText: '一覧は月ごとの区切りがあると使いやすそうですか？' }),
		notif(now, 'n-held', 'emojiHeld', 90, { isRead: false, emojiRequestId: 'emoji-heart', message: ':hatakyu_heart:' }),
		notif(now, 'n-status', 'issueStatusChanged', 60 * 5, { feedbackId: 'issue-35', issue: { number: 35, title: '予定をもっと見つけやすくしたい' }, message: 'イシュー「予定をもっと見つけやすくしたい」の状態が「対応中」に変更されました。' }),
		notif(now, 'n-approved', 'emojiApproved', 60 * 26, { emojiRequestId: 'emoji-tea', message: ':ocha_break:' }),
		notif(now, 'n-comment', 'newComment', 60 * 30, { actor: koharu, feedbackId: 'issue-34', issue: { number: 34, title: '小さい画面でメニューが重なる' }, commentText: '直っていました、ありがとうございます！' }),
		notif(now, 'n-resolved', 'issueResolved', 60 * 32, { feedbackId: 'issue-34', issue: { number: 34, title: '小さい画面でメニューが重なる' } }),
		notif(now, 'n-agreed', 'issueAgreed', 60 * 50, { feedbackId: 'issue-36', issue: { number: 36, title: '記録を一覧で振り返りたい' } }),
	];
	return {
		home: {
			notifications,
			issues,
			openTotal: 3,
			trail: [emojiTrail(ownEmojiRequests), issueTrail({ total: 4, resolved: 1, planned: 1, inProgress: 1, open: 1 })],
			unassigned: null,
		},
		ownEmojiRequests,
	};
}
