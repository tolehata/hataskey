/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物の通知の題と本文（notifyText）。本物のプッシュ通知（packages/sw/src/scripts/create-notification.ts）が
// 同じ通知から組む題と本文を、同じ言語の鍵で組み立てて並べ、同じになることを確かめる（試しの言語は ja-JP）。
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { autoRenoteStoppedBody } from '@@/js/auto-renote-notification.js';
import { notifyText, reactionText } from './notify-text.js';
import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';

// 名前は本物の画面と同じ helper（filters/user.ts の userName。ニックネームを付けていればそれ）
const prefs = vi.hoisted(() => ({ nicknameEnabled: false, nicknameMap: {} as Record<string, string> }));
vi.mock('@/preferences.js', () => ({
	prefer: {
		s: { get nicknameEnabled() { return prefs.nicknameEnabled; } },
		r: { nicknameMap: { get value() { return prefs.nicknameMap; } } },
	},
}));

beforeEach(() => {
	prefs.nicknameEnabled = false;
	prefs.nicknameMap = {};
});

const akari = { id: 'u1', username: 'akari', name: 'あかり', host: null, avatarUrl: null };
const remote = { id: 'u2', username: 'minato', name: null, host: 'example.test', avatarUrl: null };
const note = (text: string | null, extra: object = {}) => ({ id: 'n1', createdAt: 't', userId: 'me', user: akari, text, visibility: 'public', ...extra });
const notif = (o: Record<string, unknown>) => ({ id: 'x', createdAt: 't', ...o }) as unknown as Misskey.entities.Notification;

const t = i18n.ts._notification;
const tx = i18n.tsx._notification;
const push = i18n.ts._hata._hatady._push;
const custom = i18n.ts._hata._customNotifications;
const pc = i18n.ts._hata._privateChannels;
const pcx = i18n.tsx._hata._privateChannels;

type Case = [label: string, n: Misskey.entities.Notification, want: { title: string; body: string }];

