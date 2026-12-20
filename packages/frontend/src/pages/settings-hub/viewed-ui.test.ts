/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 「設定する UI」で中身が替わるページ。仮の定義とページを「ミュートとブロック」に足して確かめる

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, shallowRef } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { Router } from '@/router.js';
import type { SettingPage, SettingRow } from '@/settings/catalog.js';
import type { SettingDef, SettingStore, UiId } from '@/settings/types.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({ me: { policies: { canUseUiC: false } }, mainRouter: { pushByPath: vi.fn(), replaceByPath: vi.fn() }, shown: vi.fn(async () => {}), api: vi.fn(async (_endpoint: string) => ({ layout: null })) }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), actions: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: mocks.me, iAmAdmin: true }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (endpoint: string) => mocks.api(endpoint) }));
vi.mock('@/ui/chat/workspace.js', async () => ({ workspace: (await import('vue')).shallowRef(null), editWorkspace: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: vi.fn() }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
// 見本は scenes/scenes.test.ts で、本物の部品を描いて確かめる
vi.mock('./scenes/index.js', () => ({ scenes: new Proxy({}, { get: () => ({ load: async () => ({ default: { render: () => null } }) }) }) }));
vi.mock('@/pages/_loading_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/router.js', async () => {
	const { inject } = await import('vue');
	const { DI } = await import('@/di.js');
	return { mainRouter: mocks.mainRouter, useRouter: () => inject(DI.router, null) ?? mocks.mainRouter };
});

function memory<T>(initial: T): SettingStore<T> {
	const value = shallowRef(initial);
	const store: SettingStore<T> = {
		get: () => value.value,
		set: async next => { value.value = next; },
		reset: () => store.set(initial),
		initial: () => initial,
		snapshot: () => {
			const before = value.value;
			return () => store.set(before);
		},
		prefKeys: [],
	};
	return store;
}

const PAGE = 'mute/each';
const item = (key: string, more: Partial<SettingDef> = {}): SettingDef => ({ key, page: PAGE, label: `仮の${key}`, kind: 'switch', store: memory(false), ...more });
const tiles = (...keys: string[]): SettingRow => ({ as: 'tiles', items: keys.map(key => ({ key, icon: 'ti ti-x' })) });

vi.mock('@/settings/defs/mute.js', async importOriginal => {
	const original = await importOriginal<typeof import('@/settings/defs/mute.js')>();
	return { ...original, muteDefs: [
		...original.muteDefs,
		item('common'), item('forSimple'), item('forS', { uis: ['s'] }), item('forC'),
		item('vTimeSample', { kind: 'segment', store: memory('auto'), uis: ['v'], options: ['auto', 'fixed'].map(value => ({ value, label: value })) }),
		item('vHourSample'),
		item('vQualitySample', { kind: 'nav', store: null, uis: ['v'], panel: async () => ({ render: () => null }) }),
	] };
});
vi.mock('@/settings/pages/mute.js', async importOriginal => {
	const original = await importOriginal<typeof import('@/settings/pages/mute.js')>();
	const each: SettingPage = { path: PAGE, label: '仮のページ', icon: 'ti ti-x', onShown: mocks.shown, groups: [
		{ rows: [tiles('common')] },
		{ ui: 'simple', rows: [tiles('forSimple')] },
		{ ui: 's', title: '仮の見出し', rows: [tiles('forS')] },
		{ ui: 'c', rows: [tiles('forC')] },
		{ ui: 'v', rows: [{ as: 'pictures', key: 'vTimeSample' }, { as: 'reveal', when: 'vTimeSample', equals: 'fixed', rows: [tiles('vHourSample')] }, { as: 'links', items: [{ key: 'vQualitySample', icon: 'ti ti-x' }] }] },
	] };
	return { muteCategory: { ...original.muteCategory, pages: [...original.muteCategory.pages, each] } };
});

const { DI } = await import('@/di.js');
const { Nirax } = await import('@/lib/nirax.js');
const { canChangeSetting, groupsFor, isPageShown, isRevealOpen, isSettingShown, pageOf, settingDefs, uiName } = await import('@/settings/catalog.js');
const { searchSettings } = await import('@/settings/search.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { default: Hub } = await import('./index.vue');

const empty = { render: () => null };
const routes: RouteDef[] = [
	{ path: '/settings', component: empty, children: [{ path: '/:category/:page', component: empty }, { path: '/', component: empty }] },
];
const fixture = createPreferFixture();
let router: Router;
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	mocks.shown.mockClear();
	mocks.api.mockClear();
	holder.prefer = await fixture.boot();
	mocks.me.policies.canUseUiC = false;
	setActiveUi('hataskey3');
	await settingDefs.get('vTimeSample')!.store!.reset();
});
afterEach(() => {
	unmount();
	unmount = () => {};
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

async function mount(path: string): Promise<void> {
	router = new Nirax(routes, path, true, empty) as unknown as Router;
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(Hub);
	app.component('MkLoading', empty);
	app.provide(DI.router, router);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));
const tab = (ui: UiId) => root.querySelector<HTMLButtonElement>(`[role="tab"][data-ui="${ui}"]`)!;
const viewed = () => root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!.dataset.ui;
const shown = () => [...root.querySelectorAll<HTMLElement>('main [data-setting]')].map(el => el.dataset.setting);
const marked = () => [...root.querySelectorAll<HTMLElement>('[data-hub-mark]')].map(el => el.dataset.setting);

describe('定義', () => {
	const page = () => pageOf(PAGE)!;

	test('groupsFor は、選んだ UI の組と、UI の無い組だけを返す', () => {
		expect(groupsFor(page(), 's').map(group => group.ui)).toEqual([undefined, 's']);
		expect(groupsFor(page(), 'v').map(group => group.ui)).toEqual([undefined, 'v']);
		expect(groupsFor(pageOf('mute/words')!, 'v')).toEqual(pageOf('mute/words')!.groups);
		expect(uiName('misskey')).toBe('Misskey UI');
	});

	test('「UI ごとの設定」の項目は uis を見ない。ロールで使えない UI C の項目は出さない', () => {
		expect(isPageShown(page())).toBe(true);
		setActiveUi('simple');
		expect(isSettingShown(settingDefs.get('forS')!)).toBe(true);
		expect(isSettingShown(settingDefs.get('forS')!, false)).toBe(false);
		expect(isSettingShown(settingDefs.get('forC')!)).toBe(false);
		mocks.me.policies.canUseUiC = true;
		expect(isSettingShown(settingDefs.get('forC')!)).toBe(true);
	});

	test('reveal は、親の値が equals と同じ間だけ開く', async () => {
		const [time, hour] = ['vTimeSample', 'vHourSample'].map(key => settingDefs.get(key)!);
		expect([isRevealOpen('vTimeSample', 'fixed'), canChangeSetting(hour)]).toEqual([false, false]);
		await time.store!.set('fixed');
		expect([isRevealOpen('vTimeSample', 'fixed'), canChangeSetting(hour)]).toEqual([true, true]);
		// equals が無ければ、今までと同じ
		expect(isRevealOpen('vTimeSample')).toBe(false);
	});

	test('検索は、使用中でない UI の項目も、UI と一緒に出す', () => {
		expect(searchSettings('仮のvTimeSample')).toMatchObject([{ def: { key: 'vTimeSample' }, ui: 'v', page: { path: PAGE } }]);
		expect(searchSettings('Hataskey UI V').filter(hit => hit.page.path === PAGE).map(hit => hit.def.key)).toEqual(['vTimeSample', 'vHourSample', 'vQualitySample']);
		expect(searchSettings('仮のforC')).toEqual([]);
		expect(searchSettings('仮のcommon')[0].ui).toBeUndefined();
	});
});

describe('設定する UI', () => {
	test('初めは使用中の UI。選ぶと中身が替わり、ページを離れると使用中の UI に戻る', async () => {
		await mount(`/settings/${PAGE}`);
		expect(viewed()).toBe('s');
		expect(tab('s').textContent).toContain('使用中');
		expect(tab('simple').textContent).not.toContain('使用中');
		expect(shown()).toEqual(['common', 'forS']);
		tab('simple').click();
		await settle();
		expect(viewed()).toBe('simple');
		expect(shown()).toEqual(['common', 'forSimple']);
		// UI を替えても、ページの問い合わせはやり直さない
		expect(mocks.shown.mock.calls).toEqual([['s']]);
		for (const path of ['/settings/mute/words', `/settings/${PAGE}`]) {
			router.pushByPath(path, 'forcePage');
			await settle();
		}
		expect(viewed()).toBe('s');
	});

	test('戻ったときのスクロールの位置は、見ていたときと同じ UI のときだけ使う', async () => {
		const main = () => root.querySelector('main')!;
		const leaveAndReturn = async () => {
			main().scrollTop = 300;
			router.pushByPath('/settings/mute/words', 'forcePage');
			await settle();
			expect(main().scrollTop).toBe(0);
			router.replaceByPath(`/settings/${PAGE}`);
			await settle();
			expect(viewed()).toBe('s');
		};
		await mount(`/settings/${PAGE}`);
		await leaveAndReturn();
		expect(main().scrollTop).toBe(300);
		tab('simple').click();
		await settle();
		await leaveAndReturn();
		expect(main().scrollTop).toBe(0);
	});

	test('UI C を選んだときだけ、サーバーにある UI C の値を読む', async () => {
		mocks.me.policies.canUseUiC = true;
		await mount(`/settings/${PAGE}`);
		const asked = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/ui-c/get');
		tab('simple').click();
		await settle();
		expect(asked()).toHaveLength(0);
		tab('c').click();
		await settle();
		expect(asked()).toHaveLength(1);
		expect(mocks.shown.mock.calls).toEqual([['s']]);
	});

	test('タブは、切り替わる中身を指す', async () => {
		await mount(`/settings/${PAGE}`);
		const panel = root.querySelector('[role="tabpanel"]')!;
		expect(panel.id).not.toBe('');
		expect([...root.querySelectorAll('[role="tab"]')].map(el => el.getAttribute('aria-controls'))).toEqual(Array(5).fill(panel.id));
		// 中身の名前は、選んでいるタブの名前
		const labelledby = panel.getAttribute('aria-labelledby')!;
		expect(root.querySelector(`#${CSS.escape(labelledby)}`)).toBe(root.querySelector('[role="tab"][aria-selected="true"]'));
	});

	test('矢印キーで隣の UI に移る。使えない UI C は選べず、飛ばす', async () => {
		await mount(`/settings/${PAGE}`);
		expect([tab('c').disabled, tab('c').textContent!.includes('利用できません')]).toEqual([true, true]);
		tab('s').focus();
		tab('s').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
		await settle();
		expect(viewed()).toBe('v');
		expect(window.document.activeElement).toBe(tab('v'));
	});

	test('UI ごとの項目が無いページには、切り替えを出さない', async () => {
		await mount('/settings/mute/words');
		expect(root.querySelector('[role="tab"], [role="tabpanel"]')).toBeNull();
	});

	test.each(['/settings/mute/words', `/settings/${PAGE}`])('%s で、ほかの UI の項目を検索で選ぶと、その UI に切り替わって示される', async path => {
		await mount(path);
		root.querySelector<HTMLElement>('nav [data-hub-search]')!.click();
		await settle();
		const input = root.querySelector<HTMLInputElement>('[role="search"] input')!;
		input.value = '仮のvTimeSample';
		input.dispatchEvent(new InputEvent('input', { bubbles: true }));
		await settle();
		const hit = root.querySelector<HTMLElement>('[data-hit="vTimeSample"]')!;
		expect(hit.textContent).toContain('仮のページ › Hataskey UI V');
		hit.querySelector('button')!.click();
		await settle();
		expect(viewed()).toBe('v');
		expect(marked()).toEqual(['vTimeSample']);
		expect(window.document.activeElement?.closest<HTMLElement>('[data-setting]')?.dataset.setting).toBe('vTimeSample');
	});

	test('focusSetting 付きの URL でも切り替わる。戻ってきたときも同じ UI', async () => {
		await mount('/settings?focusSetting=vTimeSample');
		expect([viewed(), marked()]).toEqual(['v', ['vTimeSample']]);
		router.pushByPath('/settings/mute/words', 'forcePage');
		await settle();
		router.replaceByPath('/settings?focusSetting=vTimeSample');
		await settle();
		expect(viewed()).toBe('v');
	});

	test('閉じている reveal の中の項目は、親の項目を示す', async () => {
		await mount('/settings?focusSetting=vHourSample');
		expect([viewed(), marked()]).toEqual(['v', ['vTimeSample']]);
	});

	test('パネルを開いた URL から戻っても、開いた行のある UI のまま', async () => {
		await mount(`/settings/${PAGE}?open=vQualitySample`);
		expect(root.querySelector('[role="tablist"]')).toBeNull();
		router.replaceByPath(`/settings/${PAGE}`);
		await settle();
		expect(viewed()).toBe('v');
		expect(window.document.activeElement?.closest<HTMLElement>('[data-setting]')?.dataset.setting).toBe('vQualitySample');
	});
});
