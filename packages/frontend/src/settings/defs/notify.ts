/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { concrntLinked, concrntNotifyStore, concrntToastStore, hataskValue, mailType, mascotNotifyStore, mascotReplaceStore, MOOD_TIMES_DEFAULT, pushClearStore, pushStore, pushSubscription, quakeMinStore, quakeModeStore, quakeNotifyStore, receiveSwitch, receiveWhom, SOUNDS, soundType, soundVolume } from '../notify-stores.js';
import { pref, prefNot } from '../stores.js';
import { mascotNotRefused } from './apps.js';
import { helpOf, once, setting, words } from './define.js';
import type { SettingDef, SettingRunContext } from '../types.js';
import type { SoundStore } from '@/preferences/def.js';
import { globalEvents } from '@/events.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { claimAchievement } from '@/utility/achievements.js';
import type { EmailNotificationType } from '@/utility/email-notification-policy.js';
import { isEmailNotificationAllowed } from '@/utility/email-notification-policy.js';
import { earthquakePref } from '@/utility/hatasaba-device-prefs.js';
import { HATASK_MOOD_REMINDER_TIMES } from '@/utility/hatask-mood-reminder.js';
import { genId } from '@/utility/id.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';

// 「通知とサウンド」の項目。ページの中の並びと絵は pages/notify.ts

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

// #region プッシュ通知とメール
/** この端末で、プッシュ通知を受け取れるか（購読の状態を調べたあと） */
const pushSupported = (): boolean => pushSubscription().supported.value;

async function sendTestNotification(): Promise<void> {
	try {
		await os.apiWithDialog('notifications/test-notification', {});
	} catch {
		// 失敗は apiWithDialog が知らせる
	}
}

const emailSupported = (): boolean => instance.enableEmail === true;

/** この種類のメールを、ロールで使えるか */
const emailAllowed = (type: EmailNotificationType): boolean => isEmailNotificationAllowed($i?.policies, type);

/** メールの種類の名前。メールの見出しやロールの設定と同じ（返信・フォロー申請・グループへの招待） */
const mailTypes = i18n.ts._hata._emailDigest._types;

/** メールで受け取る種類。未読の通知を、1 日 3 回まとめて送る */
const MAILS = [
	{ key: 'mailMention', type: 'mention', label: mailTypes.mention },
	{ key: 'mailReply', type: 'reply', label: mailTypes.reply },
	{ key: 'mailQuote', type: 'quote', label: mailTypes.quote },
	{ key: 'mailFollow', type: 'follow', label: mailTypes.follow },
	{ key: 'mailFollowReq', type: 'receiveFollowRequest', label: mailTypes.receiveFollowRequest },
	{ key: 'mailGroup', type: 'groupInvited', label: mailTypes.groupInvited },
] as const;

const pushPage = 'notify/push';

const push: SettingDef[] = [
	setting({
		key: 'push', page: pushPage, label: copy._items.push, kind: 'switch', store: pushStore,
		// 購読を外しても、初期値に戻す意味はない
		resettable: false,
		enabled: pushSupported,
		reason: () => pushStore.loaded.value && !pushSupported() ? i18n.ts.pushNotificationNotSupported : null,
		aliases: words(aliases.push, 'push notification subscribe'),
	}),
	setting({
		key: 'pushClear', page: pushPage, label: i18n.ts.sendPushNotificationReadMessage, kind: 'switch', store: pushClearStore,
		// 購読ごとの値なので、購読している間だけ変えられる
		enabled: () => pushSubscription().registered.value != null,
		aliases: words(aliases.pushClear, 'push clear read battery'),
	}),
	setting({
		key: 'pushTest', page: pushPage, label: i18n.ts._notification.sendTestNotification, kind: 'action', store: null,
		aliases: words(aliases.pushTest, 'push test notification'),
		run: once(sendTestNotification),
	}),
	...MAILS.map(({ key, type, label }) => {
		const stored = mailType(type);
		// ロールで使えない種類は、見せる値だけオフにする。保存の値は変えない
		const store: typeof stored = { ...stored, get: () => emailAllowed(type) && stored.get() };
		return setting<boolean>({
			key, page: pushPage, label, kind: 'switch', store,
			enabled: () => emailSupported() && emailAllowed(type),
			reason: () => !emailSupported() ? i18n.ts.emailNotSupported : emailAllowed(type) ? null : i18n.ts._hata._emailDigest.lockedByRole,
			aliases: words(aliases.mail, 'email notification'),
		});
	}),
];
// #endregion

