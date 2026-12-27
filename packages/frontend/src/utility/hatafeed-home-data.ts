/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームに要るデータの読み込みと、画面の並びへの直し方。
// 正本はキャンバス HataFeedPC（対応が必要・軌跡・イシュー・アクティビティ）。状態を変える操作はここではしない。

import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest, HataFeedNotif } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedTodoIssue } from '@/utility/hatafeed-activity.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const feedHomeCopy = i18n.ts._hata._hatafeed._homeData;
const feedHomeCopyX = i18n.tsx._hata._hatafeed._homeData;

/** まだ終わっていない状態（未解決・担当未定を数えるときに使う）。 */
export const HATAFEED_ACTIVE_STATUSES = ['open', 'planned', 'inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'] as const;

/** 一度に読む通知の数。アクティビティに出す分と、「対応が必要」の未読を探す分を兼ねる。 */
export const HATAFEED_HOME_NOTIFICATIONS = 50;
/** ホームのイシューの数。残りは「すべて」から。 */
export const HATAFEED_HOME_ISSUES = 8;

export type HataFeedTrailStat = { label: string; count: number; tone: 'text' | 'accent' | 'sub' };
export type HataFeedTrailGroup = {
	label: string;
	icon: HataFeedIconName;
	stats: HataFeedTrailStat[];
	/** 帯の内訳（全体に対する割合。accent と sub の2本） */
	bar: { percent: number; tone: 'accent' | 'sub' }[];
	barLabel: string;
};

export type HataFeedCounts = { total: number } & Partial<Record<'open' | 'planned' | 'inProgress' | 'nextFixConfirmed' | 'nextFixPlanned' | 'monitoring' | 'resolved' | 'wontfix' | 'unknown' | 'closed', number>>;

const percent = (count: number, total: number) => total > 0 ? Math.round(count / total * 1000) / 10 : 0;

/** 軌跡の1行。bar は合計に対する割合、barLabel は読み上げ（「申請 14件のうち、承認 9件・…」）。 */
export function trailGroup(label: string, icon: HataFeedIconName, totalLabel: string, total: number, parts: { label: string; count: number; tone: 'accent' | 'sub' }[], restLabel: string): HataFeedTrailGroup {
	const used = parts.reduce((sum, part) => sum + part.count, 0);
	const rest = Math.max(0, total - used);
	const stats: HataFeedTrailStat[] = [{ label: totalLabel, count: total, tone: 'text' }, ...parts.map(part => ({ label: part.label, count: part.count, tone: part.tone }))];
	if (stats.length < 3) stats.push({ label: restLabel, count: rest, tone: 'sub' });
	const named = [...parts.map(part => feedHomeCopyX.partCount({ label: part.label, count: part.count })), ...(rest > 0 ? [feedHomeCopyX.restCount({ restLabel, rest })] : [])].join(feedHomeCopy.listSeparator);
	return {
		label, icon, stats,
		bar: parts.map(part => ({ percent: percent(part.count, total), tone: part.tone })),
		barLabel: feedHomeCopyX.barLabel({ totalLabel, total, named }),
	};
}

/** 絵文字の軌跡：申請・承認・リジェクト（審査中などは残り）。 */
export function emojiTrail(requests: readonly { status: string }[]): HataFeedTrailGroup {
	return trailGroup(feedHomeCopy.emoji, 'emoji', feedHomeCopy.requested, requests.length, [
		{ label: feedHomeCopy.approved, count: requests.filter(request => request.status === 'approved').length, tone: 'accent' },
		{ label: feedHomeCopy.rejected, count: requests.filter(request => request.status === 'rejected').length, tone: 'sub' },
	], feedHomeCopy.inReviewEtc);
}

/** イシューの軌跡：作成・解決済み・未解決（見送り・用途不明・受付終了は残り）。 */
export function issueTrail(counts: HataFeedCounts): HataFeedTrailGroup {
	const unresolved = HATAFEED_ACTIVE_STATUSES.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
	return trailGroup(feedHomeCopy.issues, 'issue', feedHomeCopy.created, counts.total, [
		{ label: feedHomeCopy.resolved, count: counts.resolved ?? 0, tone: 'accent' },
		{ label: feedHomeCopy.unresolved, count: unresolved, tone: 'sub' },
	], feedHomeCopy.other);
}

