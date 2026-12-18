/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { asyncStore } from './async-store.js';
import { accountObject, accountSet } from './object-store.js';
import { account } from './server-stores.js';
import { pref } from './stores.js';
import type { ObjectStore } from './object-store.js';
import type { SettingStore } from './types.js';
import type { SoundStore } from '@/preferences/def.js';
import { usePushSubscription } from '@/utility/push-subscription.js';

// 通知の受信設定（notificationRecieveConfig）の、種類ごとの保存先。
// 全体を 1 つの保存先で持つので、続けて 2 つの種類を変えても、前の変更を古い全体で消さない

/** 通知を受け取る相手。list は、そのリストのメンバーだけ */
export type NotificationRecieve =
	| { type: 'all' | 'following' | 'follower' | 'mutualFollow' | 'followingOrFollower' | 'never' }
	| { type: 'list'; userListId: string };

type ReceiveConfig = Record<string, NotificationRecieve>;

const ALL: NotificationRecieve = { type: 'all' };
const NEVER: NotificationRecieve = { type: 'never' };

// i/update の型には、autoRenoteStopped・login・createToken・earthquake・addedToPrivateChannel・removedFromPrivateChannel の鍵が無い。
// サーバーは受け取って保存するので（今の画面も送っている）、型の穴はここで 1 回だけ広げる
const config = accountObject('notificationRecieveConfig') as unknown as ObjectStore<ReceiveConfig>;

/** 1 つの種類の、受け取る相手 */
export function receiveWhom(type: string): SettingStore<NotificationRecieve> {
	return config.field(type, ALL);
}

/** 1 つの種類の、受け取る（all）か受け取らない（never）か。ほかの相手が入っていても、受け取る側に数える */
export function receiveSwitch(type: string): SettingStore<boolean> {
	const inner = receiveWhom(type);
	const self: SettingStore<boolean> = {
		get: () => inner.get().type !== 'never',
		set: on => inner.set(on ? ALL : NEVER),
		reset: () => self.set(self.initial()),
		initial: () => inner.initial().type !== 'never',
		snapshot: () => inner.snapshot(),
		showSaved: () => inner.showSaved?.(),
		prefKeys: [],
	};
	return self;
}

// #region プッシュ通知。この端末の購読と、サーバーにある登録
let pushState: ReturnType<typeof usePushSubscription> | null = null;

/** この端末の購読。使うときに初めて、今の状態を調べはじめる */
export function pushSubscription(): ReturnType<typeof usePushSubscription> {
	return pushState ??= usePushSubscription();
}

/** 購読の状態を調べ直せるように、覚えた状態を捨てる（試しと、アカウントの切り替え用） */
export function forgetPushSubscription(): void {
	pushState = null;
}

/** この端末でプッシュ通知を受け取るか。オンにするとブラウザが許可を聞き、断られたら reject する */
export const pushStore = asyncStore<boolean>({
	load: async () => {
		const push = pushSubscription();
		await push.ready;
		return push.registered.value != null;
	},
	read: () => pushSubscription().registered.value != null,
	write: async on => {
		const push = pushSubscription();
		if (on) await push.subscribe();
		else await push.unsubscribe();
	},
	initial: false,
});

/** 既読になった通知を、この端末のプッシュから消すか。購読ごとの値で、既定はオフ */
export const pushClearStore = asyncStore<boolean>({
	load: async () => {
		const push = pushSubscription();
		await push.ready;
		return push.registered.value?.sendReadMessage ?? false;
	},
	read: () => pushSubscription().registered.value?.sendReadMessage ?? false,
	write: on => pushSubscription().setSendReadMessage(on),
	initial: false,
	defaultValue: false,
});
// #endregion

// #region メール通知。保存だけで、送る処理とロールでの使えるかどうかは別の設計
/** サーバーの既定（メールで受け取る種類） */
const MAIL_DEFAULT = ['follow', 'receiveFollowRequest', 'groupInvited'] as const;
const mailTypes = accountSet('emailNotificationTypes', MAIL_DEFAULT);

/** 1 つの種類を、メールで受け取るか */
export function mailType(type: (typeof MAIL_DEFAULT)[number] | 'mention' | 'reply' | 'quote'): SettingStore<boolean> {
	return mailTypes.has(type);
}

/** サーバーからのお知らせをメールで受け取るか。既定はオン */
export function mailNews(): SettingStore<boolean> {
	const inner = account('receiveAnnouncementEmail', true) as SettingStore<boolean>;
	const self: SettingStore<boolean> = {
		...inner,
		reset: () => inner.set(true),
		initial: () => true,
	};
	return self;
}
// #endregion

// #region サウンド。1 つの音の pref（種類と音量が同居）を、種類の項目と音量の項目が分けて書く
/** 音の名前と、その pref の鍵 */
export const SOUNDS = [
	{ name: 'notification', key: 'sound.on.notification', sfx: 'notification', snd: 'snd_notification', svol: 'svol_notification', icon: 'ti ti-bell' },
	{ name: 'reaction', key: 'sound.on.reaction', sfx: 'reaction', snd: 'snd_reaction', svol: 'svol_reaction', icon: 'ti ti-mood-happy' },
	{ name: 'chat', key: 'sound.on.chatMessage', sfx: 'chatMessage', snd: 'snd_chat', svol: 'svol_chat', icon: 'ti ti-messages' },
	{ name: 'note', key: 'sound.on.note', sfx: 'note', snd: 'snd_note', svol: 'svol_note', icon: 'ti ti-home' },
	{ name: 'noteMy', key: 'sound.on.noteMy', sfx: 'noteMy', snd: 'snd_noteMy', svol: 'svol_noteMy', icon: 'ti ti-pencil' },
	{ name: 'scheduled', key: 'sound.on.noteSchedulePost', sfx: 'noteSchedulePost', snd: 'snd_scheduled', svol: 'svol_scheduled', icon: 'ti ti-calendar-time' },
	{ name: 'edited', key: 'sound.on.noteEdited', sfx: 'noteEdited', snd: 'snd_edited', svol: 'svol_edited', icon: 'ti ti-edit' },
] as const;

type SoundPrefKey = (typeof SOUNDS)[number]['key'];

/** 音の種類（なし・ドライブの音声・同梱の音）。書くときは、今の音量を残す。prefKeys は、この項目だけが持つ */
export function soundType(key: SoundPrefKey): SettingStore<SoundStore> {
	const inner = pref(key) as SettingStore<SoundStore>;
	const self: SettingStore<SoundStore> = {
		...inner,
		set: next => inner.set({ ...next, volume: inner.get().volume }),
		reset: () => self.set(inner.initial()),
	};
	return self;
}

/** 音量（0〜1）。書くときは、今の種類を残す */
export function soundVolume(key: SoundPrefKey): SettingStore<number> {
	const inner = pref(key) as SettingStore<SoundStore>;
	const self: SettingStore<number> = {
		get: () => inner.get().volume,
		set: volume => inner.set({ ...inner.get(), volume }),
		reset: () => self.set(self.initial()),
		initial: () => inner.initial().volume,
		snapshot: () => inner.snapshot(),
		prefKeys: [],
	};
	return self;
}
// #endregion