// #region サウンド
const soundOff = (): boolean => prefer.r['sound.notUseSound'].value === true;
const percent = (value: number): string => `${Math.floor(value * 100)}%`;
const sfx = i18n.ts._sfx;

const sound: SettingDef[] = [
	setting({
		key: 'soundOn', page: 'notify/sound', label: copy._items.soundOn, kind: 'switch',
		// 保存先は「出力しない」の向き。オンで再生する
		store: prefNot('sound.notUseSound'),
		aliases: words(aliases.soundOn, 'sound mute volume'),
		invertedAliases: words(copy._inverted.soundOn),
	}),
	setting({
		key: 'soundVol', page: 'notify/sound', label: i18n.ts.masterVolume, kind: 'range',
		store: pref('sound.masterVolume'), range: { min: 0, max: 1, step: 0.05, format: percent },
		enabled: () => !soundOff(),
		aliases: words(aliases.soundVol, 'master volume'),
	}),
	setting({
		key: 'soundActive', page: 'notify/sound', label: i18n.ts.useSoundOnlyWhenActive, kind: 'switch',
		store: pref('sound.useSoundOnlyWhenActive'),
		enabled: () => !soundOff(),
		reason: () => soundOff() ? copy._sound.off : null,
		aliases: words(aliases.soundActive, 'only when active background'),
	}),
	...SOUNDS.flatMap(({ key, sfx: name, snd, svol }) => [
		// 種類の項目が、音の行（SetSound）の値を持つ。音量は、音量の項目が持つ
		setting<SoundStore>({
			key: snd, page: 'notify/sound', label: sfx[name], kind: 'custom', store: soundType(key),
			aliases: words(aliases.sounds, 'sound effect type'),
		}),
		setting<number>({
			key: svol, page: 'notify/sound', label: i18n.tsx._hata._settingsHub._notify._sound.volumeOf({ name: sfx[name] }), kind: 'range',
			store: soundVolume(key), range: { min: 0, max: 1, step: 0.05, format: percent },
			aliases: words(aliases.soundVol, 'sound effect volume'),
		}),
	]),
];

const soundDefs = new Map(sound.map(def => [def.key, def]));

/** 7 つの音の、種類と音量を、既定に戻す。「元に戻す」で、押す前に戻る */
async function resetSounds({ changer }: SettingRunContext = {}): Promise<void> {
	if (changer == null) return;
	const entries = SOUNDS.flatMap(({ snd, svol }) => [snd, svol].map(key => [soundDefs.get(key)!, soundDefs.get(key)!.store!.initial()] as const));
	await changer.changeAll(entries, { label: copy._items.soundReset, message: copy._sound.resetDone });
}

sound.push(setting({
	key: 'soundReset', page: 'notify/sound', label: copy._items.soundReset, kind: 'action', store: null,
	aliases: words(aliases.soundReset, 'reset default sound'),
	run: once(resetSounds),
}));
// #endregion

// #region Hataskey の通知（notify/hata）。受け取る相手の 10 種類は receive に定義がある
const hataPage = 'notify/hata';
const hatask = i18n.ts._hata._hatask._settings;
const quakeCopy = copy._quake;

/** 連携アプリからの通知を受け取らない設定か。切っていると、Hatask のリマインドは届かない */
const appOff = (): boolean => receiveWhom('app').get().type === 'never';

async function openReceive({ router }: SettingRunContext = {}): Promise<void> {
	(router ?? (await import('@/router.js')).mainRouter).pushByPath('/settings/notify/receive');
}

