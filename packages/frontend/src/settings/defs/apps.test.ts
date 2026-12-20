/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { copy, createPreferFixture } from '../test-fixtures.js';
import type { SettingDef } from '../types.js';

// 項目と保存先は本物を使い、外に出る物（サーバー・マスコット・コンカレント）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(async () => undefined), select: vi.fn(), confirm: vi.fn(), apiWithDialog: vi.fn(async () => undefined), toast: vi.fn(), popup: vi.fn() },
	api: vi.fn(),
	mascotRead: vi.fn(),
	mascotSave: vi.fn(),
	pushByPath: vi.fn(),
	loadMascot: vi.fn(async () => undefined),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { enableEmail: true } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, any>) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (endpoint: string, params: Record<string, unknown>) => mocks.api(endpoint, params) }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: vi.fn() }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.pushByPath } }));
vi.mock('@/utility/mascot-store.js', async () => {
	const { ref } = await import('vue');
	const defaults = {
		tellBirthday: true, tellNotifications: true, tellRandomPhrases: true, tellUnreadOnLogin: true, tellHataskNotifications: true,
		suppressStandardToast: true, notifyDurationSec: 3, floatingEnabledDesktop: true, floatingEnabledMobile: false, floatingX: -1, floatingY: -1,
		floatingBackdropOpacity: 0.25, floatingBackdropColor: '#000000', floatingFlip: false, floatingOpacity: 1, floatingMinimizeCorner: 'right',
		idleMinSec: 5, idleMaxSec: 12, floatingOutlineWidth: 0, floatingOutlineColor: '#ffffff', eyeFollowDesktop: true, eyeFollowMobile: true,
		eyeReturnSec: 3, postFormDecoDesktop: true, postFormDecoMobile: false,
	};
	return {
		displaySettings: ref({ ...defaults }),
		defaultDisplaySettings: defaults,
		readSharedMascotDisplaySettings: mocks.mascotRead,
		saveDisplaySettingsOrThrow: mocks.mascotSave,
		loadMascot: mocks.loadMascot,
	};
});
for (const name of ['HatadySubjectManager', 'HatadyExportDialog']) {
	vi.doMock(`@/components/${name}.vue`, () => ({ default: { name } }));
}
vi.mock('@/pages/MkMascotSettings.vue', () => ({ default: { name: 'MkMascotSettings' } }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ busy: false, connection: null, settings: { notifications: true, popups: true } }),
		initializeConcrnt: vi.fn(async () => undefined),
		updateConcrntSettings: vi.fn(async () => undefined),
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

