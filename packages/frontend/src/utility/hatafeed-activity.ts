/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインのアクティビティ。HataFeed の通知（今までの通知をまとめたもの）を、
// キャンバス HataFeedPC の形「だれ（何）＋したこと」「中身」「いつ」「未読」に直す。番号・題名・コメントの冒頭は通知に添えて届く（見られるイシューのものだけ）。

import type { HataFeedNotif, HataFeedNotifActor, HataFeedNotifGroup } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { groupHataFeedNotifications, notificationDisplayMessage, statusLabel } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const activityCopy = i18n.ts._hata._hatafeed._activity;
const activityCopyX = i18n.tsx._hata._hatafeed._activity;

export type HataFeedActivityItem = {
	key: string;
	/** 通知の種類（押したときの行き先を決める） */
	type: string;
	icon: HataFeedIconName;
	unread: boolean;
	time: string;
	/** 名前を出す人（カスタム絵文字つき）。人ではなく番号や絵文字の名前から始めるときは null */
	user: HataFeedNotifActor | null;
	/** user の代わりに太字で出す語（#145・:hmm: など） */
	lead: string | null;
	/** lead / user のすぐ後ろに続く文（先頭の空白も含む） */
	verb: string;
	/** 2行目（コメントの冒頭・イシューの題名・理由など） */
	what: string;
	issueId: string | null;
	emojiRequestId: string | null;
	emojiChangeRequestId: string | null;
};

export type HataFeedEmojiHint = { name: string; reason: string | null };

const ICONS: Record<string, HataFeedIconName> = {
	newComment: 'reply', commentQuestion: 'question', commentMention: 'at', commentReaction: 'smile', issueAgreed: 'heart',
	issueStatusChanged: 'progress', issueResolved: 'done', issueClosed: 'lock', issueReopened: 'open', newIssue: 'issue',
	moderatorGranted: 'shield', newEmojiRequest: 'emoji', emojiApproved: 'done', emojiRejected: 'minus', emojiHeld: 'pause',
};

/** 通知の文からカスタム絵文字の名前を取り出す（`「:name:」`）。 */
export function emojiNameInMessage(message: string): string | null {
	return /:([a-z0-9_]+):/iu.exec(message)?.[1] ?? null;
}

/** 状態の変更の文から、変わった先の状態（「対応中」など）を取り出す。 */
export function statusInMessage(message: string): string | null {
	return /状態が「([^」]+)」に変更/u.exec(message)?.[1] ?? null;
}

// サーバーの通知の文は日本語の状態名で届く（FeedbackService の STATUS_LABEL_JP）。表示する言語の状態名に置き換える。
const SERVER_STATUS_KEYS: Record<string, string> = {
	'受付中': 'open', '対応予定': 'planned', '次回修正確定': 'nextFixConfirmed', '次回修正予定': 'nextFixPlanned', '対応中': 'inProgress',
	'修正監視中': 'monitoring', '解決済み': 'resolved', '見送り': 'wontfix', '用途不明': 'unknown', '受付終了': 'closed',
};

/** statusInMessage の状態名を、表示する言語の状態名にして返す。 */
export function localStatusInMessage(message: string): string | null {
	const status = statusInMessage(message);
	if (status == null) return null;
	const key = SERVER_STATUS_KEYS[status];
	return (key ? statusLabel[key] : undefined) ?? status;
}

function issueRef(notification: HataFeedNotif): string {
	return notification.issue ? activityCopyX.issueRefInline({ number: notification.issue.number }) : activityCopy.issueInline;
}

/**
 * 1つのまとまり（同じ対象への同じ種類の通知）を、アクティビティの1行にする。
 * 絵文字の通知は、名前と理由を emojiHints（申請の id → 名前・理由）から補う。
 */