async function sendHataskTest(): Promise<void> {
	try {
		await misskeyApi('notifications/test-notification', {});
		os.toast(hatask.testNotificationSent);
	} catch {
		os.toast(hatask.testNotificationFailed);
	}
}

const moodSlots = i18n.ts._hata._hatask._main;
// 保存する値は HATASK_MOOD_REMINDER_TIMES の 4 つ（朝・昼・夜・寝る前の順）。名前は同じ順
const MOOD_LABELS = [moodSlots.moodReminderMorning, moodSlots.moodReminderNoon, moodSlots.moodReminderEvening, moodSlots.moodReminderBedtime];

const hatasks: SettingDef[] = [
	setting({
		key: 'htAppOff', page: hataPage, label: hatask.moodReminderAppNotificationsOff, kind: 'action', store: null, origin: 'hataskey',
		when: appOff,
		aliases: words(aliases.hatask, 'hatask reminder app notification'),
		run: openReceive,
	}),
	setting<boolean>({
		key: 'htTodo', page: hataPage, label: hatask.todoReminderToggle, kind: 'switch', origin: 'hataskey',
		store: hataskValue('todoRemind', false),
		aliases: words(aliases.hatask, 'hatask todo reminder due'),
	}),
	setting<boolean>({
		key: 'htShared', page: hataPage, label: hatask.rsvpReminderToggle, kind: 'switch', origin: 'hataskey',
		store: hataskValue('rsvpRemind', true),
		aliases: words(aliases.hatask, 'hatask shared event reminder'),
	}),
	setting<boolean>({
		key: 'htMood', page: hataPage, label: hatask.moodReminderToggle, kind: 'switch', origin: 'hataskey',
		store: hataskValue('moodRemind', false),
		aliases: words(aliases.hatask, 'hatask mood reminder'),
	}),
	// 値は選んだ時刻の配列。サーバーは 4 つの文字列だけを受け取る
	setting<any>({
		key: 'htMoodTime', page: hataPage, label: hatask.moodReminderTimes, kind: 'chips', origin: 'hataskey',
		store: hataskValue<string[]>('moodRemindTimes', [...MOOD_TIMES_DEFAULT]),
		options: HATASK_MOOD_REMINDER_TIMES.map((value, i) => ({ value, label: MOOD_LABELS[i] })),
		aliases: words(aliases.hatask, 'hatask mood reminder time'),
	}),
	setting<boolean>({
		key: 'htUtage', page: hataPage, label: i18n.ts._hata._hatask._ranking.showAchievementNotice, kind: 'switch', origin: 'hataskey',
		store: hataskValue('showRankingAchievementNotice', true),
		aliases: words(aliases.hatask, 'hatask ranking utage achievement'),
	}),
	setting({
		key: 'htTest', page: hataPage, label: i18n.ts._notification.sendTestNotification, kind: 'action', store: null, origin: 'hataskey',
		aliases: words(aliases.hatask, 'hatask test notification'),
		run: once(sendHataskTest),
	}),
];

const QUAKE_LEVELS = [
	{ value: 30, label: quakeCopy.s3 },
	{ value: 40, label: quakeCopy.s4 },
	{ value: 45, label: quakeCopy.s5l },
	{ value: 50, label: quakeCopy.s5h },
	{ value: 55, label: quakeCopy.s6l },
	{ value: 60, label: quakeCopy.s6h },
	{ value: 70, label: quakeCopy.s7 },
];

const quakeOn = (): boolean => quakeNotifyStore.get();

