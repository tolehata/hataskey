/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物の通知を、浮かぶ札（VNotifyIsland）と鐘の一覧（VNotifySheet）の題と本文、リアクションの印にする。
// 題と、投稿のない通知の本文は、本物のプッシュ通知（packages/sw/src/scripts/create-notification.ts の composeNotification の
// 'notification' の枝）と同じにする（利用者が通知で見慣れた字）。字は frontend の i18n の同じ鍵。
// 投稿のある通知（mention・reply・renote・quote・note・pollEnded・reaction・scheduledNotePosted）の本文は、本物の通知の画面
// （MkNotification.vue の MkNoteSummary）と同じ投稿の要約にする（CW の奥は出さない。リノートはリノートした投稿。モックの札も本文は投稿の字）。
// sw が使う helper は frontend の写しを使う：名前は filters/user.ts（本物の画面の名前と同じ。ニックネームも）、
// HataFeed は hatafeed-bell-group.ts、プライベートチャンネルの本文は private-channel-notification-copy.ts、自動リノートは @@/js。
// プライベートチャンネルの見出しは frontend に写しがないので、sw の privateChannelNotificationDisplayCopy の見出しの分だけを写す。
// sw が組まない種類（空の通知になる）は、本物の通知の画面（MkNotification.vue）の見出しと本文にする。

import { autoRenoteStoppedBody } from '@@/js/auto-renote-notification.js';
import { concrntMovedNotificationCopy } from '@@/js/concrnt-signin-notification.js';
import { getCustomEmojiImagePath, isCustomEmojiImagePath, normalizeCustomEmojiName } from '@@/js/emoji-name.js';
import type * as Misskey from 'misskey-js';
import { acct, userName } from '@/filters/user.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { checkWordMute } from '@/utility/check-word-mute.js';
import { notificationCopyI18n } from '@/utility/notification-copy-i18n.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { getProxiedImageUrl, getStaticImageUrl } from '@/utility/media-proxy.js';
import { hataFeedNotificationDisplayBody } from '@/utility/hatafeed-bell-group.js';
import { privateChannelNotificationDisplayBody } from '@/utility/private-channel-notification-copy.js';

export type VNotifyText = { title: string; body: string };

type Notification = Misskey.entities.Notification;
/** 見出し・本文で届く独自の通知（sw では app と同じ枝） */
type CustomNotification = Extract<Notification, { type: 'app' | 'hataFeed' | 'hataskFlowerReady' | 'hataskFlowerBloomed' | 'hataskZukanUpdated' | 'hataskFestivalBloomed' | 'hataskDecorationUnlocked' | 'earthquake' | 'addedToPrivateChannel' | 'removedFromPrivateChannel' }>;

/** 名前（sw の getUserName と同じく、空の名前ならユーザー名） */
const nameOf = (u: Misskey.entities.UserLite) => userName(u) || u.username;
/** 「名前 (@acct)」（sw のフォローの本文） */
const whoOf = (u: Misskey.entities.UserLite) => `${nameOf(u)} (@${acct(u)})`;

/** リアクションの字。カスタム絵文字は sw と同じく「:名前:」（ホストの部分を落とす）、Unicode の絵文字はそのまま */
export function reactionText(reaction: string): string {
	if (!reaction.startsWith(':')) return reaction;
	return `:${reaction.substring(1, reaction.length - 1).split('@')[0]}:`;
}

/** リアクションの印。Unicode の絵文字は字（モックの印）、カスタム絵文字は絵（urls を前から試し、どれも読めなければ ti の絵） */
export type VReactionBadge = { kind: 'char'; char: string } | { kind: 'image'; urls: string[]; alt: string };

/**
 * リアクションの印を選ぶ。カスタム絵文字の絵は、本物の画面（MkNotification の MkReactionIcon・MkCustomEmoji）と同じく
 * 投稿の reactionEmojis の絵（ほかのサーバーの絵はプロキシを通す）、なければ sw の印と同じ /emoji/名前.webp。
 * reactionEmojis の絵が読めないときのために、/emoji/名前.webp を後ろに足す（MkCustomEmoji の読み直しと同じ）。
 * still は動く絵を止める設定（MkCustomEmoji と同じく止まった絵にする）
 */
