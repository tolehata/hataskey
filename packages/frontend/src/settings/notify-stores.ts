/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef } from 'vue';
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
import { $i } from '@/i.js';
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
let quakeQueue: Promise<unknown> = Promise.resolve();

/** 地震の通知設定と都道府県の送信を直列化する（送信中の切り替えで古い値が残らないように） */
function enqueueQuake<T>(run: () => Promise<T>): Promise<T> {
	const result = quakeQueue.then(run, run);
	quakeQueue = result.catch(() => {});
	return result;
}

function toQuake(value: { enabled: boolean; mode: string; threshold: number }): Quake {
	return { enabled: value.enabled, mode: value.mode === 'pref' ? 'pref' : 'intensity', threshold: value.threshold };
}

// オフラインで選んだ地域をほかのアカウントの通知先にしない。
const pendingQuakeKey = () => 'hataPendingQuakePref:' + $i?.id;

async function sendQuakePref(value: string): Promise<void> {
	if (quake.value.enabled && quake.value.mode === 'pref') {
		quake.value = toQuake(await misskeyApi('hata/earthquake/notification-settings-update', value ? { pref: value } : { mode: 'intensity', pref: null }));
	}
}

function loadQuake(): Promise<void> {
	quakeLoading ??= enqueueQuake(async () => {
		const value = await misskeyApi('hata/earthquake/notification-settings', {});
		quake.value = toQuake(value);
		const key = pendingQuakeKey();
		const pending = window.localStorage.getItem(key);
		if (pending != null && pending === earthquakePref.value) await sendQuakePref(pending);
		if (pending != null && pending === window.localStorage.getItem(key)) window.localStorage.removeItem(key);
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
		write: value => enqueueQuake(async () => {
			quake.value = toQuake(await misskeyApi('hata/earthquake/notification-settings-update', quakeParams(key, value)));
		}),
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
		if (!quakeNotifyStore.loaded.value) {
			try {
				await quakeNotifyStore.load();
			} catch {
				setEarthquakePref(value);
				window.localStorage.setItem(pendingQuakeKey(), value);
				return;
			}
		}
		await enqueueQuake(async () => {
			await sendQuakePref(value);
			setEarthquakePref(value);
			window.localStorage.removeItem(pendingQuakeKey());
		});
	},
});

/** 地震ビューアが情報を取得する間隔（秒）。この端末だけに残す */
export const quakePollStore = local<number>({ read: () => earthquakePollSec.value, write: setEarthquakePollSec, initial: 10 });
// #endregion

// #region マスコット。表示の設定は registry の ['client','hataMascot'] の displaySettings（1 つのオブジェクト）を、保存できてから画面にも入れる
// 名前の表示と同意は、サーバーのマスコットのデータ（hata/mascot/get）にある
type MascotSettings = MascotStore.MascotDisplaySettings;
type MascotKey = Exclude<keyof MascotSettings, 'floatingX' | 'floatingY'>;

const mascotModule = shallowRef<typeof MascotStore | null>(null);
const mascotShared = shallowRef<Partial<MascotSettings>>({});
let mascotQueue: Promise<unknown> = Promise.resolve();
let mascotReading: Promise<void> | null = null;

/** 表示の設定をサーバーから読む。いくつもの項目が同時に読んでも 1 回 */
function readMascotShared(): Promise<void> {
	mascotReading ??= (async () => {
		const module = await import('@/utility/mascot-store.js');
		mascotModule.value = module;
		mascotShared.value = await module.readSharedMascotDisplaySettings();
	})().finally(() => { mascotReading = null; });
	return mascotReading;
}

function mascotRead<K extends MascotKey>(key: K, initial: MascotSettings[K]): MascotSettings[K] {
	return (mascotShared.value[key] ?? mascotModule.value?.defaultDisplaySettings[key] ?? initial) as MascotSettings[K];
}

/** 別の鍵の保存と重ならないよう、列で順に。送る直前にサーバーの全体を読み直して、ほかの鍵を消さない */
function writeMascot(patch: Partial<MascotSettings>): Promise<void> {
	const run = async () => {
		const module = mascotModule.value ?? await import('@/utility/mascot-store.js');
		const shared = await module.readSharedMascotDisplaySettings();
		await module.saveDisplaySettingsOrThrow({ ...module.displaySettings.value, ...shared, ...patch });
		mascotShared.value = { ...shared, ...patch };
	};
	const result = mascotQueue.then(run, run);
	mascotQueue = result.catch(() => {});
	return result;
}

/** 表示の設定の値。write は送る鍵と値を返す（null なら送らない） */
function mascotSetting<T>(o: { read: () => T; write: (value: T) => Partial<MascotSettings> | null; initial: T; onLoad?: () => void }): AsyncStore<T> {
	return asyncStore<T>({
		load: async () => {
			await readMascotShared();
			o.onLoad?.();
			return o.read();
		},
		read: o.read,
		write: async value => {
			const patch = o.write(value);
			if (patch != null) await writeMascot(patch);
		},
		initial: o.initial,
		defaultValue: o.initial,
	});
}

