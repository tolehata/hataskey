/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { receiveSwitch, receiveWhom } from '../notify-stores.js';
import { pref, prefNot } from '../stores.js';
import { once, setting, words } from './define.js';
import type { SettingDef } from '../types.js';
import { globalEvents } from '@/events.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { claimAchievement } from '@/utility/achievements.js';
import { genId } from '@/utility/id.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';

// 「通知とサウンド」のうち、受け取る通知と通知の表示の項目。ページの中の並びと絵は pages/notify.ts

const copy = i18n.ts._hata._settingsHub._notify;
const types = i18n.ts._notification._types;
const aliases = copy._aliases;

// #region 受け取る通知
/**
 * 通知を受け取る相手を 7 択で選べる種類（key は rcv_ の名前、type は通知の種類、hataskey は Hataskey の通知）。
 * 通知に相手が付く種類だけ。アンケートの終了・地震・HataFeed は、相手が付かないので、スイッチにする
 */
const WHOM: readonly { key: string; type: string; label: string; page: string; hataskey?: true; aliases?: string }[] = [
	{ key: 'rcv_mention', type: 'mention', label: types.mention, page: 'notify/receive' },
	{ key: 'rcv_reply', type: 'reply', label: types.reply, page: 'notify/receive' },
	{ key: 'rcv_renote', type: 'renote', label: types.renote, page: 'notify/receive' },
	{ key: 'rcv_quote', type: 'quote', label: types.quote, page: 'notify/receive' },
	{ key: 'rcv_reaction', type: 'reaction', label: types.reaction, page: 'notify/receive' },
	{ key: 'rcv_follow', type: 'follow', label: types.follow, page: 'notify/receive' },
	{ key: 'rcv_followReq', type: 'receiveFollowRequest', label: types.receiveFollowRequest, page: 'notify/receive', aliases: aliases.followReq },
	{ key: 'rcv_chatInvite', type: 'chatRoomInvitationReceived', label: types.chatRoomInvitationReceived, page: 'notify/receive', aliases: aliases.chatInvite },
	{ key: 'rcv_group', type: 'groupInvited', label: types.groupInvited, page: 'notify/receive', aliases: aliases.group },
	{ key: 'rcv_hatady', type: 'hatady', label: types.hatady, page: 'notify/hata', hataskey: true },
	{ key: 'rcv_chAdd', type: 'addedToPrivateChannel', label: types.addedToPrivateChannel, page: 'notify/hata', hataskey: true, aliases: aliases.channel },
	{ key: 'rcv_chDel', type: 'removedFromPrivateChannel', label: types.removedFromPrivateChannel, page: 'notify/hata', hataskey: true, aliases: aliases.channel },
];

/** 受け取る・受け取らないだけを選ぶ種類。相手が付かない通知と、相手を選んでも変わらない通知 */
const SWITCHES: readonly { key: string; type: string; label: string; page: string; hataskey?: true; aliases?: string; confirm?: true }[] = [
	{ key: 'rcv_poll', type: 'pollEnded', label: types.pollEnded, page: 'notify/receive', aliases: aliases.poll },
	{ key: 'rcv_scheduled', type: 'scheduledNotePosted', label: types.scheduledNotePosted, page: 'notify/receive', aliases: aliases.scheduled },
	{ key: 'rcv_schedFail', type: 'scheduledNotePostFailed', label: types.scheduledNotePostFailed, page: 'notify/receive', aliases: aliases.scheduled },
	{ key: 'rcv_achievement', type: 'achievementEarned', label: types.achievementEarned, page: 'notify/receive', aliases: aliases.achievement },
	{ key: 'rcv_app', type: 'app', label: types.app, page: 'notify/receive', aliases: aliases.app, confirm: true },
	{ key: 'rcv_login', type: 'login', label: types.login, page: 'notify/receive', aliases: aliases.login },
	{ key: 'rcv_token', type: 'createToken', label: types.createToken, page: 'notify/receive', aliases: aliases.token },
	{ key: 'rcv_autoRenote', type: 'autoRenoteStopped', label: types.autoRenoteStopped, page: 'notify/hata', hataskey: true, aliases: aliases.autoRenote },
	{ key: 'rcv_flower', type: 'hataskFlowerReady', label: types.hataskFlowerReady, page: 'notify/hata', hataskey: true, aliases: aliases.flower },
	{ key: 'rcv_bloom', type: 'hataskFlowerBloomed', label: types.hataskFlowerBloomed, page: 'notify/hata', hataskey: true, aliases: aliases.flower },
	{ key: 'rcv_zukan', type: 'hataskZukanUpdated', label: types.hataskZukanUpdated, page: 'notify/hata', hataskey: true, aliases: aliases.flower },
	{ key: 'rcv_fest', type: 'hataskFestivalBloomed', label: types.hataskFestivalBloomed, page: 'notify/hata', hataskey: true, aliases: aliases.flower },
	{ key: 'rcv_hatafeed', type: 'hataFeed', label: types.hataFeed, page: 'notify/hata', hataskey: true },
	{ key: 'rcv_quake', type: 'earthquake', label: types.earthquake, page: 'notify/hata', hataskey: true, aliases: aliases.quake },
];