const { isSettingShown, pageOf, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { whenReady } = await import('../async-store.js');
const { hataskValue, MOOD_TIMES_DEFAULT } = await import('../notify-stores.js');
const { getHataskDeviceTimeZone } = await import('@/utility/hatask-mood-reminder.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const fixture = createPreferFixture();
let changer: ReturnType<typeof createSettingChanger>;

/** registry の代役。scope と key ごとに持つ。fail に入れた key は読めない */
const backend = {
	registry: new Map<string, unknown>(),
	fail: new Set<string>(),
	quake: { enabled: false, mode: 'intensity', threshold: 40, pref: null } as Record<string, unknown>,
	quakeUpdates: [] as Record<string, unknown>[],
	/** マスコットの表示の設定（registry の displaySettings） */
	mascotDisplay: {} as Record<string, unknown>,
	/** hata/mascot/get が返す物。null なら読めない */
	mascot: null as { consented: boolean; data: Record<string, unknown> } | null,
	mascotUpdates: [] as Record<string, unknown>[],
};
const at = (scope: string[], key: string) => `${scope.join('/')}#${key}`;
const hatask = () => backend.registry.get('client/hatask#settings') as Record<string, unknown> | undefined;

function installApi(): void {
	mocks.api.mockImplementation(async (endpoint: string, params: Record<string, any>) => {
		switch (endpoint) {
			case 'i/registry/get': {
				const id = at(params.scope, params.key);
				if (backend.fail.has(params.key)) throw new Error('offline');
				if (!backend.registry.has(id)) throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
				return copy(backend.registry.get(id));
			}
			case 'i/registry/set':
				backend.registry.set(at(params.scope, params.key), copy(params.value));
				return undefined;
			case 'i/registry/remove':
				if (!backend.registry.delete(at(params.scope, params.key))) throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
				return undefined;
			case 'hata/earthquake/notification-settings':
				return copy(backend.quake);
			case 'hata/earthquake/notification-settings-update':
				backend.quakeUpdates.push(copy(params));
				Object.assign(backend.quake, params);
				return copy(backend.quake);
			case 'hata/mascot/get':
				if (backend.mascot == null) throw new Error('offline');
				return copy(backend.mascot);
			case 'hata/mascot/update':
				backend.mascotUpdates.push(copy(params));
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
	holder.prefer = await fixture.boot();
	changer = createSettingChanger();
	backend.registry.clear();
	backend.registry.set('client/hatask#settings', { keep: 1 });
	backend.fail.clear();
	backend.quake = { enabled: false, mode: 'intensity', threshold: 40, pref: null };
	backend.quakeUpdates = [];
	mocks.api.mockReset();
	installApi();
	backend.mascotDisplay = {};
	backend.mascot = { consented: true, data: { characters: [], activeCharacterId: null, showName: false } };
	backend.mascotUpdates = [];
	mocks.mascotRead.mockReset();
	mocks.mascotRead.mockImplementation(async () => copy(backend.mascotDisplay));
	mocks.mascotSave.mockReset();
	mocks.mascotSave.mockImplementation(async (value: Record<string, unknown>) => {
		const { floatingX: _x, floatingY: _y, ...shared } = value;
		backend.mascotDisplay = copy(shared);
	});
	mocks.loadMascot.mockClear();
	mocks.os.toast.mockClear();
	mocks.pushByPath.mockClear();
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
const show = (path = 'apps/hatask') => pageOf(path)!.onShown!();

// 保存先は読み込んだ状態を持ち続けるので、読む前の確かめは、どれかを読む前のこの組が先にする
describe('まだ読んでいないとき', () => {
	test('通知設定を読めない間も端末の地域を変え、復旧したら反映する', async () => {
		const { setEarthquakePref } = await import('@/utility/hatasaba-device-prefs.js');
		setEarthquakePref('東京都');
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'hata/earthquake/notification-settings') throw new Error('offline');
			throw new Error(`unexpected: ${endpoint}`);
		});
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await change('eqPref', '大阪府');
		expect(valueOf('eqPref')).toBe('大阪府');
		expect(backend.quakeUpdates).toEqual([]);
		error.mockRestore();
		installApi();
		backend.quake = { enabled: true, mode: 'pref', threshold: 40, pref: '東京都' };
		await (await import('../notify-stores.js')).quakeModeStore.load();
		expect(backend.quakeUpdates).toEqual([{ pref: '大阪府' }]);
		expect(window.localStorage.getItem('hataPendingQuakePref:me')).toBeNull();
		setEarthquakePref('');
	});

	test('未読み込みで都道府県を変えると、先に設定を読んでからサーバーに送る', async () => {
		const { setEarthquakePref } = await import('@/utility/hatasaba-device-prefs.js');
		setEarthquakePref('東京都');
		backend.quake = { enabled: true, mode: 'pref', threshold: 40, pref: '東京都' };
		await change('eqPref', '大阪府');
		expect(backend.quakeUpdates).toEqual([{ pref: '大阪府' }]);
		expect(valueOf('eqPref')).toBe('大阪府');
		setEarthquakePref('');
	});

	test('export reminder switch is disabled when unreadable', async () => {
		backend.fail.add('exportReminder');
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await show();
		expect(ready('htExportRemind')).toBe(false);
		expect(mocks.os.toast).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalled();
		// まだ書いていない
		expect(backend.registry.has('client/hatask#exportReminder')).toBe(false);
	});
});

describe('Hatask', () => {
	test('apps and notify rows share one store', async () => {
		await show();
		await change('moodReview', false);
		await change('htMood', true);
		await change('week', 'sun');
		expect(hatask()).toMatchObject({ keep: 1, moodReviewAfterSave: false, moodRemind: true, weekStart: 'sun' });
		expect(hataskValue('weekStart', 'mon').get()).toBe('sun');
		// 「通知とサウンド」のページで開き直しても、同じ値を読む
		await pageOf('notify/hata')!.onShown!();
		expect([valueOf('moodReview'), valueOf('htMood'), valueOf('week')]).toEqual([false, true, 'sun']);
	});

	test('読み込んだ値を見せる。無い鍵は既定で、週の始まりは月曜と日曜のほかは月曜', async () => {
		backend.registry.set('client/hatask#settings', { keep: 1, weekStart: 'tue', showMoodScores: false, animations: false });
		await show();
		expect(['week', 'moodReview', 'moodAvg', 'htAnim'].map(valueOf)).toEqual(['mon', true, false, false]);
		expect(def('week').options!.map(o => o.value)).toEqual(['mon', 'sun']);
		expect(ready('week')).toBe(true);
	});

	test('timezone action shows only when it differs', async () => {
		const device = getHataskDeviceTimeZone();
		const other = device === 'Pacific/Honolulu' ? 'Europe/Paris' : 'Pacific/Honolulu';
		backend.registry.set('client/hatask#settings', { keep: 1, moodRemindTimeZone: device });
		await show();
		expect(isSettingShown(def('htTz'))).toBe(false);
		backend.registry.set('client/hatask#settings', { keep: 1, moodRemindTimeZone: other });
		await show();
		expect(isSettingShown(def('htTz'))).toBe(true);
		await def('htTz').run!();
		await vi.advanceTimersByTimeAsync(900);
		// Hatask の設定と同じく、時刻をまだ選んでいなければ既定の時刻も一緒に書く
		expect(hatask()).toEqual({ keep: 1, moodRemindTimeZone: device, moodRemindTimes: [...MOOD_TIMES_DEFAULT] });
		expect(isSettingShown(def('htTz'))).toBe(false);
	});

	test('書き出しのリマインドは別の鍵。オンは off: false で、ほかの値は残す', async () => {
		backend.registry.set('client/hatask#exportReminder', { firstSeenAt: '2026-01-01T00:00:00.000Z', lastExportAt: null, snoozeUntil: null, off: true, lastShownOn: null });
		await show();
		expect(valueOf('htExportRemind')).toBe(false);
		expect(ready('htExportRemind')).toBe(true);
		await change('htExportRemind', true);
		expect(backend.registry.get('client/hatask#exportReminder')).toEqual({ firstSeenAt: '2026-01-01T00:00:00.000Z', lastExportAt: null, snoozeUntil: null, off: false, lastShownOn: null });
		// Hatask の設定には書かない
		expect(hatask()).toEqual({ keep: 1 });
	});
});

describe('HataGoes のホーム', () => {
	const home = () => backend.registry.get('client/hatagoes#homeV4') as Record<string, unknown> | undefined;
	const placement = [['calendar', 'quick', 'stats', 'frequent'], ['plan', 'rsvp', 'focus', 'widgets'], ['todo', 'feed', 'support'], ['login', 'feeling', 'flowers', 'quake', 'meal', 'reading'], ['notices', 'timeline']];
	const saved = { hidden: ['meal'], columns: ['today', 'plan', 'todo', 'kiroku', 'social'], placement, widgets: ['memo', 'digitalClock'], widgetData: { memo: { text: 'メモ' } }, darkSync: false };
	const homeDefs = async () => await import('./hatagoes-home.js');

	test('hiding a card keeps the placement', async () => {
		backend.registry.set('client/hatagoes#homeV4', copy(saved));
		const { hatagoesHomeCardDefs, loadHatagoesHome } = await homeDefs();
		await loadHatagoesHome();
		const feed = hatagoesHomeCardDefs.find(d => d.key === 'hgHome.feed')!;
		const meal = hatagoesHomeCardDefs.find(d => d.key === 'hgHome.meal')!;
		expect([changer.valueOf(feed), changer.valueOf(meal)]).toEqual([true, false]);
		const saving = changer.change(feed, false);
		await vi.advanceTimersByTimeAsync(900);
		await saving;
		expect(home()).toEqual({ ...saved, hidden: ['meal', 'feed'] });
		expect(hatagoesHomeCardDefs).toHaveLength(15);
	});

	test('1 つのカードの「元に戻す」は、ほかのカードの変更を戻さない', async () => {
		backend.registry.set('client/hatagoes#homeV4', copy(saved));
		const { hatagoesHomeCardDefs, loadHatagoesHome } = await homeDefs();
		await loadHatagoesHome();
		const feed = hatagoesHomeCardDefs.find(d => d.key === 'hgHome.feed')!;
		const plan = hatagoesHomeCardDefs.find(d => d.key === 'hgHome.plan')!;
		const put = async (def: SettingDef, value: boolean) => {
			const saving = changer.change(def, value);
			await vi.advanceTimersByTimeAsync(900);
			await saving;
		};
		const restoreFeed = feed.store!.snapshot();
		await put(feed, false);
		await put(plan, false);
		expect(home()?.hidden).toEqual(['meal', 'feed', 'plan']);
		await restoreFeed();
		expect(home()?.hidden).toEqual(['meal', 'plan']);
		expect(home()?.placement).toEqual(placement);
	});

	test('a third widget cannot be chosen', async () => {
		backend.registry.set('client/hatagoes#homeV4', copy(saved));
		const { hatagoesHomeWidgetsDef: def, loadHatagoesHome } = await homeDefs();
		await loadHatagoesHome();
		expect(def.locked!('rss')).toEqual(expect.any(String));
		expect(def.locked!('memo')).toBeNull();
		const put = async (value: string[]) => {
			const saving = changer.change(def, value);
			await vi.advanceTimersByTimeAsync(900);
			await saving;
		};
		await put(['digitalClock', 'memo', 'rss']);
		expect(home()?.widgets).toEqual(['memo', 'digitalClock']);
		// 外すと選べるようになり、残した物の並びは変えない
		await put(['memo']);
		expect(def.locked!('rss')).toBeNull();
		await put(['memo', 'rss']);
		expect(home()?.widgets).toEqual(['memo', 'rss']);
	});

	test('rearrange opens the HataGoes home on PC only', async () => {
		const { canRearrangeHatagoesHome, openHatagoesHomeEditor } = await homeDefs();
		const { takeHatagoesHomeEdit } = await import('@/utility/hatagoes-home-edit.js');
		const width = (value: number) => {
			Object.defineProperty(window, 'innerWidth', { value, configurable: true });
			window.dispatchEvent(new Event('resize'));
		};
		const router = { pushByPath: vi.fn() };
		width(600);
		expect(canRearrangeHatagoesHome()).toBe(false);
		await openHatagoesHomeEditor(router);
		expect(router.pushByPath).not.toHaveBeenCalled();
		expect(takeHatagoesHomeEdit()).toBe(false);
		width(1280);
		expect(canRearrangeHatagoesHome()).toBe(true);
		await openHatagoesHomeEditor(router);
		expect(router.pushByPath).toHaveBeenCalledWith('/hatagoes');
		// HataGoes が開いたときに 1 回だけ受け取る
		expect(takeHatagoesHomeEdit()).toBe(true);
		expect(takeHatagoesHomeEdit()).toBe(false);
	});
});

describe('HataGoes の＋メニューとナビゲーション', () => {
	const saved = (key: string) => backend.registry.get(`client/hatagoes#${key}`);
	const pinsDefs = async () => await import('./hatagoes-pins.js');
	const put = async (def: SettingDef, value: unknown) => {
		const saving = changer.change(def, value);
		await vi.advanceTimersByTimeAsync(900);
		await saving;
	};

	test('pin candidates follow the role', async () => {
		const { hatagoesScreensFor } = await import('@/utility/hatagoes-screens.js');
		const me = (policies: Record<string, unknown>) => ({ id: 'me', isAdmin: false, isModerator: false, policies }) as never;
		expect(hatagoesScreensFor(me({})).some(screen => screen.app === 'hatafeed')).toBe(false);
		expect(hatagoesScreensFor(me({ canAccessHataFeed: true })).some(screen => screen.app === 'hatafeed')).toBe(true);
		const { hatagoesPlusItems, hatagoesNavItems } = await pinsDefs();
		$i.policies = { canUseMascot: false };
		expect(hatagoesPlusItems().map(item => item.id)).not.toContain('hatask.mascot');
		expect(hatagoesNavItems().some(item => item.id.startsWith('hatafeed.'))).toBe(false);
		$i.policies = { canUseMascot: true, canAccessHataFeed: true };
		expect(hatagoesPlusItems().map(item => item.id)).toContain('hatask.mascot');
		expect(hatagoesNavItems().some(item => item.id.startsWith('hatafeed.'))).toBe(true);
	});

	test('the plus menu keeps up to eight', async () => {
		const { hatagoesPlusDef, hatagoesPlusItems, loadHatagoesPins } = await pinsDefs();
		$i.policies = { canUseMascot: true };
		await loadHatagoesPins();
		const all = hatagoesPlusItems().map(item => item.id);
		expect(all.length).toBeGreaterThan(8);
		await put(hatagoesPlusDef, all);
		expect(saved('appPins')).toEqual(all.slice(0, 8));
	});

	test('desktop pins fall back to phone pins until changed', async () => {
		backend.registry.set('client/hatagoes#hataskPins', ['hatask.today', 'hatask.mood', 'hatask.cal']);
		const { hatagoesHataskPinsDef: phone, hatagoesHataskDesktopPinsDef: desktop, loadHatagoesPins } = await pinsDefs();
		await loadHatagoesPins();
		expect(changer.valueOf(desktop)).toEqual(['hatask.today', 'hatask.mood', 'hatask.cal']);
		await put(phone, ['hatask.today', 'hatask.todo']);
		expect(changer.valueOf(desktop)).toEqual(['hatask.today', 'hatask.todo']);
		expect(backend.registry.has('client/hatagoes#hataskPinsDesktop')).toBe(false);
		await put(desktop, ['hatask.today', 'hatask.meal', 'hatask.todo']);
		expect(saved('hataskPinsDesktop')).toEqual(['hatask.today', 'hatask.meal', 'hatask.todo']);
		await put(phone, ['hatask.today', 'hatask.cal']);
		expect(changer.valueOf(desktop)).toEqual(['hatask.today', 'hatask.meal', 'hatask.todo']);
	});

	test('undoing the first desktop change goes back to the phone pins', async () => {
		backend.registry.set('client/hatagoes#hataskPins', ['hatask.today', 'hatask.mood']);
		const { hatagoesHataskDesktopPinsDef: desktop, loadHatagoesPins } = await pinsDefs();
		await loadHatagoesPins();
		// 「元に戻す」は、変える前の控えを戻す
		const restore = desktop.store!.snapshot();
		await put(desktop, ['hatask.today', 'hatask.cal']);
		expect(saved('hataskPinsDesktop')).toEqual(['hatask.today', 'hatask.cal']);
		await restore();
		// 空の並び（今日だけ）を書かず、まだ PC の並びを決めていない形に戻す。HataGoes はスマートフォンの並びを使う
		expect(backend.registry.has('client/hatagoes#hataskPinsDesktop')).toBe(false);
		expect(changer.valueOf(desktop)).toEqual(['hatask.today', 'hatask.mood']);
	});

	test('today stays first', async () => {
		const { hatagoesHataskPinsDef: phone, hatagoesHataskDesktopPinsDef: desktop, loadHatagoesPins } = await pinsDefs();
		await loadHatagoesPins();
		await put(phone, ['hatask.cal', 'hatask.today', 'hatask.todo']);
		expect(saved('hataskPins')).toEqual(['hatask.today', 'hatask.cal', 'hatask.todo']);
		await put(desktop, ['hatask.mood']);
		expect(saved('hataskPinsDesktop')).toEqual(['hatask.today', 'hatask.mood']);
		expect(desktop.store!.initial()).toEqual(expect.arrayContaining(['hatask.today']));
	});
});

describe('地震情報と天気', () => {
	test('changing the prefecture resends the home-area notification', async () => {
		const { setEarthquakePref } = await import('@/utility/hatasaba-device-prefs.js');
		setEarthquakePref('東京都');
		backend.quake = { enabled: true, mode: 'pref', threshold: 40, pref: '東京都' };
		await show('apps/quake');
		expect(valueOf('eqPref')).toBe('東京都');
		await change('eqPref', '大阪府');
		expect(backend.quakeUpdates).toEqual([{ pref: '大阪府' }]);
		// 外すと、震度の条件に戻して送る（サーバーは都道府県を消す）
		await change('eqPref', '');
		expect(backend.quakeUpdates.at(-1)).toEqual({ mode: 'intensity', pref: null });
		expect(valueOf('eqMode')).toBe('intensity');
		// 通知がオフなら、この端末に残すだけ
		backend.quake = { enabled: false, mode: 'pref', threshold: 40, pref: null };
		await show('apps/quake');
		await change('eqPref', '京都府');
		expect(backend.quakeUpdates).toHaveLength(2);
		expect(valueOf('eqPref')).toBe('京都府');
		expect(def('eqPref').options!.length).toBe(48);
		setEarthquakePref('');
	});

	test('poll interval keeps the product choices', async () => {
		const { earthquakePollSec } = await import('@/utility/hatasaba-device-prefs.js');
		expect(def('eqPoll').options!.map(o => o.value)).toEqual([10, 30, 60, 300, 600]);
		expect(def('eqPoll').store!.initial()).toBe(10);
		await change('eqPoll', 300);
		expect(earthquakePollSec.value).toBe(300);
		expect(valueOf('eqPoll')).toBe(300);
		await change('eqPoll', 10);
	});

	test('送信中に都道府県を変えると、前の送信のあとで最新を送る', async () => {
		const { setEarthquakePref } = await import('@/utility/hatasaba-device-prefs.js');
		setEarthquakePref('東京都');
		backend.quake = { enabled: false, mode: 'pref', threshold: 40, pref: '東京都' };
		await show('apps/quake');

		let releaseFirst!: () => void;
		const firstStarted = new Promise<void>(resolve => {
			mocks.api.mockImplementation(async (endpoint: string, params: Record<string, any>) => {
				if (endpoint === 'hata/earthquake/notification-settings') return copy(backend.quake);
				if (endpoint === 'hata/earthquake/notification-settings-update') {
					backend.quakeUpdates.push(copy(params));
					if (backend.quakeUpdates.length === 1) {
						resolve();
						await new Promise<void>(r => { releaseFirst = r; });
					}
					Object.assign(backend.quake, params);
					return copy(backend.quake);
				}
				throw new Error(`unexpected: ${endpoint}`);
			});
		});

		const first = changer.change(def('eqNotify'), true);
		await vi.advanceTimersByTimeAsync(900);
		await firstStarted;
		const second = changer.change(def('eqPref'), '大阪府');
		await vi.advanceTimersByTimeAsync(900);
		releaseFirst();
		await Promise.all([first, second]);

		expect(backend.quakeUpdates.at(-1)).toEqual({ pref: '大阪府' });
		expect(backend.quake.pref).toBe('大阪府');
		installApi();
		setEarthquakePref('');
	});

	test('サーバー更新が失敗したら端末の都道府県を書き換えない', async () => {
		const { setEarthquakePref } = await import('@/utility/hatasaba-device-prefs.js');
		setEarthquakePref('東京都');
		backend.quake = { enabled: true, mode: 'pref', threshold: 40, pref: '東京都' };
		await show('apps/quake');
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'hata/earthquake/notification-settings-update') throw new Error('offline');
			return copy(backend.quake);
		});
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await change('eqPref', '京都府');
		expect(valueOf('eqPref')).toBe('東京都');
		error.mockRestore();
		installApi();
		setEarthquakePref('');
	});
});