function mascotValue<K extends MascotKey>(key: K, initial: MascotSettings[K], normalize: (value: MascotSettings[K]) => MascotSettings[K] = value => value): AsyncStore<MascotSettings[K]> {
	return mascotSetting<MascotSettings[K]>({
		read: () => mascotRead(key, initial),
		write: value => ({ [key]: normalize(value) }),
		initial,
	});
}

/** 範囲の外は端に。整数だけの値は丸める。数でなければ fallback（マスコットの設定の画面と同じ） */
const clampNumber = (min: number, max: number, fallback: number, round = false) => (value: number): number =>
	Number.isFinite(value) ? Math.min(max, Math.max(min, round ? Math.round(value) : value)) : fallback;
const colorOr = (fallback: string) => (value: string): string => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

export type MascotDevice = 'pc' | 'sp';

/** PC とスマートフォンの 2 つの鍵を、1 つの選んだ端末の並びとして読み書きする */
function mascotDevices(desktop: MascotKey, mobile: MascotKey, initial: MascotDevice[]): AsyncStore<MascotDevice[]> {
	const on = (key: MascotKey, fallback: boolean) => mascotRead(key, fallback as never) === true;
	return mascotSetting<MascotDevice[]>({
		read: () => [
			...on(desktop, initial.includes('pc')) ? ['pc' as const] : [],
			...on(mobile, initial.includes('sp')) ? ['sp' as const] : [],
		],
		write: value => ({ [desktop]: value.includes('pc'), [mobile]: value.includes('sp') }),
		initial,
	});
}

export const mascotNotifyStore = mascotValue('tellNotifications', true);
export const mascotReplaceStore = mascotValue('suppressStandardToast', true);
export const mascotBirthdayStore = mascotValue('tellBirthday', true);
export const mascotRandomStore = mascotValue('tellRandomPhrases', true);
export const mascotUnreadStore = mascotValue('tellUnreadOnLogin', true);
export const mascotHataskStore = mascotValue('tellHataskNotifications', true);
export const mascotFaceStore = mascotValue('notifyDurationSec', 3, clampNumber(1, 60, 3, true));
export const mascotMinStore = mascotValue('idleMinSec', 5, clampNumber(5, 1800, 5, true));
export const mascotMaxStore = mascotValue('idleMaxSec', 12, clampNumber(5, 1800, 12, true));
export const mascotDimStore = mascotValue('floatingBackdropOpacity', 0.25, clampNumber(0, 1, 0.25));
export const mascotDimColorStore = mascotValue('floatingBackdropColor', '#000000', colorOr('#000000'));
export const mascotLineStore = mascotValue('floatingOutlineWidth', 0, clampNumber(0, 6, 0));
export const mascotLineColorStore = mascotValue('floatingOutlineColor', '#ffffff', colorOr('#ffffff'));
export const mascotBackStore = mascotValue('eyeReturnSec', 3, clampNumber(1, 30, 3, true));
export const mascotAtStore = mascotDevices('floatingEnabledDesktop', 'floatingEnabledMobile', ['pc']);
export const mascotEyeAtStore = mascotDevices('eyeFollowDesktop', 'eyeFollowMobile', ['pc', 'sp']);
export const mascotDecoAtStore = mascotDevices('postFormDecoDesktop', 'postFormDecoMobile', ['pc']);

/** セリフの頻度の組（マスコットの設定の画面と同じ。秒） */
export const MASCOT_IDLE_PRESETS = { often: [3, 8], normal: [5, 12], rare: [30, 90] } as const;
export type MascotFrequency = keyof typeof MASCOT_IDLE_PRESETS | 'custom';
/** 「カスタム」を選んだか。既定の組と同じ値でも、最短と最長の欄を出したままにする。ページを開き直したら値で決め直す */
const idleCustom = ref(false);
export const mascotFrequencyStore = mascotSetting<MascotFrequency>({
	read: () => {
		if (idleCustom.value) return 'custom';
		const min = mascotRead('idleMinSec', 5);
		const max = mascotRead('idleMaxSec', 12);
		const found = (Object.keys(MASCOT_IDLE_PRESETS) as (keyof typeof MASCOT_IDLE_PRESETS)[]).find(id => MASCOT_IDLE_PRESETS[id][0] === min && MASCOT_IDLE_PRESETS[id][1] === max);
		return found ?? 'custom';
	},
	write: value => {
		idleCustom.value = value === 'custom';
		if (value === 'custom') return null;
		const [idleMinSec, idleMaxSec] = MASCOT_IDLE_PRESETS[value];
		return { idleMinSec, idleMaxSec };
	},
	initial: 'normal',
	onLoad: () => { idleCustom.value = false; },
});

