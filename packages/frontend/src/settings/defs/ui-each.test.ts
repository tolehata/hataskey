/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, createApp, h, nextTick, reactive, ref, shallowRef } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '../test-fixtures.js';
import type { Component } from 'vue';
import type { SettingDef, UiId } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { LiveV } from '@/ui/virtual/data/live.js';
import type { VPrefs, VQualityState, VSavedQuality } from '@/ui/virtual/world-types.js';

// 項目・保存先・UI V の決まりは本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { alert: vi.fn(), actions: vi.fn(), confirm: vi.fn(), popupMenu: vi.fn(), popup: vi.fn(() => ({ dispose: vi.fn() })), select: vi.fn(), waiting: () => () => {} },
	drive: { selectFile: vi.fn(), chooseDriveFile: vi.fn() },
	suggestReload: vi.fn(),
	api: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', policies: {} } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/utility/drive.js', () => mocks.drive);
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => mocks.api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());
vi.mock('@/navbar.js', () => ({ navbarItemDef: {} }));
vi.mock('@/components/HataAppNavIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { render(this: any) { return create('button', this.$slots.default?.()); } } };
});
vi.mock('@/ui/chat/workspace.js', async () => {
	const { shallowRef: shallow } = await import('vue');
	const workspace = shallow<Record<string, unknown> | null>(null);
	return { workspace, editWorkspace: vi.fn(async (edit: (next: Record<string, unknown>) => void) => {
		const next = { showWidgets: true, showProgress: true, showExamples: true, motion: true, ...workspace.value };
		edit(next);
		await mocks.api('hata/ui-c/save', next);
		workspace.value = next;
	}) };
});