/** 自分の絵文字申請を全部読む（申請数の軌跡用）。1回100件ずつ・最大10回。 */
export async function loadAllOwnEmojiRequests(): Promise<HataFeedEmojiRequest[]> {
	const all: HataFeedEmojiRequest[] = [];
	for (let page = 0; page < 10; page++) {
		const batch = await misskeyApi('hata/feedback/emoji-requests', { mine: true, limit: 100, untilId: all.at(-1)?.id }) as unknown as HataFeedEmojiRequest[];
		all.push(...batch);
		if (batch.length < 100) break;
	}
	return all;
}

/** 「対応が必要」の1件。並びはキャンバスの順（質問 → 保留の絵文字 → 新しい返信 → 審査 → 担当未定）。スマホは1行なので short を出す。 */
export type HataFeedTodoAction =
	| { kind: 'issue'; issueId: string }
	| { kind: 'ownEmoji'; requestId: string }
	| { kind: 'review' }
	| { kind: 'unassigned' };
export type HataFeedTodo = {
	key: string;
	title: string;
	sub: string;
	/** スマホの「アクションが必要です」の1行 */
	short: string;
	action: string;
	actionIcon: HataFeedIconName;
	icon: HataFeedIconName;
	/** 保留になった絵文字の画像（あれば） */
	imageUrl: string | null;
	go: HataFeedTodoAction;
};

export function buildHataFeedTodo(input: {
	questions: HataFeedTodoIssue[];
	replies: HataFeedTodoIssue[];
	heldEmoji: readonly HataFeedEmojiRequest[];
	isStaff: boolean;
	pendingEmoji: readonly HataFeedEmojiRequest[];
	pendingChanges: readonly HataFeedEmojiChangeRequest[];
	unassigned: { count: number; numbers: number[] } | null;
}): HataFeedTodo[] {
	const items: HataFeedTodo[] = [];
	for (const question of input.questions) items.push({ key: `q:${question.issueId}`, title: feedHomeCopy.modQuestion, sub: `#${question.number} ${question.title}`, short: feedHomeCopyX.modQuestionOn({ number: question.number }), action: feedHomeCopy.answer, actionIcon: 'reply', icon: 'question', imageUrl: null, go: { kind: 'issue', issueId: question.issueId } });
	for (const request of input.heldEmoji) items.push({ key: `h:${request.id}`, title: feedHomeCopyX.emojiHeld({ p: request.currentEmoji?.name ?? request.name }), sub: request.resolvedComment || feedHomeCopy.noReason, short: feedHomeCopyX.emojiHeld({ p: request.currentEmoji?.name ?? request.name }), action: feedHomeCopy.check, actionIcon: 'eye', icon: 'pause', imageUrl: request.currentEmoji?.imageUrl || request.imageUrl || null, go: { kind: 'ownEmoji', requestId: request.id } });
	for (const reply of input.replies) items.push({ key: `r:${reply.issueId}`, title: feedHomeCopyX.newReplies({ number: reply.number, count: reply.count }), sub: reply.title, short: feedHomeCopyX.newReplies({ number: reply.number, count: reply.count }), action: feedHomeCopy.check, actionIcon: 'eye', icon: 'reply', imageUrl: null, go: { kind: 'issue', issueId: reply.issueId } });
	if (input.isStaff) {
		const pending = input.pendingEmoji.length + input.pendingChanges.length;
		if (pending > 0) items.push({ key: 'review', title: feedHomeCopyX.emojiReviews({ pending }), sub: input.pendingChanges.length > 0 ? feedHomeCopyX.changeReviews({ pendingChangesCount: input.pendingChanges.length }) : feedHomeCopy.newEmoji, short: feedHomeCopyX.emojiReviews({ pending }), action: feedHomeCopy.review, actionIcon: 'shield', icon: 'shield', imageUrl: null, go: { kind: 'review' } });
		if (input.unassigned && input.unassigned.count > 0) items.push({ key: 'unassigned', title: feedHomeCopyX.unassignedIssues({ count: input.unassigned.count }), sub: input.unassigned.numbers.slice(0, 2).map(number => `#${number}`).join(feedHomeCopy.listSeparator), short: feedHomeCopyX.unassignedIssues({ count: input.unassigned.count }), action: feedHomeCopy.check, actionIcon: 'eye', icon: 'inbox', imageUrl: null, go: { kind: 'unassigned' } });
	}
	return items;
}