function receiveAliases(more: string | undefined): string[] {
	return [...more == null ? [] : words(more), i18n.ts.notificationRecieveConfig, 'notification receive'];
}

/** 連携アプリからの通知を切ると、サーバーは Hatask のリマインドも作らない。切る前に確かめる */
async function confirmAppOff(on: boolean): Promise<boolean> {
	if (on) return true;
	const { canceled } = await os.confirm({ type: 'warning', text: copy._confirm.appOff });
	return !canceled;
}

const receive: SettingDef[] = [
	...WHOM.map(({ key, type, label, page, hataskey, aliases: more }) => setting({
		key, page, label, kind: 'select', origin: hataskey ? 'hataskey' : undefined,
		store: receiveWhom(type),
		aliases: receiveAliases(more),
	})),
	...SWITCHES.map(({ key, type, label, page, hataskey, aliases: more, confirm }) => setting<boolean>({
		key, page, label, kind: 'switch', origin: hataskey ? 'hataskey' : undefined,
		store: receiveSwitch(type),
		confirm: confirm ? confirmAppOff : undefined,
		aliases: receiveAliases(more),
	})),
];
// #endregion

// #region 操作
async function readAll(): Promise<void> {
	const ownerId = $i?.id;
	try {
		await os.apiWithDialog('notifications/mark-all-as-read', {});
		await refreshNotificationUnreadState(ownerId);
	} catch {
		// 失敗は apiWithDialog が知らせる
	}
}

async function resetNotifications(): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.ts.resetAreYouSure });
	if (canceled) return;
	try {
		await os.apiWithDialog('notifications/flush', {});
	} catch {
		// 失敗は apiWithDialog が知らせる
	}
}

let smashCount = 0;
let smashTimer: number | null = null;

/** 画面の通知を試しに出す。サーバーは呼ばない。続けて 10 回、300 ミリ秒以内に押すと実績になる */
async function testNotification(): Promise<void> {
	globalEvents.emit('clientNotification', { id: genId(), createdAt: new Date().toUTCString(), type: 'test' });

	smashCount++;
	if (smashCount >= 10) {
		claimAchievement('smashTestNotificationButton');
		smashCount = 0;
	}
	if (smashTimer != null) window.clearTimeout(smashTimer);
	smashTimer = window.setTimeout(() => {
		smashCount = 0;
	}, 300);
}

const actions: SettingDef[] = [
	setting({
		key: 'readAll', page: 'notify/receive', label: i18n.ts.markAsReadAllNotifications, kind: 'action', store: null,
		aliases: words(aliases.readAll, 'mark all read'),
		run: once(readAll),
	}),
	setting({
		key: 'resetNotif', page: 'notify/receive', label: i18n.ts._notification.flushNotification, kind: 'action', store: null,
		aliases: words(aliases.resetNotif, 'flush clear history'),
		run: once(resetNotifications),
	}),
];
// #endregion