/** サーバーのマスコットのデータ。読むまでは null */
type MascotServer = { consented: boolean; data: Record<string, unknown> };
export const mascotServer = shallowRef<MascotServer | null>(null);

async function readMascotServer(): Promise<MascotServer> {
	const res = await misskeyApi('hata/mascot/get', {}) as { consented?: boolean; data?: Record<string, unknown> | null };
	return { consented: res.consented === true, data: res.data ?? {} };
}

/** 使っているキャラクター。activeCharacterId が無ければ先頭（マスコットの設定の画面と同じ） */
export function activeMascotCharacter(): Record<string, unknown> | null {
	const data = mascotServer.value?.data;
	const characters = Array.isArray(data?.characters) ? data.characters as Record<string, unknown>[] : [];
	return characters.find(c => c.id === data?.activeCharacterId) ?? characters[0] ?? null;
}

// hata/mascot/update の minInterval（1 秒）に当たらないよう、少し余裕を持って間隔を空け、待機中の変更は最新値にまとめる
const MASCOT_NAME_MIN_INTERVAL_MS = 1100;
let lastMascotNameUpdateAt = -Infinity;
let pendingMascotName: boolean | null = null;
let mascotNameTimer: number | null = null;
let mascotNameInFlight: Promise<void> | null = null;
let mascotNameWaiters: { resolve: () => void; reject: (err: unknown) => void }[] = [];

async function flushMascotName(): Promise<void> {
	mascotNameTimer = null;
	if (pendingMascotName == null || mascotNameInFlight != null) return;
	const target = pendingMascotName;
	const waiters = mascotNameWaiters;
	pendingMascotName = null;
	mascotNameWaiters = [];

	const run = (async () => {
		try {
			const latest = await readMascotServer();
			if (latest.data.showName !== target) {
				await misskeyApi('hata/mascot/update', {
					characters: latest.data.characters ?? [],
					activeCharacterId: latest.data.activeCharacterId ?? null,
					showName: target,
				} as never);
				lastMascotNameUpdateAt = Date.now();
				mascotServer.value = { ...latest, data: { ...latest.data, showName: target } };
				void import('@/utility/mascot-store.js').then(module => module.loadMascot(true));
			} else {
				mascotServer.value = latest;
			}
			for (const w of waiters) w.resolve();
		} catch (err) {
			for (const w of waiters) w.reject(err);
		}
	})().finally(() => {
		mascotNameInFlight = null;
		if (pendingMascotName != null) scheduleMascotNameFlush();
	});
	mascotNameInFlight = run;
	await run;
}

function scheduleMascotNameFlush(): void {
	if (mascotNameTimer != null || mascotNameInFlight != null) return;
	const elapsed = Date.now() - lastMascotNameUpdateAt;
	const wait = elapsed >= 0 && elapsed < MASCOT_NAME_MIN_INTERVAL_MS ? MASCOT_NAME_MIN_INTERVAL_MS - elapsed : 0;
	if (wait === 0) {
		void flushMascotName();
		return;
	}
	mascotNameTimer = window.setTimeout(() => { void flushMascotName(); }, wait);
}

/**
 * 名前の表示。hata/mascot/update は characters を省くと使うキャラクターが先頭に戻るので、送る直前に全体を読み直し、
 * キャラクターと使っているキャラクターはそのまま返して showName だけを変える。読み直せなければ送らない。
 * 1 秒以内に続けて押したときは、最小間隔を空けて最新値 1 回だけ送る。
 */
export const mascotNameStore: AsyncStore<boolean> = asyncStore<boolean>({
	load: async () => {
		mascotServer.value = await readMascotServer();
		return mascotServer.value.data.showName === true;
	},
	read: () => mascotServer.value?.data.showName === true,
	write: value => new Promise<void>((resolve, reject) => {
		pendingMascotName = value;
		mascotNameWaiters.push({ resolve, reject });
		scheduleMascotNameFlush();
	}),
	initial: false,
	defaultValue: false,
});

/** マスコットのページの項目をまとめて読む */
export async function loadMascotSettings(): Promise<void> {
	const stores = [
		mascotNameStore, mascotNotifyStore, mascotReplaceStore, mascotBirthdayStore, mascotRandomStore, mascotUnreadStore, mascotHataskStore,
		mascotFaceStore, mascotMinStore, mascotMaxStore, mascotDimStore, mascotDimColorStore, mascotLineStore, mascotLineColorStore, mascotBackStore,
		mascotAtStore, mascotEyeAtStore, mascotDecoAtStore, mascotFrequencyStore,
	];
	const results = await Promise.allSettled(stores.map(store => store.load()));
	const failed = results.find(result => result.status === 'rejected');
	if (failed != null) throw (failed as PromiseRejectedResult).reason;
}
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