export function reactionBadge(reaction: string, reactionEmojis?: Record<string, string> | null, opts?: { still?: boolean }): VReactionBadge {
	if (!reaction.startsWith(':')) return { kind: 'char', char: reaction };
	// 「:名前@.:」「:名前:」は「名前」、「:名前@ホスト:」は「名前@ホスト」
	const name = normalizeCustomEmojiName(reaction);
	const path = getCustomEmojiImagePath(name, null);
	const given = reactionEmojis?.[reaction.slice(1, -1)];
	const urls = given == null ? [path] : [isCustomEmojiImagePath(given) ? given : getProxiedImageUrl(given, 'emoji', false, true), path];
	const shown = opts?.still ? urls.map(u => getStaticImageUrl(u)) : urls;
	return { kind: 'image', urls: [...new Set(shown)], alt: reactionText(reaction) };
}

/** 投稿の要約（本物の通知の画面と同じ。CW 付きなら CW の字だけで、返信先・引用元も出さない。ソフトワードミュートに当たる投稿は本文を出さない） */
const summaryOf = (note: Misskey.entities.Note | null | undefined) => getNoteSummary(note, {
	hideReferencesUnderCw: true,
	isMuted: n => $i != null && checkWordMute(n, $i, $i.mutedWords) !== false,
});

/** リノートの通知で要約する投稿（MkNotification の renoteSummaryTarget：隠れた・消えた・CW 付きならリノートそのもの、ほかはリノートした投稿） */
const renoteSummaryTarget = (note: Misskey.entities.Note) => (note.isHidden || note.deletedAt || note.cw != null ? note : note.renote);

/** Hatask のお花の通知の本文の鍵（sw と同じ。見出しは通知の種類の名前） */
const FLOWER_BODY = {
	hataskFlowerReady: 'flowerReady',
	hataskFlowerBloomed: 'flowerBloomed',
	hataskZukanUpdated: 'zukanUpdated',
	hataskFestivalBloomed: 'festivalBloomed',
} as const;

/** sw の privateChannelNotificationDisplayCopy が見出しを替える、知っている形の本文（ほかは届いた見出しのまま） */
const PRIVATE_CHANNEL_HEADERS: ReadonlyArray<readonly ['addedToPrivateChannel' | 'removedFromPrivateChannel', RegExp, 'invitationNotificationHeader' | 'addedNotificationHeader' | 'removedNotificationHeader']> = [
	['addedToPrivateChannel', /^プライベートチャンネル「.+」への参加招待が届きました。参加するか選んでください。$/su, 'invitationNotificationHeader'],
	['addedToPrivateChannel', /^プライベートチャンネル「.+」の副管理者に追加されました。タップしてチャンネルを開く。$/su, 'addedNotificationHeader'],
	['removedFromPrivateChannel', /^プライベートチャンネル「.+」の副管理者から外れました。$/su, 'removedNotificationHeader'],
	['removedFromPrivateChannel', /^プライベートチャンネル「.+」のメンバーから外れました。$/su, 'removedNotificationHeader'],
];

/** 見出し・本文で届く通知（sw の app の枝）。見出しを題に、見出しがなければ本文を題にして本文は空、どちらもなければ「新しいお知らせ」 */
function customText(n: CustomNotification): VNotifyText {
	// 本文は型では必ずあるが、sw と同じく欠けていても落ちないようにする
	const rawBody = (n.body as string | null | undefined)?.trim() ?? '';
	const rawHeader = n.header?.trim() ?? '';
	let body = rawBody;
	let header = rawHeader;
	if (n.type === 'hataskFlowerReady' || n.type === 'hataskFlowerBloomed' || n.type === 'hataskZukanUpdated' || n.type === 'hataskFestivalBloomed') {
		header = i18n.ts._notification._types[n.type];
		body = i18n.ts._hata._customNotifications[FLOWER_BODY[n.type]];
	} else if (n.type === 'hataFeed') {
		body = hataFeedNotificationDisplayBody(rawBody);
	} else if (n.type === 'addedToPrivateChannel' || n.type === 'removedFromPrivateChannel') {
		const known = PRIVATE_CHANNEL_HEADERS.find(([type, shape]) => type === n.type && shape.test(rawBody));
		if (known) header = i18n.ts._hata._privateChannels[known[2]];
		body = privateChannelNotificationDisplayBody(rawBody);
	} else if (n.type === 'app') {
		({ body, header } = concrntMovedNotificationCopy(n, notificationCopyI18n) ?? { body, header });
	}
	return { title: header || body || i18n.ts._hata._customNotifications.newNotice, body: header ? body : '' };
}