const { groupsFor, hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs, settingPlaces } = await import('../catalog.js');
const { createSettingChanger, settingChangerKey } = await import('../change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const devicePrefs = await import('@/utility/hatasaba-device-prefs.js');
const { uiEachDefs } = await import('./ui-each.js');
const { isSame } = await import('../same.js');
const { liveV } = await import('@/ui/virtual/data/live.js');
const { vStorage } = await import('@/ui/virtual/data/prefs.js');
const { loadPrefs, savePrefs } = await import('@/ui/virtual/logic/prefs.js');
const { loadQuality, qualityFor, saveQuality, TIER_PRESETS } = await import('@/ui/virtual/logic/quality.js');
const { miLocalStorage } = await import('@/local-storage.js');
const { store } = await import('@/store.js');
const { default: SetRows } = await import('@/components/settings-hub/SetRows.vue');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

// 付表の「UI ごとの設定」から、deckProfile と vRoof を除いた物
const KEYS: Record<UiId, string[]> = {
	simple: ['deckForce', 'deckSimple', 'hdLock', 'hdBar', 'topMenu', 'tabSwipe', 'pageHeader', 'deckTutorial', 'hReset'],
	s: ['sSize', 'sMode', 'sLive', 'sEmojiPos', 'sShort1', 'sShort2', 'sReset'],
	c: ['cProgress', 'cExample', 'cMotion'],
	v: ['vTime', 'vHour', 'vWeather', 'vOlive', 'vSource', 'vMascot', 'vFloat', 'vInvisible', 'vSound', 'vVol', 'vQuality', 'vDetail', 'vRing'],
	misskey: ['menuDisplay', 'navbarSub', 'titlebar', 'statusbar', 'dkWall', 'dkAlign', 'dkNav', 'dkMenu', 'dkGap', 'dkMain', 'dkWindow', 'dkSimple', 'dkSync'],
};

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;
let unmount = () => {};

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, { id: 'me', username: 'hata', policies: { canUseUiC: true } });
	changer = createSettingChanger();
	for (const mock of [mocks.os.confirm, mocks.os.popupMenu, mocks.os.popup, ...Object.values(mocks.drive), mocks.suggestReload, mocks.api]) mock.mockClear();
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.api.mockResolvedValue({ layout: null, revision: 0 });
	window.localStorage.setItem('ui', 'simple');
});
afterEach(async () => {
	vi.restoreAllMocks();
	unmount();
	unmount = () => {};
	liveV.value = null;
	setActiveUi(undefined);
	window.localStorage.clear();
	devicePrefs.setDeckIgnoreWidth(false);
	devicePrefs.setTabSwipeEnabled(true);
	devicePrefs.setHk3DeckMode(false);
	devicePrefs.setHk3Live(false);
	devicePrefs.setHataskeyUiSDisplaySize('standard');
	window.localStorage.clear();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

const page = pageOf('ui/each')!;
const change = (key: string, value: unknown) => changer.change(def(key), value);
const valueOf = (key: string) => changer.valueOf(def(key));
const undo = async () => {
	await vi.waitFor(() => expect(changer.notice.value?.undo).toBeDefined());
	await changer.notice.value!.undo!();
};
const savedPrefs = () => loadPrefs(vStorage) as VPrefs;

/** 端末に書けなくする。UI V は気づかず、設定の項目も例外を広げない */
function breakStorage() {
	return vi.spyOn(miLocalStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
}

/** 開いている UI V の代役。apply は、virtual.vue と同じく、値を変えてから全部を書く */
function openV(values: Partial<VPrefs> = {}) {
	const prefs = reactive({ ...savedPrefs(), ...values }) as VPrefs;
	const quality = shallowRef<VQualityState | null>(qualityFor(loadQuality(vStorage), 'high') as VQualityState);
	const live = {
		prefs, quality, hidden: ref(false),
		apply: vi.fn((patch: Partial<VPrefs>) => {
			Object.assign(prefs, patch);
			savePrefs(vStorage, { ...savedPrefs(), ...patch });
		}),
		setQuality: vi.fn((value: VSavedQuality | null) => {
			saveQuality(vStorage, value);
			quality.value = qualityFor(value, 'high') as VQualityState;
		}),
	} satisfies LiveV;
	liveV.value = live;
	return live;
}

async function mount(component: Component, props: Record<string, unknown>): Promise<HTMLElement> {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(component, props) });
	app.provide(settingChangerKey, changer);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await nextTick();
	return root;
}

const mountRows = (ui: UiId) => mount(SetRows, { rows: groupsFor(page, ui).flatMap(group => group.rows), anyUi: true });

describe('初期値', () => {
	// ファイルの初めに置く。端末の値は、何も保存されていない localStorage から読んだまま
	test('何も保存されていない端末では、どの項目も初期値のままで、初期値に戻すは押せない', () => {
		const differ = uiEachDefs.filter(d => d.store != null && d.resettable !== false && !isSame(d.store.get(), d.store.initial())).map(d => d.key);
		expect(differ).toEqual([]);
		expect([def('hReset').enabled!(), def('sReset').enabled!()]).toEqual([false, false]);
	});

	test('端末に置く値の初期値は、画面が何も保存されていないときに使う値と同じ', async () => {
		window.localStorage.clear();
		vi.resetModules();
		const fresh = await import('@/utility/hatasaba-device-prefs.js');
		const actual = { deckForce: fresh.deckIgnoreWidth.value, tabSwipe: fresh.tabSwipeEnabled.value, sSize: fresh.hataskeyUiSDisplaySize.value, sMode: fresh.hk3DeckMode.value, sLive: fresh.hk3Live.value };
		expect(Object.fromEntries(Object.keys(actual).map(key => [key, def(key).store!.initial()]))).toEqual(actual);
	});
});

describe('ページ', () => {
	test('付表の 45 の鍵が、定義とページの両方にあり、その UI の組に入る', () => {
		expect(Object.values(KEYS).flat()).toHaveLength(45);
		// UI S の投稿フォームの位置（sFormPos）も持ち主はここだが、「投稿」にも添えるので defs/post.ts にある（post.test.ts で確かめる）
		const defs = [...settingDefs.values()].filter(d => d.page === 'ui/each' && d.key !== 'sFormPos');
		expect(defs.map(d => d.key).sort()).toEqual(Object.values(KEYS).flat().sort());
		const category = settingCategories.find(c => c.id === 'ui')!;
		for (const [ui, keys] of Object.entries(KEYS)) {
			for (const key of keys) {
				expect(hasRowOf(category, page, key), key).toBe(true);
				expect(settingPlaces.get(key)?.ui, key).toBe(ui);
				expect(def(key).uis, key).toBeUndefined();
			}
		}
	});

	test('UI C を選んだときだけサーバーに聞き、何も作らない', async () => {
		await page.onShown!('simple');
		expect(mocks.api).not.toHaveBeenCalled();
		await page.onShown!('c');
		await mountRows('c');
		expect(mocks.api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['hata/ui-c/get']);
		expect([valueOf('cProgress'), valueOf('cExample')]).toEqual([true, true]);
		await change('cExample', false);
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/ui-c/save')).toHaveLength(1);
		expect([valueOf('cProgress'), valueOf('cExample')]).toEqual([true, false]);
	});

	test('UI S の組にも、Hataskey UI と共通の tabSwipe がある。UI S の初期値に戻すで一緒に戻る', async () => {
		const sRows = JSON.stringify(groupsFor(page, 's').map(group => group.rows));
		expect(sRows).toContain('"tabSwipe"');
		const root = await mountRows('s');
		expect(root.querySelector('[data-setting="tabSwipe"]')).not.toBeNull();
		await change('tabSwipe', false);
		await def('sReset').run!({ changer });
		expect(mocks.os.confirm.mock.calls[0][0].text).toContain('1 件');
		expect(valueOf('tabSwipe')).toBe(true);
	});

	test('UI C の「アニメーションを使う」は、ワークスペースの motion を保存する', async () => {
		await page.onShown!('c');
		await mountRows('c');
		expect(valueOf('cMotion')).toBe(true);
		await change('cMotion', false);
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/ui-c/save').map(([, body]) => body.motion)).toEqual([false]);
		expect(valueOf('cMotion')).toBe(false);
	});

	test('どの UI の行も描ける', async () => {
		for (const ui of Object.keys(KEYS) as UiId[]) {
			const root = await mountRows(ui);
			for (const key of KEYS[ui]) {
				if (key === 'vInvisible') continue;
				expect(root.querySelector(`[data-setting="${key}"]`), key).not.toBeNull();
			}
			unmount();
		}
	});
});

describe('初期値に戻す', () => {
	test('変わる件数を確認し、キャンセルなら何も書かない', async () => {
		expect(def('hReset').enabled!()).toBe(false);
		await change('topMenu', true);
		await change('deckForce', true);
		await change('tabSwipe', false);
		expect(def('hReset').enabled!()).toBe(true);
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		const commit = vi.spyOn(prefer, 'commit');
		await def('hReset').run!({ changer });
		expect(mocks.os.confirm.mock.calls[0][0].text).toContain('3 件');
		expect(commit).not.toHaveBeenCalled();
		expect([valueOf('topMenu'), valueOf('deckForce'), valueOf('tabSwipe')]).toEqual([true, true, false]);
	});

	test('その UI の項目だけを戻し、まとめて元に戻せる', async () => {
		await change('topMenu', true);
		await change('tabSwipe', false);
		await change('sSize', 'small');
		await change('dkGap', 20);
		await def('hReset').run!({ changer });
		expect([valueOf('topMenu'), valueOf('tabSwipe'), valueOf('sSize'), valueOf('dkGap')]).toEqual([false, true, 'small', 20]);
		await undo();
		expect([valueOf('topMenu'), valueOf('tabSwipe')]).toEqual([true, false]);
		await def('sReset').run!({ changer });
		expect(valueOf('sSize')).toBe('standard');
	});

	test('UI S の初期値に戻すは、投稿フォームの位置も戻す', async () => {
		await change('sFormPos', 'top');
		expect(def('sReset').enabled!()).toBe(true);
		await def('sReset').run!({ changer });
		expect(mocks.os.confirm.mock.calls[0][0].text).toContain('1 件');
		expect(valueOf('sFormPos')).toBe('bottom');
	});

	test('変わる物が無ければ押せず、確認も出ない', async () => {
		const root = await mountRows('s');
		expect(root.querySelector<HTMLButtonElement>('[data-setting="sReset"] button')!.disabled).toBe(true);
		await def('sReset').run!({ changer });
		expect(mocks.os.confirm).not.toHaveBeenCalled();
	});

	test('行のボタンからも、受け口を渡して動く', async () => {
		await change('sLive', true);
		const root = await mountRows('s');
		root.querySelector<HTMLButtonElement>('[data-setting="sReset"] button')!.click();
		await vi.waitFor(() => expect(devicePrefs.hk3Live.value).toBe(false));
	});
});

describe('Hataskey UI', () => {
	test('デッキのチュートリアルは、デッキを表示しているときだけ押せる', async () => {
		const enabled = () => def('deckTutorial').enabled!();
		await prefer.commit('simpleUi.deckMode', true);
		devicePrefs.setDeckIgnoreWidth(true);
		expect(enabled()).toBe(true);
		await def('deckTutorial').run!();
		expect(mocks.os.popup).toHaveBeenCalledTimes(1);
		window.localStorage.setItem('ui', 'virtual');
		expect(enabled()).toBe(false);
		window.localStorage.setItem('ui', 'simple');
		await prefer.commit('simpleUi.deckMode', false);
		expect(enabled()).toBe(false);
	});

	test('デッキのチュートリアルを押せるかは、窓の幅を追う', async () => {
		const width = (px: number) => {
			Object.defineProperty(window, 'innerWidth', { value: px, configurable: true });
			window.dispatchEvent(new Event('resize'));
		};
		const original = window.innerWidth;
		width(1280);
		await prefer.commit('simpleUi.deckMode', true);
		const enabled = computed(() => def('deckTutorial').enabled!());
		expect(enabled.value).toBe(true);
		width(800);
		expect(enabled.value).toBe(false);
		width(1280);
		expect(enabled.value).toBe(true);
		width(original);
	});

	test('メニューを画面上部に表示は、デッキでも効くので、見出しの無い組に置く', () => {
		const group = groupsFor(page, 'simple').find(g => JSON.stringify(g.rows).includes('"topMenu"'))!;
		expect(group.title).toBeUndefined();
	});
});

describe('Hataskey UI S', () => {
	test('表示形式とリアルタイムは、開いている UI S と同じ値を変える', async () => {
		await change('sMode', true);
		await change('sLive', true);
		expect([devicePrefs.hk3DeckMode.value, devicePrefs.hk3Live.value]).toEqual([true, true]);
		expect([window.localStorage.getItem('hataskeyUi3DeckMode'), window.localStorage.getItem('hataskeyUi3Live')]).toEqual(['true', 'true']);
	});

	test('端末に書けなければ失敗を知らせ、値を戻す', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const full = breakStorage();
		await change('sMode', true);
		expect(changer.notice.value?.kind).toBe('failed');
		expect(devicePrefs.hk3DeckMode.value).toBe(false);
		full.mockRestore();
	});

	test('2 つのショートカットに、同じ機能は選べない。なしは両方で選べる', async () => {
		await change('sShort1', 'poll');
		expect([def('sShort2').locked!('poll'), def('sShort2').locked!('mfm'), def('sShort2').locked!('none')]).toEqual([expect.any(String), null, null]);
		expect(def('sShort1').locked!('poll')).toBeNull();
	});
});