const quakes: SettingDef[] = [
	setting<boolean>({
		key: 'eqNotify', page: hataPage, label: quakeCopy.notify, kind: 'switch', origin: 'hataskey',
		store: quakeNotifyStore,
		aliases: words(aliases.quake, 'earthquake tsunami notification'),
	}),
	setting<string>({
		key: 'eqMode', page: hataPage, label: quakeCopy.mode, kind: 'segment', origin: 'hataskey',
		store: quakeModeStore,
		options: [
			{ value: 'intensity', label: quakeCopy.modeIntensity },
			{ value: 'pref', label: quakeCopy.modePref },
		],
		// 都道府県は、この端末に保存した物を読むだけ。「Hataskeyアプリ › 地震情報と天気」か地震ビューアの設定で選ぶ
		locked: value => value === 'pref' && !earthquakePref.value ? quakeCopy.needPref : null,
		enabled: quakeOn,
		aliases: words(aliases.quake, 'earthquake prefecture residence'),
	}),
	setting<number>({
		key: 'eqMin', page: hataPage, label: quakeCopy.min, kind: 'select', origin: 'hataskey',
		store: quakeMinStore, options: QUAKE_LEVELS,
		enabled: quakeOn,
		aliases: words(aliases.quake, 'earthquake intensity threshold'),
	}),
	// 居住地モードでは、都道府県がサーバーに送られる。送る内容を、選ぶ前に読めるようにする
	setting({
		key: 'eqPrivacy', page: hataPage, label: quakeCopy.privacyLabel, kind: 'action', store: null, origin: 'hataskey',
		when: () => quakeNotifyStore.get() && quakeModeStore.get() === 'pref',
		aliases: words(aliases.quake, 'earthquake prefecture privacy'),
		run: async () => {
			await os.alert({ type: 'info', title: quakeCopy.privacyLabel, text: quakeCopy.privacy });
		},
	}),
];

const mascotOn = (): boolean => mascotNotifyStore.get();

const mascots: SettingDef[] = [
	setting<boolean>({
		key: 'msNotify', page: hataPage, label: i18n.ts._hata._mascotSettings.tellNotifications, kind: 'switch', origin: 'hataskey',
		store: mascotNotifyStore, when: mascotNotRefused,
		aliases: words(aliases.mascot, 'mascot notification'),
	}),
	setting<boolean>({
		key: 'msReplaceToast', page: hataPage, label: i18n.ts._hata._mascotSettings.suppressStandardToast, kind: 'switch', origin: 'hataskey',
		help: helpOf('msReplaceToast'),
		store: mascotReplaceStore, when: mascotNotRefused, enabled: mascotOn,
		aliases: words(aliases.mascot, 'mascot replace standard toast'),
	}),
];

/** 外部アカウントを連携して、利用している間だけ */
const externalUsable = (): boolean => {
	const { r } = prefer;
	return r['external.token'].value != null && r['external.userId'].value != null && r['external.enabled'].value === true;
};

const externals: SettingDef[] = [
	setting<boolean>({
		key: 'extToast', page: hataPage, label: copy._items.extToast, kind: 'switch', origin: 'hataskey',
		// 保存先は「出さない」の向き。オンで出す。切ると、外部の通知を受ける接続も止まる
		store: prefNot('external.disableNotificationToast'), when: externalUsable,
		applied: () => {
			void import('@/utility/external-notification-stream.js').then(module => module.restartExternalNotificationStream());
		},
		aliases: words(aliases.external, 'external account popup toast'),
	}),
	setting<boolean>({
		key: 'ccNotify', page: hataPage, label: i18n.ts._hata._concrnt._settings.showNotifications, kind: 'switch', origin: 'hataskey',
		store: concrntNotifyStore, when: concrntLinked,
		aliases: words(aliases.concrnt, 'concrnt notification'),
	}),
	setting<boolean>({
		key: 'ccToast', page: hataPage, label: i18n.ts._hata._concrnt._settings.popup, kind: 'switch', origin: 'hataskey',
		store: concrntToastStore, when: concrntLinked, enabled: () => concrntNotifyStore.get(),
		aliases: words(aliases.concrnt, 'concrnt popup toast'),
	}),
];
// #endregion

export const notifyDefs: readonly SettingDef[] = [...receive, ...actions, ...display, ...notices, ...push, ...sound, ...hatasks, ...quakes, ...mascots, ...externals];