describe('マスコット', () => {
	const chars = [
		{ id: 'c1', name: 'ハタキュ', expressions: [{ id: 'e1', label: '通常', url: 'https://example.test/a.png', driveFileId: 'f1' }], phrases: [], postFormDeco: null },
		{ id: 'c2', name: 'もう一人', expressions: [], phrases: [], postFormDeco: { url: 'https://example.test/d.png', driveFileId: 'f2' } },
	];
	const showMascot = async () => {
		$i.policies = { canUseMascot: true };
		await show('apps/mascot');
	};

	test('mascot name keeps the characters', async () => {
		backend.mascot = { consented: true, data: { characters: copy(chars), activeCharacterId: 'c2', showName: false } };
		await showMascot();
		expect(valueOf('msName')).toBe(false);
		await change('msName', true);
		expect(backend.mascotUpdates).toEqual([{ characters: chars, activeCharacterId: 'c2', showName: true }]);
		expect(valueOf('msName')).toBe(true);
		expect(mocks.loadMascot).toHaveBeenCalledWith(true);
		// 読み直せなければ送らず、元の値に戻す
		backend.mascot = null;
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await change('msName', false);
		expect(backend.mascotUpdates).toHaveLength(1);
		expect(valueOf('msName')).toBe(true);
		error.mockRestore();
	});

	test('名前の表示を 1 秒以内に続けて押しても、1 秒以上空けて最新値で送る', async () => {
		await vi.advanceTimersByTimeAsync(2000);
		backend.mascot = { consented: true, data: { characters: copy(chars), activeCharacterId: 'c1', showName: false } };
		await showMascot();
		let lastAt = -Infinity;
		mocks.api.mockImplementation(async (endpoint: string, params: Record<string, any>) => {
			if (endpoint === 'hata/mascot/get') return copy(backend.mascot);
			if (endpoint === 'hata/mascot/update') {
				const now = Date.now();
				if (now - lastAt < 1000) throw Object.assign(new Error('rate limit'), { code: 'RATE_LIMIT_EXCEEDED' });
				lastAt = now;
				backend.mascotUpdates.push(copy(params));
				backend.mascot!.data.showName = params.showName;
				return undefined;
			}
			throw new Error(`unexpected: ${endpoint}`);
		});

		// 1 回目（即送信）
		const c1 = changer.change(def('msName'), true);
		await vi.advanceTimersByTimeAsync(850);
		await c1;
		expect(backend.mascotUpdates.map(u => u.showName)).toEqual([true]);

		// 1 回目から 100ms 後（1 秒以内）に 2 回目（オフ）・その 100ms 後に 3 回目（オン）→ 最後の値 1 回だけ送る
		await vi.advanceTimersByTimeAsync(100);
		const c2 = changer.change(def('msName'), false);
		await vi.advanceTimersByTimeAsync(100);
		const c3 = changer.change(def('msName'), true);
		await vi.advanceTimersByTimeAsync(1500);
		await Promise.all([c2, c3]);

		expect(valueOf('msName')).toBe(true);
		expect(backend.mascotUpdates.at(-1)?.showName).toBe(true);
		expect(mocks.os.toast).not.toHaveBeenCalled();

		// 続けて 1 秒以内に元の値（オフ）へ戻す → 1 秒以上空けて成功
		const c4 = changer.change(def('msName'), false);
		await vi.advanceTimersByTimeAsync(2000);
		await c4;
		expect(valueOf('msName')).toBe(false);
		expect(backend.mascot.data.showName).toBe(false);
		expect(mocks.os.toast).not.toHaveBeenCalled();
		installApi();
	});

	test('frequency writes both keys', async () => {
		await showMascot();
		expect(valueOf('msFreq')).toBe('normal');
		expect(def('msFreq').options!.map(o => o.value)).toEqual(['often', 'normal', 'rare', 'custom']);
		await change('msFreq', 'rare');
		expect(backend.mascotDisplay).toMatchObject({ idleMinSec: 30, idleMaxSec: 90 });
		await change('msFreq', 'often');
		expect(backend.mascotDisplay).toMatchObject({ idleMinSec: 3, idleMaxSec: 8 });
		expect([valueOf('msMin'), valueOf('msMax')]).toEqual([3, 8]);
	});

	test('custom shows min and max', async () => {
		backend.mascotDisplay = { idleMinSec: 20, idleMaxSec: 40 };
		await showMascot();
		expect(valueOf('msFreq')).toBe('custom');
		expect(isSettingShown(def('msMin'))).toBe(true);
		await change('msFreq', 'normal');
		expect(backend.mascotDisplay).toMatchObject({ idleMinSec: 5, idleMaxSec: 12 });
		// 既定の組でも、「カスタム」を選べば最短と最長を出し、値は変えない
		await change('msFreq', 'custom');
		expect(valueOf('msFreq')).toBe('custom');
		expect(backend.mascotDisplay).toMatchObject({ idleMinSec: 5, idleMaxSec: 12 });
		await change('msMin', 7000);
		expect(backend.mascotDisplay).toMatchObject({ idleMinSec: 1800 });
		expect(def('msMin').range).toMatchObject({ min: 5, max: 1800 });
		expect(def('msMax').field).toMatchObject({ type: 'number' });
	});

	test('two device keys read as one chips value', async () => {
		backend.mascotDisplay = { floatingEnabledDesktop: false, floatingEnabledMobile: true };
		await showMascot();
		expect(valueOf('msAt')).toEqual(['sp']);
		expect(valueOf('msEyeAt')).toEqual(['pc', 'sp']);
		await change('msAt', ['pc', 'sp']);
		expect(backend.mascotDisplay).toMatchObject({ floatingEnabledDesktop: true, floatingEnabledMobile: true });
		await change('msEyeAt', []);
		expect(backend.mascotDisplay).toMatchObject({ eyeFollowDesktop: false, eyeFollowMobile: false });
		// 投稿フォームの装飾は、使っているキャラクターに装飾があるときだけ
		backend.mascot = { consented: true, data: { characters: copy(chars), activeCharacterId: 'c1', showName: false } };
		await showMascot();
		expect(isSettingShown(def('msDecoAt'))).toBe(false);
		backend.mascot = { consented: true, data: { characters: copy(chars), activeCharacterId: 'c2', showName: false } };
		await showMascot();
		expect(isSettingShown(def('msDecoAt'))).toBe(true);
		expect(valueOf('msDecoAt')).toEqual(['pc']);
		await change('msDecoAt', ['sp']);
		expect(backend.mascotDisplay).toMatchObject({ postFormDecoDesktop: false, postFormDecoMobile: true });
	});

	test('rows wait for consent', async () => {
		backend.mascot = { consented: false, data: {} };
		await showMascot();
		expect(['msName', 'msFreq', 'msAt', 'msDim', 'msBack'].some(key => isSettingShown(def(key)))).toBe(false);
		expect(isSettingShown(def('msConsent'))).toBe(true);
		await def('msConsent').run!({});
		expect(mocks.pushByPath).toHaveBeenCalledWith('/mascot');
		backend.mascot = { consented: true, data: {} };
		await showMascot();
		expect(isSettingShown(def('msConsent'))).toBe(false);
		expect(['msName', 'msFreq', 'msAt', 'msDim', 'msBack'].every(key => isSettingShown(def(key)))).toBe(true);
	});

	test('apps and notify rows share one store', async () => {
		backend.mascotDisplay = { tellNotifications: false, keep: 1 };
		await showMascot();
		await change('msHatask', false);
		await change('msDim', 0.6);
		await change('msLineC', ['#ff0000']);
		await change('msFace', 99);
		expect(backend.mascotDisplay).toMatchObject({ keep: 1, tellNotifications: false, tellHataskNotifications: false, floatingBackdropOpacity: 0.6, floatingOutlineColor: '#ff0000', notifyDurationSec: 60 });
		// 「通知とサウンド」のページで開き直しても、同じ値を読む
		await pageOf('notify/hata')!.onShown!();
		expect([valueOf('msNotify'), valueOf('msHatask'), valueOf('msDim'), valueOf('msLineC')]).toEqual([false, false, 0.6, ['#ff0000']]);
	});
});