describe('notifyText：本物のプッシュ通知と同じ題と本文', () => {
	const cases: Case[] = [
		// フォロー・フォローリクエスト：題は決まった字、本文は「名前 (@acct)」
		['follow', notif({ type: 'follow', user: akari, userId: 'u1' }), { title: t.youWereFollowed, body: 'あかり (@akari)' }],
		['follow（ほかのサーバー・名前なし）', notif({ type: 'follow', user: remote, userId: 'u2' }), { title: t.youWereFollowed, body: 'minato (@minato@example.test)' }],
		['receiveFollowRequest', notif({ type: 'receiveFollowRequest', user: akari, userId: 'u1' }), { title: t.youReceivedFollowRequest, body: 'あかり (@akari)' }],
		['followRequestAccepted', notif({ type: 'followRequestAccepted', user: remote, userId: 'u2', message: null }), { title: t.yourFollowRequestAccepted, body: 'minato (@minato@example.test)' }],
		// 投稿の通知：題に名前、本文は投稿の字（字がなければ空）
		['mention', notif({ type: 'mention', user: akari, userId: 'u1', note: note('今夜の焚き火、何時から？') }), { title: tx.youGotMention({ name: 'あかり' }), body: '今夜の焚き火、何時から？' }],
		['reply', notif({ type: 'reply', user: akari, userId: 'u1', note: note('その景色見たい！') }), { title: tx.youGotReply({ name: 'あかり' }), body: 'その景色見たい！' }],
		['reply（字のない投稿）', notif({ type: 'reply', user: akari, userId: 'u1', note: note(null) }), { title: tx.youGotReply({ name: 'あかり' }), body: '' }],
		['quote', notif({ type: 'quote', user: remote, userId: 'u2', note: note('いいね') }), { title: tx.youGotQuote({ name: 'minato' }), body: 'いいね' }],
		['renote', notif({ type: 'renote', user: akari, userId: 'u1', note: note(null, { renote: note('元の投稿') }) }), { title: tx.youRenoted({ name: 'あかり' }), body: '' }],
		['note', notif({ type: 'note', user: akari, userId: 'u1', note: note('新しい投稿') }), { title: `${t.newNote}: あかり`, body: '新しい投稿' }],
		// リアクション：Unicode の絵文字は「絵文字＋改行＋投稿の字」、カスタム絵文字は「:名前:」だけ
		['reaction（Unicode）', notif({ type: 'reaction', user: akari, userId: 'u1', reaction: '🔥', note: note('焚き火') }), { title: tx.youGotReact({ name: 'あかり' }), body: '🔥\n焚き火' }],
		['reaction（このサーバーのカスタム絵文字）', notif({ type: 'reaction', user: akari, userId: 'u1', reaction: ':blobcat@.:', note: note('焚き火') }), { title: tx.youGotReact({ name: 'あかり' }), body: ':blobcat:' }],
		['reaction（ほかのサーバーのカスタム絵文字）', notif({ type: 'reaction', user: remote, userId: 'u2', reaction: ':blob_fire@example.test:', note: note('焚き火') }), { title: tx.youGotReact({ name: 'minato' }), body: ':blob_fire:' }],
		['pollEnded', notif({ type: 'pollEnded', user: akari, userId: 'u1', note: note('どれにする？') }), { title: t.pollEnded, body: 'どれにする？' }],
		['achievementEarned', notif({ type: 'achievementEarned', achievement: 'notes1' }), { title: t.achievementEarned, body: i18n.ts._achievements._types._notes1.title }],
		['login', notif({ type: 'login', ip: '192.0.2.1' }), { title: t.login, body: tx.loginDescription({ ip: '192.0.2.1', text: i18n.ts.regenerateLoginToken }) }],
		['exportCompleted', notif({ type: 'exportCompleted', exportedEntity: 'note', fileId: 'f1' }), { title: tx.exportOfXCompleted({ x: i18n.ts.notes }), body: '' }],
		['autoRenoteStopped', notif({ type: 'autoRenoteStopped', reason: 'quota', scheduleIds: [], count: 3 }), { title: t.autoRenoteStopped, body: autoRenoteStoppedBody({ reason: 'quota', count: 3 }, i18n) }],
		['groupInvited', notif({ type: 'groupInvited', user: akari, invitation: { group: { name: '焚き火の会' } } }), { title: tx.youWereInvitedToGroup({ userName: 'あかり' }), body: '焚き火の会' }],
		['chatRoomInvitationReceived', notif({ type: 'chatRoomInvitationReceived', invitation: { room: { name: '夜の部' }, user: remote } }), { title: t.chatRoomInvitationReceived, body: '夜の部\nminato (@minato@example.test)' }],
		['test', notif({ type: 'test' }), { title: t.testNotification, body: t.notificationWillBeDisplayedLikeThis }],
		// Hatady：題は「Hatadyの通知」、本文は種類ごとの決まった字
		['hatady（follow）', notif({ type: 'hatady', subtype: 'follow', user: akari }), { title: push.title, body: push.follow }],
		['hatady（comment）', notif({ type: 'hatady', subtype: 'comment' }), { title: push.title, body: push.comment }],
		['hatady（mediaComment）', notif({ type: 'hatady', subtype: 'mediaComment' }), { title: push.title, body: push.comment }],
		['hatady（mediaReply）', notif({ type: 'hatady', subtype: 'mediaReply' }), { title: push.title, body: push.comment }],
		['hatady（reaction）', notif({ type: 'hatady', subtype: 'reaction', reaction: '👍' }), { title: push.title, body: push.reaction }],
		['hatady（mediaReaction）', notif({ type: 'hatady', subtype: 'mediaReaction' }), { title: push.title, body: push.reaction }],
		['hatady（milestone）', notif({ type: 'hatady', subtype: 'milestone', value: 7 }), { title: push.title, body: push.update }],
		['hatady（goalDone）', notif({ type: 'hatady', subtype: 'goalDone' }), { title: push.title, body: push.update }],
		// 連携の通知（Hatask など）：題は見出し、本文は本文。見出しがなければ本文を題に、どちらもなければ「新しいお知らせ」
		['app（Hatask の ToDo）', notif({ type: 'app', header: 'Hatask', body: '「買い物」の期限が今日です', icon: null, link: '/hatask?notice=todo' }), { title: 'Hatask', body: '「買い物」の期限が今日です' }],
		['app（前後の空白は落とす）', notif({ type: 'app', header: '  Hatask ', body: ' 本文 \n', icon: null, link: null }), { title: 'Hatask', body: '本文' }],
		['app（見出しなし）', notif({ type: 'app', header: null, body: 'お知らせの本文', icon: null, link: null }), { title: 'お知らせの本文', body: '' }],
		['app（見出しも本文もない）', notif({ type: 'app', header: '', body: '  ', icon: null, link: null }), { title: custom.newNotice, body: '' }],
		['app（HataFeed の見出し。sw は hataFeed の種類だけ本文を訳す）', notif({ type: 'app', header: 'HataFeed', body: '新しいイシューが投稿されました。', icon: null, link: null }), { title: 'HataFeed', body: '新しいイシューが投稿されました。' }],
		// HataFeed：本文は HataFeed の訳し方（ja では届いた字のまま）
		['hataFeed', notif({ type: 'hataFeed', header: 'HataFeed', body: '「画面が白い」のイシューが投稿されました。', icon: null, link: '/hatafeed/issues/1' }), { title: 'HataFeed', body: '「画面が白い」のイシューが投稿されました。' }],
		// Hatask のお花：題は種類の名前、本文は決まった字
		['hataskFlowerReady', notif({ type: 'hataskFlowerReady', header: 'x', body: 'y', icon: null, link: null }), { title: t._types.hataskFlowerReady, body: custom.flowerReady }],
		['hataskFlowerBloomed', notif({ type: 'hataskFlowerBloomed', header: null, body: '', icon: null, link: null }), { title: t._types.hataskFlowerBloomed, body: custom.flowerBloomed }],
		['hataskZukanUpdated', notif({ type: 'hataskZukanUpdated', header: null, body: '', icon: null, link: null }), { title: t._types.hataskZukanUpdated, body: custom.zukanUpdated }],
		['hataskFestivalBloomed', notif({ type: 'hataskFestivalBloomed', header: null, body: '', icon: null, link: null }), { title: t._types.hataskFestivalBloomed, body: custom.festivalBloomed }],
		// アイコンデコと地震は、届いた見出しと本文のまま
		['hataskDecorationUnlocked', notif({ type: 'hataskDecorationUnlocked', header: 'Hatask', body: 'デコを獲得しました', icon: null, link: null }), { title: 'Hatask', body: 'デコを獲得しました' }],
		['earthquake', notif({ type: 'earthquake', header: '地震情報', body: '震度3', icon: null, link: null }), { title: '地震情報', body: '震度3' }],
		// プライベートチャンネル：知っている形の本文なら、見出しを決まった字に替える
		['addedToPrivateChannel（招待）', notif({ type: 'addedToPrivateChannel', header: 'raw', body: 'プライベートチャンネル「夜の部」への参加招待が届きました。参加するか選んでください。', icon: null, link: null, invitationId: 'i1' }), { title: pc.invitationNotificationHeader, body: pcx.invitationNotificationBodyWithName({ name: '夜の部' }) }],
		['addedToPrivateChannel（副管理者）', notif({ type: 'addedToPrivateChannel', header: 'raw', body: 'プライベートチャンネル「夜の部」の副管理者に追加されました。タップしてチャンネルを開く。', icon: null, link: null }), { title: pc.addedNotificationHeader, body: pcx.addedManagerNotificationBodyWithName({ name: '夜の部' }) }],
		['removedFromPrivateChannel（メンバー）', notif({ type: 'removedFromPrivateChannel', header: 'raw', body: 'プライベートチャンネル「夜の部」のメンバーから外れました。', icon: null, link: null }), { title: pc.removedNotificationHeader, body: pcx.removedMemberNotificationBodyWithName({ name: '夜の部' }) }],
		['removedFromPrivateChannel（副管理者）', notif({ type: 'removedFromPrivateChannel', header: 'raw', body: 'プライベートチャンネル「夜の部」の副管理者から外れました。', icon: null, link: null }), { title: pc.removedNotificationHeader, body: pcx.removedManagerNotificationBodyWithName({ name: '夜の部' }) }],
		['removedFromPrivateChannel（知らない形）', notif({ type: 'removedFromPrivateChannel', header: '見出し', body: '知らない本文', icon: null, link: null }), { title: '見出し', body: '知らない本文' }],
	];

	test.each(cases)('%s', (_label, n, want) => {
		expect(notifyText(n)).toEqual(want);
	});
});

