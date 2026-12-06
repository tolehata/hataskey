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
import { i18n } from '@/i18n.js';
const sampleCopy = i18n.ts._hata._welcome._samples;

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
		{ id: 'book-hibi', title: sampleCopy.bookHibi, status: 'reading', currentPage: 84, totalPages: 240, updatedAt: daysAgo(now, 1) },
		{ id: 'book-kaze', title: sampleCopy.bookKaze, status: 'finished', updatedAt: daysAgo(now, 9) },
		{ id: 'book-yohaku', title: sampleCopy.bookYohaku, status: 'finished', updatedAt: daysAgo(now, 20) },
		{ id: 'book-tabi', title: sampleCopy.bookTabi, status: 'tsundoku', updatedAt: daysAgo(now, 30) },
	];
	const works = [
		work(now, 'movie-ame', 'movie', sampleCopy.movieAme, 'planned', 2),
		work(now, 'game-hoshi', 'game', sampleCopy.gameHoshi, 'planned', 4),
	];
	const activities: HatadyActivity[] = [
		study(now, 'log-reading', 'study', sampleCopy.bookHibi, sampleCopy.reading, 30, 60 * 15, { body: sampleCopy.readingBody, reactions: 3, comments: 1 }),
		study(now, 'log-walk', 'exercise', sampleCopy.walkTitle, sampleCopy.walk, 25, 60 * 26, { reactions: 2 }),
		study(now, 'log-words', 'study', sampleCopy.wordsTitle, sampleCopy.english, 20, 60 * 40, { tags: ['progress'] }),
		movie(now, 'log-movie', sampleCopy.movieAme, 112, 60 * 50, sampleCopy.movieBody),
		study(now, 'log-sketch', 'study', sampleCopy.sketchTitle, sampleCopy.drawing, 40, 60 * 74, { reactions: 1 }),
		study(now, 'log-stretch', 'exercise', sampleCopy.stretch, sampleCopy.exercise, 10, 60 * 98),
	];
	return {
		home: {
			stats: { streakDays: 6, recordedToday: false, totalSeconds: 3600 * 38 + 60 * 20, totalLogs: 64, totalBooks: books.length, daily, heatmap, activityKinds: [{ kind: 'study', count: 30 }, { kind: 'exercise', count: 16 }, { kind: 'movie', count: 11 }, { kind: 'game', count: 7 }] },
			books, works,
			goals: [
				{ id: 'goal-words', title: sampleCopy.goalWords, termType: 'short', targetDate: daysAgo(now, -12), metricType: 'logs', done: false, progress: { current: 18, target: 30, percent: 60 } },
				{ id: 'goal-books', title: sampleCopy.goalBooks, termType: 'long', targetDate: null, metricType: 'books', done: false, progress: { current: 2, target: 3, percent: 67 } },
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
		emoji(now, 'emoji-heart', 'hatakyu_heart', 'held', sampleCopy.emojiHeldReason),
		emoji(now, 'emoji-tea', 'ocha_break', 'approved'),
		emoji(now, 'emoji-moon', 'tsukimi', 'pending'),
	];
	const issues = [
		issue(now, 36, sampleCopy.issue36, 'planned', 'featureRequest', 3, 4, 7),
		issue(now, 35, sampleCopy.issue35, 'inProgress', 'improvement', 6, 6, 12),
		issue(now, 34, sampleCopy.issue34, 'resolved', 'bug', 9, 3, 9),
		issue(now, 33, sampleCopy.issue33, 'open', 'other', 30, 12, 5),
	];
	const nagisa = actor('nagisa', 'なぎさ', 'nagisa');
	const koharu = actor('koharu', 'こはる', 'koharu');
	const notifications: HataFeedNotif[] = [
		notif(now, 'n-question', 'commentQuestion', 40, { isRead: false, actor: nagisa, feedbackId: 'issue-36', issue: { number: 36, title: sampleCopy.issue36 }, commentText: sampleCopy.question36 }),
		notif(now, 'n-held', 'emojiHeld', 90, { isRead: false, emojiRequestId: 'emoji-heart', message: ':hatakyu_heart:' }),
		notif(now, 'n-status', 'issueStatusChanged', 60 * 5, { feedbackId: 'issue-35', issue: { number: 35, title: sampleCopy.issue35 }, message: 'イシュー「予定をもっと見つけやすくしたい」の状態が「対応中」に変更されました。' }),
		notif(now, 'n-approved', 'emojiApproved', 60 * 26, { emojiRequestId: 'emoji-tea', message: ':ocha_break:' }),
		notif(now, 'n-comment', 'newComment', 60 * 30, { actor: koharu, feedbackId: 'issue-34', issue: { number: 34, title: sampleCopy.issue34 }, commentText: sampleCopy.thanks34 }),
		notif(now, 'n-resolved', 'issueResolved', 60 * 32, { feedbackId: 'issue-34', issue: { number: 34, title: sampleCopy.issue34 } }),
		notif(now, 'n-agreed', 'issueAgreed', 60 * 50, { feedbackId: 'issue-36', issue: { number: 36, title: sampleCopy.issue36 } }),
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