// #region 通知の表示
const display: SettingDef[] = [
	setting({
		key: 'grouped', page: 'notify/display', label: i18n.ts.useGroupedNotifications, kind: 'switch',
		store: pref('useGroupedNotifications'), after: ['reload'],
		aliases: words(aliases.grouped, 'group notification'),
	}),
	setting({
		key: 'unreadCount', page: 'notify/display', label: i18n.ts.showUnreadNotificationsCount, kind: 'switch',
		// Hataskey UI と Misskey UI のナビバーだけが、未読の数を読む
		store: pref('showUnreadNotificationsCount'), after: ['reload'], uis: ['simple', 'misskey'],
		aliases: words(aliases.unreadCount, 'unread count badge'),
	}),
	setting({
		key: 'replyParent', page: 'notify/display', label: i18n.ts.showReplyInNotification, kind: 'switch', origin: 'cherrypick',
		store: pref('showReplyInNotification'), after: ['timeline', 'notification'],
		aliases: words(aliases.replyParent, 'reply parent note'),
	}),
	setting({
		key: 'followBtn', page: 'notify/display', label: copy._items.followBtn, kind: 'switch', origin: 'cherrypick',
		// 保存先は「出さない」の向き。オンで出す
		store: prefNot('showFollowingMessageInsteadOfButtonEnabled'),
		aliases: words(aliases.followBtn, i18n.ts._cherrypick.showFollowingMessageInsteadOfButton, 'follow button'),
	}),
	setting({
		key: 'toastPos', page: 'notify/display', label: i18n.ts._hata._notificationToast.position, kind: 'segment',
		// Hataskey UI と UI C は自動の配置。UI V は通知のポップアップを出さない。UI S はタイムライン以外の画面で効く
		store: pref('notificationPosition'), uis: ['s', 'misskey'],
		options: [
			{ value: 'leftTop', label: i18n.ts.leftTop },
			{ value: 'rightTop', label: i18n.ts.rightTop },
			{ value: 'leftBottom', label: i18n.ts.leftBottom },
			{ value: 'rightBottom', label: i18n.ts.rightBottom },
		],
		aliases: words(aliases.toast, 'toast position popup'),
	}),
	setting({
		key: 'toastAxis', page: 'notify/display', label: i18n.ts._hata._notificationToast.stack, kind: 'segment',
		store: pref('notificationStackAxis'), uis: ['s', 'misskey'],
		options: [
			{ value: 'vertical', label: i18n.ts.vertical },
			{ value: 'horizontal', label: i18n.ts.horizontal },
		],
		aliases: words(aliases.toast, 'toast stack axis direction popup'),
	}),
	setting({
		key: 'toastTest', page: 'notify/display', label: i18n.ts._notification.checkNotificationBehavior, kind: 'action', store: null,
		aliases: words(aliases.toastTest, 'test notification'),
		run: testNotification,
	}),
	setting({
		key: 'welcomeBack', page: 'notify/display', label: i18n.ts.welcomeBackToast, kind: 'switch',
		store: pref('welcomeBackToast'),
		aliases: words(aliases.welcomeBack, 'welcome back reconnect'),
	}),
];
// #endregion

// #region お知らせ（通知一覧には残らず、プッシュも送らない）
const notices: SettingDef[] = [
	setting({
		key: 'emojiAdd', page: 'notify/display', label: i18n.ts._hata._navbarNotice.emojiSetting, kind: 'switch', origin: 'hataskey',
		store: pref('emojiAdditionNotice'), uis: ['simple', 's', 'c'],
		aliases: words(aliases.emojiAdd, 'emoji added navbar notice'),
	}),
	setting({
		key: 'hourly', page: 'notify/display', label: i18n.ts._hata._navbarNotice.timeSetting, kind: 'switch', origin: 'hataskey',
		store: pref('hourlyTimeNotice'), uis: ['simple', 's', 'c'],
		aliases: words(aliases.hourly, 'hourly time signal clock'),
	}),
	setting({
		key: 'loginBonus', page: 'notify/display', label: i18n.ts._hata._customSettings._general.showLoginDaysPopup, kind: 'switch', origin: 'hataskey',
		store: pref('showLoginBonusPopup'), uis: ['simple', 'misskey'],
		aliases: words(aliases.loginBonus, 'login bonus days popup'),
	}),
];
// #endregion

export const notifyDefs: readonly SettingDef[] = [...receive, ...actions, ...display, ...notices];