describe('notifyText：プッシュ通知が組まない種類は、本物の通知の画面（MkNotification.vue）の見出しと本文', () => {
	const cases: Case[] = [
		['roleAssigned', notif({ type: 'roleAssigned', role: { name: '常連' } }), { title: t.roleAssigned, body: '常連' }],
		['createToken', notif({ type: 'createToken' }), { title: t.createToken, body: tx.createTokenDescription({ text: i18n.ts.manageAccessTokens }) }],
		['scheduledNotePosted', notif({ type: 'scheduledNotePosted', note: note('予約した投稿') }), { title: t.scheduledNotePosted, body: '予約した投稿' }],
		['scheduledNotePostFailed', notif({ type: 'scheduledNotePostFailed', noteDraft: {} }), { title: t.scheduledNotePostFailed, body: '' }],
		['知らない種類', notif({ type: 'renote:grouped', note: note('x'), users: [] }), { title: custom.newNotice, body: '' }],
	];

	test.each(cases)('%s', (_label, n, want) => {
		expect(notifyText(n)).toEqual(want);
	});
});

describe('notifyText の名前', () => {
	test('名前は本物の画面と同じ helper から（ニックネームを付けていればそれ。空の名前ならユーザー名）', () => {
		prefs.nicknameEnabled = true;
		prefs.nicknameMap = { u1: 'あかりん' };
		expect(notifyText(notif({ type: 'follow', user: akari, userId: 'u1' })).body).toBe('あかりん (@akari)');
		expect(notifyText(notif({ type: 'mention', user: akari, userId: 'u1', note: note('x') })).title).toBe(tx.youGotMention({ name: 'あかりん' }));
		prefs.nicknameEnabled = false;
		expect(notifyText(notif({ type: 'follow', user: { ...akari, name: '' }, userId: 'u1' })).body).toBe('akari (@akari)');
	});
});

describe('reactionText', () => {
	test('Unicode の絵文字はそのまま、カスタム絵文字は sw と同じ「:名前:」の字', () => {
		expect(reactionText('🔥')).toBe('🔥');
		expect(reactionText(':blobcat@.:')).toBe(':blobcat:');
		expect(reactionText(':blob_fire@example.test:')).toBe(':blob_fire:');
		expect(reactionText(':kusa:')).toBe(':kusa:');
	});
});
