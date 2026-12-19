/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import { asyncStore } from './async-store.js';
import { local, serverStore } from './server-stores.js';
import { accountObject, accountSet, registryObject } from './object-store.js';
import { pref } from './stores.js';
import type { AsyncStore } from './async-store.js';
import type { ObjectStore } from './object-store.js';
import type { SettingStore } from './types.js';
import type { SoundStore } from '@/preferences/def.js';
import type * as MascotStore from '@/utility/mascot-store.js';
import type * as ConcrntRuntime from '@/utility/concrnt/runtime.js';
import { createHataskMoodReminderPatch, HATASK_MOOD_REMINDER_TIMES } from '@/utility/hatask-mood-reminder.js';
import type { EmailNotificationType } from '@/utility/email-notification-policy.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { readHataskExportReminderOff, setHataskExportReminderOff } from '@/utility/hatask-export-reminder.js';
import { usePushSubscription } from '@/utility/push-subscription.js';
import { earthquakePollSec, earthquakePref, setEarthquakePollSec, setEarthquakePref } from '@/utility/hatasaba-device-prefs.js';
import { isSame } from './same.js';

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

// #region メール通知。サーバーの既定はすべて受け取らない（値はサーバーから読む）
/** サーバーの既定（メールで受け取る種類） */
const MAIL_DEFAULT: readonly EmailNotificationType[] = [];
const mailTypes = accountSet('emailNotificationTypes', MAIL_DEFAULT);

