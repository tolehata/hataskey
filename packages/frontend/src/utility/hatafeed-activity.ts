/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインのアクティビティ。HataFeed の通知（今までの通知をまとめたもの）を、
// キャンバス HataFeedPC の形「だれ（何）＋したこと」「中身」「いつ」「未読」に直す。番号・題名・コメントの冒頭は通知に添えて届く（見られるイシューのものだけ）。

import type { HataFeedNotif, HataFeedNotifActor, HataFeedNotifGroup } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { groupHataFeedNotifications, notificationDisplayMessage } from '@/utility/hatafeed.js';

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

function issueRef(notification: HataFeedNotif): string {
	return notification.issue ? ` #${notification.issue.number} ` : 'イシュー';
}

/**
 * 1つのまとまり（同じ対象への同じ種類の通知）を、アクティビティの1行にする。
 * 絵文字の通知は、名前と理由を emojiHints（申請の id → 名前・理由）から補う。
 */
export function hataFeedActivityItem(group: HataFeedNotifGroup, emojiHints: ReadonlyMap<string, HataFeedEmojiHint> = new Map()): HataFeedActivityItem {
	const latest = group.items[0];
	const issue = latest.issue ?? null;
	const title = issue?.title ?? notificationDisplayMessage(latest);
	const ref = issue ? `#${issue.number}` : 'イシュー';
	const hint = latest.emojiRequestId ? emojiHints.get(latest.emojiRequestId) : undefined;
	const emojiName = hint?.name ?? emojiNameInMessage(latest.message);
	const emojiLead = emojiName ? `:${emojiName}:` : '絵文字の申請';
	const actor = latest.actor;
	let user: HataFeedNotifActor | null = null;
	let lead: string | null = null;
	let verb = '';
	let what = title;

	const byActor = (text: string) => { if (actor) { user = actor; } else { lead = '誰か'; } verb = text; };

	switch (group.type) {
		case 'newComment':
			byActor(group.actors.length > 1 ? ` ほか${group.actors.length - 1}人が${issueRef(latest)}にコメント` : group.count > 1 ? ` が${issueRef(latest)}に${group.count}件コメント` : ` が${issueRef(latest)}にコメント`);
			what = latest.commentText ?? title;
			break;
		case 'commentQuestion':
			byActor(` が${issueRef(latest)}で質問`);
			what = latest.commentText ?? title;
			break;
		case 'commentMention':
			byActor(` が${issueRef(latest)}であなたをメンション`);
			break;
		case 'commentReaction':
			byActor(' があなたのコメントにリアクション');
			what = issue ? `#${issue.number} ${issue.title}` : title;
			break;
		case 'issueAgreed':
			lead = ref;
			verb = ` にいいねが${group.count}件`;
			break;
		case 'issueStatusChanged':
			lead = ref;
			verb = ` の状態が「${statusInMessage(latest.message) ?? '変更'}」に変更`;
			break;
		case 'issueResolved':
			lead = ref;
			verb = ' が解決済みになりました';
			break;
		case 'issueClosed':
			lead = ref;
			verb = ' が受付終了になりました';
			break;
		case 'issueReopened':
			lead = ref;
			verb = ' が再開されました';
			break;
		case 'moderatorGranted':
			lead = ref;
			verb = ' の担当に設定されました';
			break;
		case 'newIssue':
			if (group.count > 1) { lead = '新しいイシュー'; verb = ` が${group.count}件`; what = title; } else { lead = ref; verb = ' が投稿されました'; }
			break;
		case 'newEmojiRequest':
			if (group.count > 1) { lead = '絵文字の申請'; verb = ` が${group.count}件`; what = ''; } else { byActor(' が絵文字を申請'); what = emojiName ? emojiLead : ''; }
			break;
		case 'emojiApproved':
			lead = emojiLead;
			verb = ' が登録されました';
			what = '絵文字の申請';
			break;
		case 'emojiRejected':
			lead = emojiLead;
			verb = ' が見送りになりました';
			what = hint?.reason ?? '絵文字の申請';
			break;
		case 'emojiHeld':
			lead = emojiLead;
			verb = ' が保留になりました';
			what = hint?.reason ?? '絵文字の申請';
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