describe('Hataskey UI V', () => {
	test('開いていなければ、端末に変えた分だけを書く', async () => {
		savePrefs(vStorage, { ...savedPrefs(), capsuleTimeline: 'social', time: { mode: 'clock', hour: 8 } });
		await change('vVol', .3);
		await change('vWeather', 'snow');
		await change('vTime', 'fixed');
		await change('vHour', 6.5);
		expect(savedPrefs()).toMatchObject({ volume: .3, weather: 'snow', capsuleTimeline: 'social', time: { mode: 'fixed', hour: 6.5 } });
		await change('vTime', 'cycle');
		expect(savedPrefs().time).toEqual({ mode: 'cycle', hour: 6.5 });
		await undo();
		expect(savedPrefs().time).toEqual({ mode: 'fixed', hour: 6.5 });
	});

	test('開いていれば、apply を 1 回だけ呼ぶ', async () => {
		const live = openV();
		await change('vVol', .3);
		expect(live.apply.mock.calls).toEqual([[{ volume: .3 }]]);
		expect([live.prefs.volume, savedPrefs().volume]).toEqual([.3, .3]);
		// UI V のメニューで変えた値も、そのまま見える
		live.apply({ volume: .6 });
		expect(valueOf('vVol')).toBe(.6);
	});

	test.each([false, true])('端末に書けなければ失敗を知らせ、値を戻す（開いている: %s）', async opened => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const live = opened ? openV() : null;
		const full = breakStorage();
		await expect(def('vVol').store!.set(.3)).rejects.toThrow();
		def('vVol').store!.showSaved!();
		live?.apply({ volume: .7 });
		await change('vVol', .4);
		expect(changer.notice.value).toMatchObject({ kind: 'failed', key: 'vVol' });
		await change('vQuality', 'low');
		expect(changer.notice.value).toMatchObject({ kind: 'failed', key: 'vQuality' });
		expect([valueOf('vVol'), valueOf('vQuality')]).toEqual([.7, 'auto']);
		if (live != null) expect([live.prefs.volume, live.quality.value!.auto]).toEqual([.7, true]);
		expect(error).toHaveBeenCalled();
		full.mockRestore();
	});

	test('壊れた保存は、初期値として読む', () => {
		vStorage.setItem('campfire-mock:prefs', '{');
		vStorage.setItem('campfire-mock:quality', '[1]');
		expect([valueOf('vVol'), valueOf('vTime'), valueOf('vQuality'), valueOf('vRing')[1].length]).toEqual([.7, 'clock', 'auto', 9]);
	});

	test('画質は、段階を選ぶ。項目ごとに決めた物から段階に変えても、元に戻せる', async () => {
		expect(valueOf('vQuality')).toBe('auto');
		const custom = { tier: 'medium' as const, custom: { ...TIER_PRESETS.medium, sea: 2 } };
		await change('vDetail', custom);
		expect(valueOf('vQuality')).toBe('custom');
		await change('vQuality', 'low');
		expect(loadQuality(vStorage)).toEqual({ tier: 'low', custom: null });
		await undo();
		expect(loadQuality(vStorage)).toEqual(custom);
		await changer.reset(def('vDetail'));
		expect([valueOf('vQuality'), loadQuality(vStorage)]).toEqual(['auto', null]);
	});

	test('景色が始まる前の UI V にも、画質を渡して保存する', async () => {
		const live = openV();
		live.quality.value = null;
		live.setQuality.mockImplementation(() => {});
		await change('vQuality', 'low');
		expect(live.setQuality).toHaveBeenCalledWith({ tier: 'low', custom: null });
		expect([loadQuality(vStorage)?.tier, valueOf('vQuality')]).toEqual(['low', 'low']);
	});

	test('姿を表示しないのは、UI V を開いている間だけ出し、保存しない', async () => {
		expect(isSettingShown(def('vInvisible'))).toBe(false);
		const live = openV();
		expect(isSettingShown(def('vInvisible'))).toBe(true);
		const before = JSON.stringify(window.localStorage);
		await change('vInvisible', true);
		expect(live.hidden.value).toBe(true);
		expect(JSON.stringify(window.localStorage)).toBe(before);
	});

	test('時刻は、固定のときだけ出す。つまみは HH:MM で見せる', async () => {
		const root = await mountRows('v');
		const hour = () => root.querySelector<HTMLInputElement>('[data-setting="vHour"] input')!;
		const closed = () => hour().closest('[inert]') != null;
		expect(closed()).toBe(true);
		await change('vTime', 'fixed');
		await nextTick();
		expect(closed()).toBe(false);
		expect(hour().getAttribute('aria-valuetext')).toBe('21:00');
		expect(def('vHour').range!.format!(23.75)).toBe('23:45');
	});

	test('並びは、変えた階だけを書く', async () => {
		const rings = valueOf('vRing');
		await change('vRing', { ...rings, 2: rings[2].slice(0, 2) });
		expect([savedPrefs().pages, savedPrefs().pagesUpper?.map(entry => entry.uid)]).toEqual([null, ['study', 'todo']]);
	});
});