/** 1 つの種類を、メールで受け取るか */
export function mailType(type: EmailNotificationType): SettingStore<boolean> {
	return mailTypes.has(type);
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

// #region Hatask の通知。registry の ['client','hatask'] の settings は Hatask 本体の設定と同じ 1 つの値なので、ほかの鍵は消さずに重ねて送る
type HataskSettings = Record<string, unknown>;

/** 時刻の基準の地域を記録する鍵。これらを変えたら、端末の地域がまだ記録されていなければ一緒に書く（createHataskMoodReminderPatch） */
const MOOD_KEYS = ['todoRemind', 'moodRemind', 'moodRemindTimes', 'moodRemindTimeZone'] as const;

const hataskSettings = registryObject<HataskSettings>(['client', 'hatask'], 'settings', {
	initial: {},
	beforeSave: (next, prev) => {
		const changed: HataskSettings = {};
		for (const key of MOOD_KEYS) {
			if (Object.hasOwn(next, key) && !isSame(next[key], prev[key])) changed[key] = next[key];
		}
		return { ...next, ...createHataskMoodReminderPatch(prev, changed) };
	},
});

/** 読み込むまでは押せない。開くたびに読み直す */
export const loadHataskSettings = (): Promise<void> => hataskSettings.load();

/** Hatask の設定の 1 つの値。鍵が無いときは fallback */
export function hataskValue<V>(key: string, fallback: V): SettingStore<V> {
	return hataskSettings.field(key, fallback) as unknown as SettingStore<V>;
}

/** Hatask の書き出しのリマインド。registry の別の鍵（exportReminder）の off を裏返して見せる。読めなければ押せず、既定で上書きしない */
export const hataskExportReminderStore = asyncStore<boolean>({
	load: async () => !await readHataskExportReminderOff(misskeyApi),
	write: on => setHataskExportReminderOff(misskeyApi, !on),
	initial: true,
	defaultValue: true,
});

/** Hatask の通知の、時刻の選択の初期値（保存の前に Hatask が見せる値と同じ。昼と寝る前） */
export const MOOD_TIMES_DEFAULT: readonly string[] = [HATASK_MOOD_REMINDER_TIMES[1], HATASK_MOOD_REMINDER_TIMES[3]];
// #endregion

// #region 地震・津波の通知。サーバーに 1 件ずつ持つ専用の API。変えた物だけ送る
export type QuakeMode = 'intensity' | 'pref';
type Quake = { enabled: boolean; mode: QuakeMode; threshold: number };

const QUAKE_DEFAULT: Quake = { enabled: false, mode: 'intensity', threshold: 40 };
const quake = shallowRef<Quake>(QUAKE_DEFAULT);
let quakeLoading: Promise<void> | null = null;

function toQuake(value: { enabled: boolean; mode: string; threshold: number }): Quake {
	return { enabled: value.enabled, mode: value.mode === 'pref' ? 'pref' : 'intensity', threshold: value.threshold };
}

function loadQuake(): Promise<void> {
	quakeLoading ??= misskeyApi('hata/earthquake/notification-settings', {}).then(value => {
		quake.value = toQuake(value);
	}).finally(() => { quakeLoading = null; });
	return quakeLoading;
}

/** 都道府県は、通知がオンで居住地モードのときだけサーバーに送られる（サーバーはそれ以外では消す）。端末の都道府県を読むだけで、書かない */
function quakeParams<K extends keyof Quake>(key: K, value: Quake[K]): { enabled?: boolean; mode?: QuakeMode; threshold?: number; pref?: string | null } {
	const next = { ...quake.value, [key]: value };
	const params: { enabled?: boolean; mode?: QuakeMode; threshold?: number; pref?: string | null } = { [key]: value };
	if (key !== 'threshold' && next.enabled && next.mode === 'pref') params.pref = earthquakePref.value || null;
	return params;
}

function quakeStore<K extends keyof Quake>(key: K): AsyncStore<Quake[K]> {
	return asyncStore<Quake[K]>({
		load: async () => {
			await loadQuake();
			return quake.value[key];
		},
		read: () => quake.value[key],
		write: async value => {
			quake.value = toQuake(await misskeyApi('hata/earthquake/notification-settings-update', quakeParams(key, value)));
		},
		initial: QUAKE_DEFAULT[key],
		defaultValue: QUAKE_DEFAULT[key],
	});
}

export const quakeNotifyStore = quakeStore('enabled');
export const quakeModeStore = quakeStore('mode');
export const quakeMinStore = quakeStore('threshold');

/**
 * お住まいの都道府県。この端末だけに残す（地震ビューアの設定と同じ）。
 * 居住地の条件で通知を受けている間は、変えた都道府県をサーバーにも送る。外したときは震度の条件に戻して送り、サーバーから都道府県を消す
 */
export const quakePrefStore: SettingStore<string> = serverStore<string>({
	read: () => earthquakePref.value,
	write: async value => {
		setEarthquakePref(value);
		if (!quakeNotifyStore.loaded.value || !quake.value.enabled || quake.value.mode !== 'pref') return;
		quake.value = toQuake(await misskeyApi('hata/earthquake/notification-settings-update', value ? { pref: value } : { mode: 'intensity', pref: null }));
	},
});

/** 地震ビューアが情報を取得する間隔（秒）。この端末だけに残す */
export const quakePollStore = local<number>({ read: () => earthquakePollSec.value, write: setEarthquakePollSec, initial: 10 });
// #endregion

// #region マスコットの通知。registry の ['client','hataMascot'] の displaySettings を、保存できてから画面にも入れる
type MascotKey = 'tellNotifications' | 'suppressStandardToast';

const mascotModule = shallowRef<typeof MascotStore | null>(null);
const mascotShared = shallowRef<Partial<MascotStore.MascotDisplaySettings>>({});
let mascotQueue: Promise<unknown> = Promise.resolve();

function mascotStore(key: MascotKey): AsyncStore<boolean> {
	return asyncStore<boolean>({
		load: async () => {
			const module = await import('@/utility/mascot-store.js');
			mascotModule.value = module;
			mascotShared.value = await module.readSharedMascotDisplaySettings();
			return (mascotShared.value[key] ?? module.defaultDisplaySettings[key]) as boolean;
		},
		read: () => (mascotShared.value[key] ?? mascotModule.value?.defaultDisplaySettings[key] ?? true) as boolean,
		// 別の鍵の保存と重ならないよう、列で順に。送る直前にサーバーの全体を読み直して、ほかの鍵を消さない
		write: value => {
			const run = async () => {
				const module = mascotModule.value ?? await import('@/utility/mascot-store.js');
				const shared = await module.readSharedMascotDisplaySettings();
				await module.saveDisplaySettingsOrThrow({ ...module.displaySettings.value, ...shared, [key]: value });
				mascotShared.value = { ...shared, [key]: value };
			};
			const result = mascotQueue.then(run, run);
			mascotQueue = result.catch(() => {});
			return result;
		},
		initial: true,
		defaultValue: true,
	});
}

export const mascotNotifyStore = mascotStore('tellNotifications');
export const mascotReplaceStore = mascotStore('suppressStandardToast');
// #endregion

// #region コンカレントの通知と利用。端末のストレージに持ち、接続中は変えられない
type ConcrntKey = 'enabled' | 'notifications' | 'popups';

const concrntModule = shallowRef<typeof ConcrntRuntime | null>(null);

/** コンカレントを連携しているか。読み込むまでは false */
export const concrntLinked = (): boolean => concrntModule.value?.concrntState.connection != null;

/** 接続の確認や設定の保存の途中か */
export const concrntBusy = (): boolean => concrntModule.value?.concrntState.busy === true;

function concrntStore(key: ConcrntKey): AsyncStore<boolean> {
	return asyncStore<boolean>({
		load: async () => {
			const module = await import('@/utility/concrnt/runtime.js');
			concrntModule.value = module;
			await module.initializeConcrnt();
			return module.concrntState.settings[key];
		},
		read: () => concrntModule.value?.concrntState.settings[key] ?? true,
		write: async value => {
			await (concrntModule.value ?? await import('@/utility/concrnt/runtime.js')).updateConcrntSettings({ [key]: value });
		},
		initial: true,
		defaultValue: true,
		busy: concrntBusy,
	});
}

export const concrntNotifyStore = concrntStore('notifications');
export const concrntToastStore = concrntStore('popups');
/** 連携を利用するか。オンにすると、コンカレントのサーバーに接続を確かめる（updateConcrntSettings） */
export const concrntOnStore = concrntStore('enabled');

/** コンカレントの連携を利用しているか。読み込むまでは false */
export const concrntEnabled = (): boolean => concrntLinked() && concrntModule.value?.concrntState.settings.enabled === true;
// #endregion
