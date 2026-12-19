/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { copy, createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物（サーバー・マスコット・コンカレント）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(async () => undefined), select: vi.fn(), confirm: vi.fn(), apiWithDialog: vi.fn(async () => undefined), toast: vi.fn() },
	api: vi.fn(),
	restartStream: vi.fn(),
	mascotRead: vi.fn(),
	mascotSave: vi.fn(),
	concrntUpdate: vi.fn(),
	concrntInit: vi.fn(async () => undefined),
	pushByPath: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { enableEmail: true } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, any>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: vi.fn((data: object) => { Object.assign($i!, data); }) };
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint === 'i/update'
		? (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params)
		: mocks.api(endpoint, params),
}));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: vi.fn() }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.pushByPath } }));
vi.mock('@/utility/external-notification-stream.js', () => ({ restartExternalNotificationStream: mocks.restartStream }));
vi.mock('@/utility/mascot-store.js', async () => {
	const { ref } = await import('vue');
	return {
		displaySettings: ref({ tellNotifications: true, suppressStandardToast: true, tellBirthday: true }),
		defaultDisplaySettings: { tellNotifications: true, suppressStandardToast: true },
		readSharedMascotDisplaySettings: mocks.mascotRead,
		saveDisplaySettingsOrThrow: mocks.mascotSave,
	};
});
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ busy: false, connection: null as object | null, settings: { notifications: true, popups: true } }),
		initializeConcrnt: mocks.concrntInit,
		updateConcrntSettings: mocks.concrntUpdate,
	};
});
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { isRevealOpen, isSettingShown, pageOf, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { whenReady } = await import('../async-store.js');
const { setEarthquakePref } = await import('@/utility/hatasaba-device-prefs.js');
const { getHataskDeviceTimeZone } = await import('@/utility/hatask-mood-reminder.js');
const { concrntState } = await import('@/utility/concrnt/runtime.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const fixture = createPreferFixture();
const server = createAccountServer();
holder.server = server;
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

/** registry と地震の通知設定の代役 */
const backend = {
	registry: undefined as Record<string, unknown> | undefined,
	registrySets: [] as Record<string, unknown>[],
	quake: { enabled: false, mode: 'intensity', threshold: 40, pref: null as string | null },
	quakeSent: [] as Record<string, unknown>[],
	failQuake: false,
};

function installApi(): void {
	mocks.api.mockImplementation(async (endpoint: string, params: Record<string, any>) => {
		switch (endpoint) {
			case 'i/registry/get':
				if (params.scope.join('/') !== 'client/hatask') throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
				if (backend.registry === undefined) throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
				return copy(backend.registry);
			case 'i/registry/set':
				backend.registry = copy(params.value);
				backend.registrySets.push(copy(params.value));
				return undefined;
			case 'hata/earthquake/notification-settings':
				if (backend.failQuake) throw new Error('offline');
				return { ...backend.quake };
			case 'hata/earthquake/notification-settings-update':
				backend.quakeSent.push(copy(params));
				backend.quake = { ...backend.quake, ...copy(params) };
				return { ...backend.quake };
			case 'notifications/test-notification':
				return undefined;
			default:
				throw new Error(`unexpected: ${endpoint}`);
		}
	});
}

beforeEach(async () => {
	vi.useFakeTimers();
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, copy({ id: 'me', username: 'hata', policies: {} }));
	server.reset({ id: 'me' });
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	backend.registry = { keep: 1 };
	backend.registrySets.length = 0;
	backend.quake = { enabled: false, mode: 'intensity', threshold: 40, pref: null };
	backend.quakeSent.length = 0;
	backend.failQuake = false;
	mocks.api.mockReset();
	installApi();
	mocks.mascotRead.mockReset();
	mocks.mascotRead.mockResolvedValue({ tellBirthday: false });
	mocks.mascotSave.mockReset();
	mocks.mascotSave.mockResolvedValue(undefined);
	mocks.concrntUpdate.mockReset();
	mocks.concrntUpdate.mockResolvedValue(undefined);
	mocks.restartStream.mockClear();
	mocks.os.toast.mockClear();
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.pushByPath.mockClear();
	concrntState.busy = false;
	concrntState.connection = null;
	concrntState.settings = { notifications: true, popups: true } as typeof concrntState.settings;
	setEarthquakePref('');
});
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(5000);
	vi.useRealTimers();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

/** 変えて、まとめ送りと列の送りを待つ */
async function change(key: string, value: unknown): Promise<void> {
	const saving = changer.change(def(key), value);
	await vi.advanceTimersByTimeAsync(900);
	await saving;
}

const valueOf = (key: string) => changer.valueOf(def(key));
const ready = (key: string) => whenReady(def(key)).enabled!();
const show = () => pageOf('notify/hata')!.onShown!();

// 保存先は読み込んだ状態を持ち続けるので、読む前の確かめは、どれかを読む前のこの組が先にする
describe('まだ読んでいないとき', () => {
	test('Hatask・地震・マスコット・コンカレントの値は、どれも押せない', () => {
		expect(['htTodo', 'htShared', 'htMood', 'htMoodTime', 'htUtage'].map(ready)).toEqual([false, false, false, false, false]);
		expect(['eqNotify', 'eqMode', 'eqMin'].map(ready)).toEqual([false, false, false]);
		expect(['msNotify', 'msReplaceToast'].map(ready)).toEqual([false, false]);
		expect(['ccNotify', 'ccToast'].map(ready)).toEqual([false, false]);
	});
});

describe('Hatask の通知', () => {
	test('読み込んだあとは、保存されている値を見せる。無い鍵は既定', async () => {
		backend.registry = { keep: 1, moodRemind: true };
		await show();
		expect(['htTodo', 'htShared', 'htMood', 'htUtage'].map(valueOf)).toEqual([false, true, true, true]);
		expect(valueOf('htMoodTime')).toEqual(['昼 12:00', '寝る前 23:00']);
		expect(ready('htTodo')).toBe(true);
	});

	test('ToDo の通知を初めてオンにすると、端末のタイムゾーンが記録される。2 回目は変わらない', async () => {
		await show();
		await change('htTodo', true);
		expect(backend.registry).toEqual({ keep: 1, todoRemind: true, moodRemindTimeZone: getHataskDeviceTimeZone() });
		backend.registry = { ...backend.registry, moodRemindTimeZone: 'Asia/Tokyo' };
		await show();
		await change('htTodo', false);
		await change('htTodo', true);
		expect(backend.registry).toEqual({ keep: 1, todoRemind: true, moodRemindTimeZone: 'Asia/Tokyo' });
	});

	test('続けて 2 つ変えても、Hatask 本体のほかの鍵は消えず、2 つとも保存される', async () => {
		await show();
		const a = changer.change(def('htShared'), false);
		const b = changer.change(def('htUtage'), false);
		await vi.advanceTimersByTimeAsync(900);
		await Promise.all([a, b]);
		expect(backend.registry).toMatchObject({ keep: 1, rsvpRemind: false, showRankingAchievementNotice: false });
	});

	test('記録のリマインドをオンにすると、時刻の既定が一緒に保存される。オフなら時刻の札は出ない', async () => {
		await show();
		expect(isRevealOpen('htMood')).toBe(false);
		await change('htMood', true);
		expect(isRevealOpen('htMood')).toBe(true);
		expect(backend.registry).toMatchObject({ moodRemind: true, moodRemindTimes: ['昼 12:00', '寝る前 23:00'] });
		await change('htMoodTime', ['朝 8:00', '夜 20:00']);
		expect(backend.registry).toMatchObject({ moodRemindTimes: ['朝 8:00', '夜 20:00'] });
		expect(def('htMoodTime').options!.map(o => o.value)).toEqual(['朝 8:00', '昼 12:00', '夜 20:00', '寝る前 23:00']);
	});

	test('保存できなかったら、値は戻り、失敗が知らされる', async () => {
		await show();
		mocks.api.mockImplementationOnce(async () => { throw new Error('offline'); });
		await change('htTodo', true);
		expect(valueOf('htTodo')).toBe(false);
		expect(changer.notice.value?.kind).toBe('failed');
	});

	test('読めなかったら知らせ、次に開いたときにもう一度読む', async () => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		backend.failQuake = true;
		await show();
		expect(mocks.os.toast).toHaveBeenCalledWith('Hataskey の通知の設定を読み込めませんでした');
		expect(ready('htTodo')).toBe(true);
		backend.failQuake = false;
		mocks.os.toast.mockClear();
		await show();
		expect(mocks.os.toast).not.toHaveBeenCalled();
		errors.mockRestore();
	});

	test('開くたびに読み直し、ほかで変えた値を見せる', async () => {
		await show();
		backend.registry = { keep: 1, todoRemind: true };
		await show();
		expect(valueOf('htTodo')).toBe(true);
	});

	test('連携アプリの通知を受け取らない設定のときだけ警告を出し、押すと受け取る通知のページを開く', async () => {
		expect(isSettingShown(def('htAppOff'))).toBe(false);
		await change('rcv_app', false);
		expect(isSettingShown(def('htAppOff'))).toBe(true);
		await def('htAppOff').run!();
		expect(mocks.pushByPath).toHaveBeenCalledWith('/settings/notify/receive');
	});

	test('テスト通知は同じ API で送り、結果を知らせる。続けて押しても 1 回', async () => {
		const first = def('htTest').run!();
		void def('htTest').run!();
		await first;
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'notifications/test-notification')).toHaveLength(1);
		expect(mocks.os.toast).toHaveBeenCalledWith('テスト通知を送信しました');
		mocks.api.mockImplementationOnce(async () => { throw new Error('x'); });
		await def('htTest').run!();
		expect(mocks.os.toast).toHaveBeenCalledWith('通知の送信に失敗しました');
	});
});