export function hataFeedActivityItem(group: HataFeedNotifGroup, emojiHints: ReadonlyMap<string, HataFeedEmojiHint> = new Map()): HataFeedActivityItem {
	const latest = group.items[0];
	const issue = latest.issue ?? null;
	const title = issue?.title ?? notificationDisplayMessage(latest);
	const ref = issue ? `#${issue.number}` : activityCopy.issueLead;
	const hint = latest.emojiRequestId ? emojiHints.get(latest.emojiRequestId) : undefined;
	const emojiName = hint?.name ?? emojiNameInMessage(latest.message);
	const emojiLead = emojiName ? `:${emojiName}:` : activityCopy.emojiRequest;
	const actor = latest.actor;
	let user: HataFeedNotifActor | null = null;
	let lead: string | null = null;
	let verb = '';
	let what = title;

	const byActor = (text: string) => { if (actor) { user = actor; } else { lead = activityCopy.someone; } verb = text; };

	switch (group.type) {
		case 'newComment':
			byActor(group.actors.length > 1 ? activityCopyX.commentedMany({ p: group.actors.length - 1, p2: issueRef(latest) }) : group.count > 1 ? activityCopyX.commentedCount({ p: issueRef(latest), count: group.count }) : activityCopyX.commented({ p: issueRef(latest) }));
			what = latest.commentText ?? title;
			break;
		case 'commentQuestion':
			byActor(activityCopyX.asked({ p: issueRef(latest) }));
			what = latest.commentText ?? title;
			break;
		case 'commentMention':
			byActor(activityCopyX.mentioned({ p: issueRef(latest) }));
			break;
		case 'commentReaction':
			byActor(activityCopy.reacted);
			what = issue ? `#${issue.number} ${issue.title}` : title;
			break;
		case 'issueAgreed':
			lead = ref;
			verb = activityCopyX.liked({ count: group.count });
			break;
		case 'issueStatusChanged':
			lead = ref;
			verb = activityCopyX.statusChanged({ p: localStatusInMessage(latest.message) ?? activityCopy.changed });
			break;
		case 'issueResolved':
			lead = ref;
			verb = activityCopy.resolved;
			break;
		case 'issueClosed':
			lead = ref;
			verb = activityCopy.closed;
			break;
		case 'issueReopened':
			lead = ref;
			verb = activityCopy.reopened;
			break;
		case 'moderatorGranted':
			lead = ref;
			verb = activityCopy.assigned;
			break;
		case 'newIssue':
			if (group.count > 1) { lead = activityCopy.newIssues; verb = activityCopyX.groupCount({ count: group.count }); what = title; } else { lead = ref; verb = activityCopy.posted; }
			break;
		case 'newEmojiRequest':
			if (group.count > 1) { lead = activityCopy.emojiRequests; verb = activityCopyX.groupCount({ count: group.count }); what = ''; } else { byActor(activityCopy.requestedEmoji); what = emojiName ? emojiLead : ''; }
			break;
		case 'emojiApproved':
			lead = emojiLead;
			verb = activityCopy.emojiAdded;
			what = activityCopy.emojiRequest;
			break;
		case 'emojiRejected':
			lead = emojiLead;
			verb = activityCopy.emojiDeclined;
			what = hint?.reason ?? activityCopy.emojiRequest;
			break;
		case 'emojiHeld':
			lead = emojiLead;
			verb = activityCopy.emojiHeld;
			what = hint?.reason ?? activityCopy.emojiRequest;
			break;
		default:
			lead = '';
			verb = notificationDisplayMessage(latest);
			what = '';
	}

	return {
		key: group.key,
		type: group.type,
		icon: ICONS[group.type] ?? 'reply',
		unread: !group.isRead,
		time: group.createdAt,
		user, lead, verb, what,
		issueId: group.count > 1 && group.type === 'newIssue' ? null : group.feedbackId,
		emojiRequestId: group.emojiRequestId,
		emojiChangeRequestId: latest.emojiChangeRequestId ?? null,
	};
}

export function hataFeedActivity(notifications: HataFeedNotif[], emojiHints?: ReadonlyMap<string, HataFeedEmojiHint>): HataFeedActivityItem[] {
	return groupHataFeedNotifications(notifications).map(group => hataFeedActivityItem(group, emojiHints));
}

/**
 * 「対応が必要」の返信・質問。まだ読んでいない通知だけを、イシューごとにまとめる。
 * 題名が届かない（見られない）イシューは出さない。
 */
export type HataFeedTodoIssue = { issueId: string; number: number; title: string; count: number };

export function hataFeedTodoIssues(notifications: HataFeedNotif[], type: 'newComment' | 'commentQuestion'): HataFeedTodoIssue[] {
	const byIssue = new Map<string, HataFeedTodoIssue>();
	for (const item of notifications) {
		if (item.type !== type || item.isRead || !item.feedbackId || !item.issue) continue;
		const existing = byIssue.get(item.feedbackId);
		if (existing) existing.count++;
		else byIssue.set(item.feedbackId, { issueId: item.feedbackId, number: item.issue.number, title: item.issue.title, count: 1 });
	}
	return [...byIssue.values()];
}