/** スマホの「アクションが必要です」の並び（キャンバス HataFeedMobile：保留の絵文字 → 質問 → 返信 → 審査 → 担当未定）。 */
export function mobileHataFeedTodo(items: readonly HataFeedTodo[]): HataFeedTodo[] {
	const held = items.filter(item => item.go.kind === 'ownEmoji');
	return [...held, ...items.filter(item => item.go.kind !== 'ownEmoji')];
}

/** スマホの「やったこと」（自分のイシュー）に出す数。 */
export const HATAFEED_MINE_ISSUES = 5;

export type HataFeedHomeData = {
	notifications: HataFeedNotif[];
	unreadCount: number;
	openTotal: number;
	issues: HataFeedHomeIssue[];
	trail: HataFeedTrailGroup[];
	unassigned: { count: number; numbers: number[] } | null;
	/** 自分の絵文字申請（全部） */
	ownEmoji: HataFeedEmojiRequest[];
	/** 自分のイシュー（更新の新しい順に数件と、全部の件数） */
	mine: { issues: HataFeedHomeIssue[]; total: number };
};

/** ホームの読み込み。1つが失敗してもほかは出す（失敗した分は空）。イシューの一覧と受付中の件数を出さない画面（スマホ）は issueList を false にする。 */
export async function loadHataFeedHome(options: { projectId: string | null; userId: string; isStaff: boolean; issueList?: boolean }): Promise<HataFeedHomeData> {
	const { projectId, userId, isStaff, issueList = true } = options;
	const settle = async <T>(promise: Promise<T>, fallback: T): Promise<T> => { try { return await promise; } catch { return fallback; } };
	const [notifications, openCounts, issues, ownCounts, ownEmoji, mine, unassigned] = await Promise.all([
		settle(misskeyApi('hata/feedback/notifications', { limit: HATAFEED_HOME_NOTIFICATIONS }) as Promise<{ notifications: unknown; unreadCount: number }>, { notifications: [], unreadCount: 0 }),
		issueList ? settle(misskeyApi('hata/feedback/issues/status-counts', { projectId }) as unknown as Promise<HataFeedCounts>, { total: 0 }) : { total: 0 },
		issueList ? settle(misskeyApi('hata/feedback/issues', { projectId, sort: 'new', limit: 30 } as never) as unknown as Promise<HataFeedHomeIssue[]>, []) : [],
		settle(misskeyApi('hata/feedback/issues/status-counts', { projectId, createdById: userId, includeClosed: true }) as unknown as Promise<HataFeedCounts>, { total: 0 }),
		settle(loadAllOwnEmojiRequests(), []),
		settle(misskeyApi('hata/feedback/issues', { projectId, createdById: userId, includeClosed: true, sort: 'updated', limit: HATAFEED_MINE_ISSUES } as never) as unknown as Promise<HataFeedHomeIssue[]>, []),
		isStaff ? settle(misskeyApi('hata/feedback/issues', { projectId, assignment: 'unassigned', statuses: [...HATAFEED_ACTIVE_STATUSES], sort: 'new', limit: 100 } as never) as unknown as Promise<HataFeedHomeIssue[]>, []) : Promise.resolve(null),
	]);
	return {
		notifications: notifications.notifications as HataFeedNotif[],
		unreadCount: notifications.unreadCount,
		openTotal: openCounts.total,
		issues: issues.filter(issue => !issue.pinned && !issue.closed).slice(0, HATAFEED_HOME_ISSUES),
		trail: [emojiTrail(ownEmoji), issueTrail(ownCounts)],
		ownEmoji,
		mine: { issues: mine, total: ownCounts.total },
		unassigned: unassigned ? (rows => ({ count: rows.length, numbers: rows.map(issue => issue.number) }))(unassigned.filter(issue => !issue.pinned)) : null,
	};
}