describe('Misskey UI', () => {
	test('メインカラムを常に表示は、開いている画面には再読み込みのあとで効く', () => {
		expect(def('dkMain').after).toEqual(['reload']);
	});

	test('メニューの表示は、以前からの保存先に書く', async () => {
		await change('menuDisplay', 'sideIcon');
		expect(store.s.menuDisplay).toBe('sideIcon');
	});

	test('壁紙は、選ぶと保存して再読み込みをすすめ、選んだあとは削除できる', async () => {
		mocks.drive.selectFile.mockResolvedValue({ url: 'https://example.test/wall.webp' });
		const root = await mountRows('misskey');
		const button = root.querySelector<HTMLButtonElement>('[data-setting="dkWall"] button')!;
		button.click();
		await vi.waitFor(() => expect(prefer.s['deck.wallpaper']).toBe('https://example.test/wall.webp'));
		expect(mocks.drive.selectFile).toHaveBeenCalledWith({ anchorElement: button, multiple: false });
		await vi.waitFor(() => expect(mocks.suggestReload).toHaveBeenCalledTimes(1));
		await def('dkWall').run!({ changer });
		const [, remove] = mocks.os.popupMenu.mock.calls[0][0];
		remove.action();
		await vi.waitFor(() => expect(prefer.s['deck.wallpaper']).toBeNull());
	});

	test('デッキの構成の同期は、入り切りできる', async () => {
		const enableSync = vi.spyOn(prefer, 'enableSync');
		await change('dkSync', true);
		expect(enableSync).toHaveBeenCalledWith('deck.profiles');
		expect(valueOf('dkSync')).toBe(true);
		await change('dkSync', false);
		expect(valueOf('dkSync')).toBe(false);
	});
});