describe('地震・津波の通知', () => {
	test('読んだあとは、保存されている値を見せ、3 つとも押せる', async () => {
		backend.quake = { enabled: true, mode: 'intensity', threshold: 50, pref: null };
		await show();
		expect(['eqNotify', 'eqMode', 'eqMin'].map(key => valueOf(key))).toEqual([true, 'intensity', 50]);
		expect(['eqNotify', 'eqMode', 'eqMin'].map(ready)).toEqual([true, true, true]);
	});

	test('震度を変えると、送る引数は threshold だけ', async () => {
		await show();
		await change('eqMin', 55);
		expect(backend.quakeSent).toEqual([{ threshold: 55 }]);
		expect(valueOf('eqMin')).toBe(55);
	});

	test('モードと条件は、オンの間だけ押せる。オフなら、通知を切った引数だけを送る', async () => {
		await show();
		expect(def('eqMode').enabled!()).toBe(false);
		await change('eqNotify', true);
		expect(def('eqMode').enabled!()).toBe(true);
		await change('eqNotify', false);
		expect(backend.quakeSent).toEqual([{ enabled: true }, { enabled: false }]);
		expect(isRevealOpen('eqNotify')).toBe(false);
	});

	test('都道府県がこの端末に無ければ居住地は選べず、理由を出す。あれば選べて、都道府県も一緒に送る', async () => {
		await show();
		await change('eqNotify', true);
		expect(def('eqMode').locked!('pref')).toBe('「地震情報と天気」でお住まいの都道府県を選ぶと使えます');
		expect(def('eqMode').locked!('intensity')).toBeNull();
		setEarthquakePref('東京都');
		expect(def('eqMode').locked!('pref')).toBeNull();
		await change('eqMode', 'pref');
		expect(backend.quakeSent.at(-1)).toEqual({ mode: 'pref', pref: '東京都' });
		expect(isSettingShown(def('eqPrivacy'))).toBe(true);
		await def('eqPrivacy').run!();
		expect(mocks.os.alert).toHaveBeenCalledWith(expect.objectContaining({ title: 'お住まいの都道府県の取り扱い' }));
		// 端末の都道府県は、読むだけで書き換えない
		expect(window.localStorage.getItem('hataEarthquakePref')).toBe('東京都');
	});

	test('居住地のままオンにしたときは都道府県を送り、震度のモードに戻すと送らない', async () => {
		setEarthquakePref('大阪府');
		backend.quake = { enabled: false, mode: 'pref', threshold: 40, pref: null };
		await show();
		await change('eqNotify', true);
		expect(backend.quakeSent.at(-1)).toEqual({ enabled: true, pref: '大阪府' });
		await change('eqMode', 'intensity');
		expect(backend.quakeSent.at(-1)).toEqual({ mode: 'intensity' });
		expect(isSettingShown(def('eqPrivacy'))).toBe(false);
	});

	test('震度の選択肢は 7 つで、値はサーバーの許す 30〜70', () => {
		expect(def('eqMin').options!.map(o => o.value)).toEqual([30, 40, 45, 50, 55, 60, 70]);
	});
});