/** 通知の題と本文 */
export function notifyText(n: Notification): VNotifyText {
	const t = i18n.ts._notification;
	const tx = i18n.tsx._notification;
	switch (n.type) {
		case 'hatady': {
			const copy = i18n.ts._hata._hatady._push;
			const s = n.subtype;
			const body = s === 'follow' ? copy.follow
				: s === 'comment' || s === 'mediaComment' || s === 'mediaReply' ? copy.comment
				: s === 'reaction' || s === 'mediaReaction' ? copy.reaction : copy.update;
			return { title: copy.title, body };
		}
		case 'follow': return { title: t.youWereFollowed, body: whoOf(n.user) };
		// 投稿のある通知：題は sw、本文は本物の通知の画面と同じ投稿の要約
		case 'mention': return { title: tx.youGotMention({ name: nameOf(n.user) }), body: summaryOf(n.note) };
		case 'reply': return { title: tx.youGotReply({ name: nameOf(n.user) }), body: summaryOf(n.note) };
		case 'renote': return { title: tx.youRenoted({ name: nameOf(n.user) }), body: summaryOf(renoteSummaryTarget(n.note)) };
		case 'quote': return { title: tx.youGotQuote({ name: nameOf(n.user) }), body: summaryOf(n.note) };
		case 'note': return { title: `${t.newNote}: ${nameOf(n.user)}`, body: summaryOf(n.note) };
		// リアクションの絵文字は印に出すので、本文には重ねない（モックの札・本物の画面と同じ）
		case 'reaction': return { title: tx.youGotReact({ name: nameOf(n.user) }), body: summaryOf(n.note) };
		case 'receiveFollowRequest': return { title: t.youReceivedFollowRequest, body: whoOf(n.user) };
		case 'followRequestAccepted': return { title: t.yourFollowRequestAccepted, body: whoOf(n.user) };
		case 'chatRoomInvitationReceived': return { title: t.chatRoomInvitationReceived, body: `${n.invitation.room.name}\n${whoOf(n.invitation.user)}` };
		case 'achievementEarned': return { title: t.achievementEarned, body: i18n.ts._achievements._types[`_${n.achievement}`].title };
		case 'login': return { title: t.login, body: tx.loginDescription({ ip: n.ip, text: i18n.ts.regenerateLoginToken }) };
		case 'exportCompleted': {
			const entityName = {
				antenna: i18n.ts.antennas,
				blocking: i18n.ts.blockedUsers,
				clip: i18n.ts.clips,
				customEmoji: i18n.ts.customEmojis,
				favorite: i18n.ts.favorites,
				following: i18n.ts.following,
				muting: i18n.ts.mutedUsers,
				note: i18n.ts.notes,
				userList: i18n.ts.lists,
			} as const satisfies Record<typeof n.exportedEntity, string>;
			return { title: tx.exportOfXCompleted({ x: entityName[n.exportedEntity] }), body: '' };
		}
		case 'pollEnded': return { title: t.pollEnded, body: summaryOf(n.note) };
		case 'autoRenoteStopped': return { title: t.autoRenoteStopped, body: autoRenoteStoppedBody(n, notificationCopyI18n) };
		case 'app':
		case 'hataFeed':
		case 'hataskFlowerReady':
		case 'hataskFlowerBloomed':
		case 'hataskZukanUpdated':
		case 'hataskFestivalBloomed':
		case 'hataskDecorationUnlocked':
		case 'earthquake':
		case 'addedToPrivateChannel':
		case 'removedFromPrivateChannel':
			return customText(n);
		case 'test': return { title: t.testNotification, body: t.notificationWillBeDisplayedLikeThis };
		// ここから下は sw が組まない種類（本物の通知の画面の見出しと本文）
		case 'roleAssigned': return { title: t.roleAssigned, body: n.role.name };
		case 'createToken': return { title: t.createToken, body: tx.createTokenDescription({ text: i18n.ts.manageAccessTokens }) };
		case 'scheduledNotePosted': return { title: t.scheduledNotePosted, body: summaryOf(n.note) };
		case 'scheduledNotePostFailed': return { title: t.scheduledNotePostFailed, body: '' };
		default: return { title: i18n.ts._hata._customNotifications.newNotice, body: '' };
	}
}