describe('Hatady とキャラクターの編集', () => {
	test('hatady actions open the existing dialogs', async () => {
		mocks.os.popup.mockImplementation(() => ({ dispose: vi.fn() }));
		for (const [key, name] of [['hdField', 'HatadySubjectManager'], ['hdExport', 'HatadyExportDialog'], ['msChars', 'MkMascotSettings']] as const) {
			mocks.os.popup.mockClear();
			await def(key).run!({});
			await vi.waitFor(() => expect(mocks.os.popup).toHaveBeenCalledTimes(1));
			const [component, props, events] = mocks.os.popup.mock.calls[0] as unknown as [{ name: string }, Record<string, unknown>, { closed: () => void }];
			expect([key, component.name]).toEqual([key, name]);
			expect(props).toEqual({});
			// 閉じたら片づける
			const { dispose } = mocks.os.popup.mock.results[0].value as { dispose: ReturnType<typeof vi.fn> };
			events.closed();
			expect(dispose).toHaveBeenCalledTimes(1);
		}
	});

	test('HataFeed の項目は、使える人にだけ出す', async () => {
		$i.policies = {};
		expect(['hfProject', 'hfExport', 'hfHelp'].some(key => isSettingShown(def(key)))).toBe(false);
		$i.policies = { canAccessHataFeed: true };
		expect(['hfProject', 'hfExport', 'hfHelp'].every(key => isSettingShown(def(key)))).toBe(true);
		// 管理者とモデレーターは、ロールに無くても HataFeed を開ける（HataGoes・サーバーと同じ）
		$i.policies = {};
		for (const role of ['isAdmin', 'isModerator'] as const) {
			Object.assign($i, { isAdmin: false, isModerator: false, [role]: true });
			expect([role, ['hfProject', 'hfExport', 'hfHelp'].every(key => isSettingShown(def(key)))]).toEqual([role, true]);
		}
		Object.assign($i, { isAdmin: false, isModerator: false });
		expect(def('hfExport').panel).toBe(def('hfProject').panel);
	});
});