describe('マスコット', () => {
	test('マスコットを使えない人には、組が出ない', () => {
		expect(isSettingShown(def('msNotify'))).toBe(false);
		expect(isSettingShown(def('msReplaceToast'))).toBe(false);
		$i.policies.canUseMascot = true;
		expect(isSettingShown(def('msNotify'))).toBe(true);
	});

	test('変えると、送る直前に読み直したサーバーの全体に重ねて保存する。通知を伝えないなら、標準の通知を隠す札は押せない', async () => {
		$i.policies.canUseMascot = true;
		await show();
		expect(valueOf('msNotify')).toBe(true);
		await change('msNotify', false);
		expect(mocks.mascotSave).toHaveBeenCalledWith(expect.objectContaining({ tellBirthday: false, tellNotifications: false }));
		expect(valueOf('msNotify')).toBe(false);
		expect(def('msReplaceToast').enabled!()).toBe(false);
	});

	test('保存できなかったら、値は戻り、失敗が知らされる。続けて変えても、前の保存を待つ', async () => {
		$i.policies.canUseMascot = true;
		await show();
		mocks.mascotSave.mockRejectedValueOnce(new Error('offline'));
		await change('msNotify', false);
		expect(valueOf('msNotify')).toBe(true);
		expect(changer.notice.value?.kind).toBe('failed');
		// 2 つ続けて変えても、保存は重ならず順に送る
		let running = 0;
		let overlapped = false;
		mocks.mascotSave.mockImplementation(async () => {
			overlapped ||= ++running > 1;
			await new Promise(resolve => window.setTimeout(resolve, 50));
			running--;
		});
		const a = changer.change(def('msNotify'), false);
		const b = changer.change(def('msReplaceToast'), false);
		await vi.advanceTimersByTimeAsync(900);
		await Promise.all([a, b]);
		expect(mocks.mascotSave).toHaveBeenCalledTimes(3);
		expect(overlapped).toBe(false);
	});
});

describe('外部アカウントとコンカレント', () => {
	test('外部アカウントの通知は、連携して利用している間だけ出る。変えたら、通知の接続をつなぎ直す', async () => {
		expect(isSettingShown(def('extToast'))).toBe(false);
		await prefer.commit('external.token', 't');
		await prefer.commit('external.userId', 'u');
		expect(isSettingShown(def('extToast'))).toBe(false);
		await prefer.commit('external.enabled', true);
		expect(isSettingShown(def('extToast'))).toBe(true);
		expect(valueOf('extToast')).toBe(true);
		await change('extToast', false);
		expect(prefer.s['external.disableNotificationToast']).toBe(true);
		await vi.advanceTimersByTimeAsync(10);
		expect(mocks.restartStream).toHaveBeenCalled();
	});

	test('コンカレントは連携している間だけ出る。通知がオフならポップアップは押せない', async () => {
		await show();
		expect(isSettingShown(def('ccNotify'))).toBe(false);
		concrntState.connection = { ccid: 'c', ckid: 'k', domain: 'd' };
		expect(isSettingShown(def('ccNotify'))).toBe(true);
		expect(whenReady(def('ccToast')).enabled!()).toBe(true);
		await change('ccNotify', false);
		expect(mocks.concrntUpdate).toHaveBeenCalledWith({ notifications: false });
		concrntState.settings.notifications = false;
		expect(whenReady(def('ccToast')).enabled!()).toBe(false);
		await change('ccToast', false);
		expect(mocks.concrntUpdate).toHaveBeenCalledWith({ popups: false });
	});

	test('接続中の間は、2 つとも押せない', async () => {
		await show();
		concrntState.connection = { ccid: 'c', ckid: 'k', domain: 'd' };
		concrntState.busy = true;
		expect(ready('ccNotify')).toBe(false);
		expect(ready('ccToast')).toBe(false);
		concrntState.busy = false;
		expect(ready('ccNotify')).toBe(true);
	});
});
